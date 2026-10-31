import assert from 'node:assert/strict';
import test from 'node:test';
import { requiresExplicitConfirmation, shouldRequireActionConfirmation } from '../src/engine/security/ConfirmationPolicy';
import { usePrivacyAuditStore } from '../src/state/usePrivacyAuditStore';

test('Tier 3 policy requires explicit user confirmation', () => {
  assert.equal(requiresExplicitConfirmation(3, false), true);
  assert.equal(requiresExplicitConfirmation(3, true), false);
  assert.equal(requiresExplicitConfirmation(2, false), false);
});

test('high-risk actions always require confirmation, including FULL app permissions', () => {
  assert.equal(shouldRequireActionConfirmation('high', false, 'FULL'), true);
  assert.equal(shouldRequireActionConfirmation('high', true, 'FULL'), true);
  assert.equal(shouldRequireActionConfirmation('medium', true, 'FULL'), true);
  assert.equal(shouldRequireActionConfirmation('medium', true, 'CONFIRM'), true);
  assert.equal(shouldRequireActionConfirmation('medium', false, 'FULL'), false);
  assert.equal(shouldRequireActionConfirmation('low', false, 'CONFIRM'), true);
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
