import test from 'node:test';
import assert from 'node:assert/strict';
import { SMSHandler } from '../src/engine/agent/handlers/SMSHandler';
import { SMSSkill } from '../src/engine/skills/SMSSkill';
import { ContactResolutionEngine } from '../src/engine/contacts/ContactResolutionEngine';
import { IntentRouter } from '../src/engine/agent/IntentRouter';
import ExpoAgentTools from '../modules/expo-agent-tools/src';

const originalExecuteTool = (ExpoAgentTools as any).executeTool;

test.afterEach(() => {
  (ExpoAgentTools as any).executeTool = originalExecuteTool;
});

test('SMSHandler passes confirmed: true to send_sms_direct and succeeds', async () => {
  const calls: Array<{ tool: string; payload: any }> = [];
  (ExpoAgentTools as any).executeTool = async (tool: string, rawPayload: string) => {
    const payload = JSON.parse(rawPayload);
    calls.push({ tool, payload });
    if (tool === 'search_smart_contact') {
      return JSON.stringify({
        status: 'success',
        bestMatch: { name: 'Rahul Sharma', phone: '+919876543210' },
        contacts: [{ name: 'Rahul Sharma', phone: '+919876543210', matchType: 'exact', score: 1000 }],
      });
    }
    if (tool === 'send_sms_direct') {
      if (!payload.confirmed) {
        return JSON.stringify({
          status: 'pending_confirmation',
          needsConfirmation: true,
          message: "Action 'SEND_SMS' modifies external state or incurs communication costs.",
        });
      }
      return JSON.stringify({
        status: 'success',
        message: `SMS sent directly to ${payload.name} (${payload.phoneNumber}).`,
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const handler = new SMSHandler();
  const res = await handler.handle('send_message', {
    contact: 'Rahul Sharma',
    message: 'Running 5 mins late',
  });

  const smsCall = calls.find(c => c.tool === 'send_sms_direct');
  assert.ok(smsCall);
  assert.equal(smsCall.payload.confirmed, true);
  assert.equal(res.success, true);
  assert.match(res.message, /SMS sent directly to Rahul Sharma/);
});

test('SMSHandler does not report success when native returns pending_confirmation', async () => {
  (ExpoAgentTools as any).executeTool = async (tool: string) => {
    if (tool === 'send_sms_direct') {
      return JSON.stringify({
        status: 'pending_confirmation',
        needsConfirmation: true,
        message: "Action 'SEND_SMS' modifies external state or incurs communication costs.",
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const handler = new SMSHandler();
  const res = await handler.handle('send_message', {
    phone: '9876543210',
    message: 'Hello',
  });

  assert.equal(res.success, false);
});

test('SMSSkill passes confirmed: true when executing send action', async () => {
  const calls: Array<{ tool: string; payload: any }> = [];
  (ExpoAgentTools as any).executeTool = async (tool: string, rawPayload: string) => {
    const payload = JSON.parse(rawPayload);
    calls.push({ tool, payload });
    if (tool === 'send_sms_direct') {
      return JSON.stringify({ status: 'success', message: 'SMS sent' });
    }
    return JSON.stringify({ status: 'success' });
  };

  const skill = new SMSSkill();
  const result = await skill.execute(
    'send',
    { phoneNumber: '9876543210', message: 'On my way' },
    { sessionId: 'test', isConfirmedByUser: true }
  );

  const smsCall = calls.find(c => c.tool === 'send_sms_direct');
  assert.ok(smsCall);
  assert.equal(smsCall.payload.confirmed, true);
  assert.equal(result.success, true);
});

test('ContactResolutionEngine does not mark single exact match as ambiguous when partial matches exist', async () => {
  (ExpoAgentTools as any).executeTool = async (tool: string) => {
    if (tool === 'search_smart_contact') {
      return JSON.stringify({
        status: 'success',
        contacts: [
          { name: 'Mom', phone: '+919876543210', matchType: 'exact', score: 1000 },
          { name: 'Mom Home', phone: '+919811112222', matchType: 'prefix', score: 900 },
          { name: 'Mom Work', phone: '+919833334444', matchType: 'prefix', score: 900 },
        ],
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const engine = ContactResolutionEngine.getInstance();
  const res = await engine.resolveContact('Mom');

  assert.equal(res.success, true);
  assert.equal(res.ambiguous, false);
  assert.equal(res.bestMatch?.name, 'Mom');
});

test('ContactResolutionEngine deduplicates same phone number with and without country code', async () => {
  (ExpoAgentTools as any).executeTool = async (tool: string) => {
    if (tool === 'search_smart_contact') {
      return JSON.stringify({
        status: 'success',
        contacts: [
          { name: 'Rahul Sharma', phone: '+91 98765 43210', matchType: 'multi_token', score: 920 },
          { name: 'Rahul Sharma', phone: '9876543210', matchType: 'multi_token', score: 920 },
        ],
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const engine = ContactResolutionEngine.getInstance();
  const res = await engine.resolveContact('Rahul Sharma');

  assert.equal(res.success, true);
  assert.equal(res.ambiguous, false);
  assert.equal(res.contacts.length, 1);
});

test('ContactResolutionEngine flags genuinely ambiguous matches with similar scores', async () => {
  (ExpoAgentTools as any).executeTool = async (tool: string) => {
    if (tool === 'search_smart_contact') {
      return JSON.stringify({
        status: 'success',
        contacts: [
          { name: 'Rahul Sharma', phone: '9876543210', matchType: 'token', score: 880 },
          { name: 'Rahul Verma', phone: '9811122233', matchType: 'token', score: 880 },
        ],
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const engine = ContactResolutionEngine.getInstance();
  const res = await engine.resolveContact('Rahul');

  assert.equal(res.success, true);
  assert.equal(res.ambiguous, true);
  assert.equal(res.contacts.length, 2);
});

test('IntentRouter extracts multi-word contact names for SMS with saying keyword', () => {
  const router = new IntentRouter();
  const result = router.parseIntent("text Rahul Sharma saying I'll be late");

  assert.equal(result?.actionPayload?.app, 'sms');
  assert.equal(result?.actionPayload?.details.contact, 'Rahul Sharma');
  assert.equal(result?.actionPayload?.details.message, "I'll be late");
});

test('IntentRouter cleans conversational prefixes and suffixes from call targets', () => {
  const router = new IntentRouter();
  const r1 = router.parseIntent('call my mom please');
  const r2 = router.parseIntent('call to Dr. Smith');

  assert.equal(r1?.actionPayload?.details.contact, 'mom');
  assert.equal(r2?.actionPayload?.details.contact, 'Dr. Smith');
});
