import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyConfirmationReply,
  requiresSkillActionConfirmation,
  requiresExplicitConfirmation,
  shouldRequireActionConfirmation,
} from '../src/engine/security/ConfirmationPolicy';
import { buildToolSchemasDescription } from '../src/engine/tools/ToolDiscovery';
import { parseCalendarTime } from '../src/engine/skills/CalendarTime';
import { usePrivacyAuditStore } from '../src/state/usePrivacyAuditStore';
import { calculatePercentile } from '../src/engine/ai/LatencyMetrics';
import { resolveSkillAction } from '../src/engine/tools/ToolManifest';

test('Tier 3 policy requires explicit user confirmation', () => {
  assert.equal(requiresExplicitConfirmation(3, false), true);
  assert.equal(requiresExplicitConfirmation(3, true), false);
  assert.equal(requiresExplicitConfirmation(2, false), false);
});

test('app permissions govern action confirmation', () => {
  assert.equal(shouldRequireActionConfirmation('high', false, 'FULL'), false);
  assert.equal(shouldRequireActionConfirmation('high', true, 'FULL'), false);
  assert.equal(shouldRequireActionConfirmation('medium', true, 'FULL'), false);
  assert.equal(shouldRequireActionConfirmation('medium', true, 'CONFIRM'), true);
  assert.equal(shouldRequireActionConfirmation('medium', false, 'FULL'), false);
  assert.equal(shouldRequireActionConfirmation('low', false, 'CONFIRM'), true);
  assert.equal(shouldRequireActionConfirmation('high', false, 'CONFIRM'), true);
});

test('confirmation replies only match clear standalone approvals or cancellations', () => {
  assert.equal(classifyConfirmationReply('Yes, please.'), 'confirm');
  assert.equal(classifyConfirmationReply('go ahead'), 'confirm');
  assert.equal(classifyConfirmationReply('No.'), 'cancel');
  assert.equal(classifyConfirmationReply('never mind'), 'cancel');
  assert.equal(classifyConfirmationReply('yes, but explain the risks first'), null);
});

test('destructive skill actions require confirmation even on lower-risk skills', () => {
  assert.equal(requiresSkillActionConfirmation('notes', 'delete', 2, false), true);
  assert.equal(requiresSkillActionConfirmation('personal_memory', 'clear_all', 2, false), true);
  assert.equal(requiresSkillActionConfirmation('tasks', 'delete', 2, false), true);
  assert.equal(requiresSkillActionConfirmation('notes', 'search', 2, false), false);
  assert.equal(requiresSkillActionConfirmation('notes', 'delete', 2, true), false);
});

test('calendar time parser resolves explicit ISO and common relative local times', () => {
  const now = new Date(2026, 10, 1, 10, 0, 0, 0);
  assert.equal(parseCalendarTime('not a date', now), null);
  assert.equal(parseCalendarTime('tomorrow at 3 PM', now), new Date(2026, 10, 2, 15, 0, 0, 0).getTime());
  assert.equal(parseCalendarTime('today at 9 AM', now), null);
  assert.equal(parseCalendarTime('2026-11-03T10:30:00', now), new Date(2026, 10, 3, 10, 30, 0, 0).getTime());
});

test('model tool schemas only expose skills relevant to the request', () => {
  const skills = [
    { id: 'calculator' as const, name: 'Calculator', supportedActions: ['calculate'], description: 'Evaluates arithmetic locally.' },
    { id: 'notes' as const, name: 'Notes', supportedActions: ['create'], description: 'Stores private notes.' },
    { id: 'calendar' as const, name: 'Calendar', supportedActions: ['create'], description: 'Creates local events.' },
  ];
  const calculatorSchemas = buildToolSchemasDescription('Calculate 12 plus 5', skills);
  const unrelatedSchemas = buildToolSchemasDescription('Explain how a rainbow forms', skills);

  assert.match(calculatorSchemas, /calculator: calculate/);
  assert.match(calculatorSchemas, /- calculate:/);
  assert.doesNotMatch(calculatorSchemas, /notes:|create_note|delete_calendar_event/);
  assert.doesNotMatch(unrelatedSchemas, /run_skill|Registered skills/);
});

test('email draft tool is discoverable and explicitly described as unsent pending confirmation', () => {
  const skills = [
    { id: 'email' as const, name: 'Email Draft', supportedActions: ['compose'], description: 'Opens an email draft.' },
  ];
  const schemas = buildToolSchemasDescription('Compose an email draft', skills);
  assert.match(schemas, /compose_email/);
  assert.match(schemas, /never sends it/);
  assert.equal(requiresSkillActionConfirmation('email', 'compose', 3, false), true);
  assert.equal(requiresSkillActionConfirmation('email', 'compose', 3, true), false);
});

test('canonical tool IDs and explicit aliases resolve without guessing ambiguous skills', () => {
  const skills = [
    { id: 'reminders' as const, name: 'Reminders', supportedActions: ['create', 'list', 'cancel'] },
    { id: 'email' as const, name: 'Email Draft', supportedActions: ['compose'] },
    { id: 'notes' as const, name: 'Notes', supportedActions: ['create', 'list', 'delete'] },
  ];

  assert.equal(resolveSkillAction('reminders.create', {}, skills)?.skillId, 'reminders');
  assert.equal(resolveSkillAction('create_reminder', {}, skills)?.action, 'create');
  assert.equal(resolveSkillAction('reminders', { action: 'list' }, skills)?.action, 'list');
  assert.equal(resolveSkillAction('reminder', {}, skills), null);
  assert.equal(resolveSkillAction('composeEmail', {}, skills)?.skillId, 'email');
  assert.equal(resolveSkillAction('email.compose', {}, skills)?.action, 'compose');
  assert.equal(resolveSkillAction('notes', { action: 'delete' }, skills)?.action, 'delete');
});


test('end-to-end latency percentiles use bounded nearest-rank samples', () => {
  assert.equal(calculatePercentile([], 0.5), null);
  assert.equal(calculatePercentile([50, 10, 30, 20, 40], 0.5), 30);
  assert.equal(calculatePercentile([50, 10, 30, 20, 40], 0.95), 50);
  assert.equal(calculatePercentile([1, 2, 3], 2), 3);
});

test('privacy audit export does not certify unmeasured network egress', () => {
  const audit = usePrivacyAuditStore.getState();
  const exported = JSON.parse(audit.exportAuditJson());

  assert.equal(audit.totalBytesEgress, null);
  assert.equal(audit.auditEvents.length, 0);
  assert.equal(exported.totalBytesEgress, null);
  assert.equal(exported.zeroEgressCertified, false);
  assert.equal(exported.egressMeasurementStatus, 'unavailable');
});

test('network egress status reports app UID counters without certifying zero network use', () => {
  const audit = usePrivacyAuditStore.getState();
  audit.updateNetworkEgress(4096, 'app_uid_since_boot');
  const exported = JSON.parse(usePrivacyAuditStore.getState().exportAuditJson());
  assert.equal(exported.totalBytesEgress, 4096);
  assert.equal(exported.egressMeasurementScope, 'app_uid_since_boot');
  assert.equal(exported.zeroEgressCertified, false);

  audit.updateNetworkEgress(null, null);
  assert.equal(usePrivacyAuditStore.getState().totalBytesEgress, null);
  assert.equal(usePrivacyAuditStore.getState().egressMeasurementStatus, 'unavailable');
});
