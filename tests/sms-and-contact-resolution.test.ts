import test from 'node:test';
import assert from 'node:assert/strict';
import { SMSHandler } from '../src/engine/agent/handlers/SMSHandler';
import { SMSSkill } from '../src/engine/skills/SMSSkill';
import {
  ContactResolutionEngine,
  computeFinalContactScore,
  computeNameMatchScore,
  decideContactResolution,
  indianPhoneticNormalize,
  rankContactsSafely,
} from '../src/engine/contacts/ContactResolutionEngine';
import { ContactAliasStore } from '../src/engine/contacts/ContactAliasStore';
import { PhoneHandler } from '../src/engine/agent/handlers/PhoneHandler';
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

test('Phonetic normalization matches Indian name variants (Kartik/Karthik, Sumant/Sumanth, Raul/Rahul)', () => {
  assert.equal(indianPhoneticNormalize('Kartik'), indianPhoneticNormalize('Karthik'));
  assert.equal(indianPhoneticNormalize('Sumant'), indianPhoneticNormalize('Sumanth'));
  assert.equal(indianPhoneticNormalize('Raul'), indianPhoneticNormalize('Rahul'));

  const m1 = computeNameMatchScore('Karthik', 'Kartik');
  const m2 = computeNameMatchScore('Sumanth', 'Sumant');
  const m3 = computeNameMatchScore('Rahul', 'Raul');
  assert.ok(m1.matchScore >= 0.94);
  assert.ok(m2.matchScore >= 0.94);
  assert.ok(m3.matchScore >= 0.94);
});

test('Scoring prevents favorite/frequent prior from overriding a clearly better name match', async () => {
  const rahulSharmaFinal = computeFinalContactScore(0.95, 0.20);
  const rahulVermaFinal = computeFinalContactScore(0.90, 0.90);
  assert.ok(Math.abs(rahulSharmaFinal - 0.8375) < 0.001);
  assert.ok(Math.abs(rahulVermaFinal - 0.90) < 0.001);

  const ranked = rankContactsSafely([
    { name: 'Rahul Verma', matchScore: 0.90, matchConfidence: rahulVermaFinal },
    { name: 'Rahul Sharma', matchScore: 0.95, matchConfidence: rahulSharmaFinal },
  ]);
  assert.equal(ranked[0].name, 'Rahul Sharma');

  (ExpoAgentTools as any).executeTool = async (tool: string) => {
    if (tool === 'search_smart_contact') {
      return JSON.stringify({
        status: 'success',
        contacts: [
          {
            name: 'Rahul Verma',
            phone: '9811122233',
            contactId: 2,
            matchType: 'multi_token',
            matchScore: 0.90,
            priorScore: 0.90,
          },
          {
            name: 'Rahul Sharma',
            phone: '9876543210',
            contactId: 1,
            matchType: 'multi_token',
            matchScore: 0.95,
            priorScore: 0.20,
          },
        ],
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const res = await ContactResolutionEngine.getInstance().resolveForAction('Rahul Sharma');
  assert.equal(res.status, 'ambiguous');
  assert.equal(res.decision, 'DISAMBIGUATE');
  assert.equal(res.candidates[0].name, 'Rahul Sharma');
});

test('3-way confidence decision rules leave no gap (including 0.90 score with 0.09 margin)', () => {
  const notFound = decideContactResolution([{ matchScore: 0.71, matchConfidence: 0.71 }]);
  assert.equal(notFound.decision, 'NOT_FOUND');

  const gapCase = decideContactResolution([
    { matchScore: 0.92, matchConfidence: 0.90 },
    { matchScore: 0.83, matchConfidence: 0.81 },
  ]);
  assert.equal(gapCase.decision, 'DISAMBIGUATE');

  const direct = decideContactResolution([
    { matchScore: 0.96, matchConfidence: 0.92 },
    { matchScore: 0.80, matchConfidence: 0.78 },
  ]);
  assert.equal(direct.decision, 'DIRECT_CALL');
});

test('Relationship and custom aliases resolve explicitly without inferring from name or phone', async () => {
  const aliasStore = ContactAliasStore.getInstance();
  aliasStore.clear();
  aliasStore.setAlias('Office Manager', {
    contactId: 42,
    contactName: 'Priya Nair',
    phone: '+919800011122',
  });

  (ExpoAgentTools as any).executeTool = async (tool: string, rawPayload: string) => {
    const payload = JSON.parse(rawPayload);
    if (tool === 'search_smart_contact') {
      assert.equal(payload.query, 'Priya Nair');
      return JSON.stringify({
        status: 'success',
        contacts: [
          {
            name: 'Priya Nair',
            phone: '+919800011122',
            contactId: 42,
            matchType: 'exact',
            matchScore: 0.98,
            priorScore: 0.60,
          },
        ],
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const res = await ContactResolutionEngine.getInstance().resolveForAction('Office Manager');
  assert.equal(res.status, 'resolved');
  assert.equal(res.decision, 'DIRECT_CALL');
  assert.equal(res.candidate?.name, 'Priya Nair');
  aliasStore.clear();
});

test('Multi-number selection honors mobile hint, disambiguates equal numbers, and handles missing numbers', async () => {
  (ExpoAgentTools as any).executeTool = async (tool: string) => {
    if (tool === 'search_smart_contact') {
      return JSON.stringify({
        status: 'success',
        contacts: [
          {
            name: 'Rahul Sharma',
            phone: '9811111111',
            contactId: 10,
            matchType: 'exact',
            matchScore: 1.0,
            priorScore: 0.5,
            phones: [
              { number: '9811111111', type: 'Home', isPrimary: false },
              { number: '9822222222', type: 'Mobile', isPrimary: false },
            ],
          },
        ],
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const engine = ContactResolutionEngine.getInstance();
  const ambiguousNumbers = await engine.resolveForAction('Rahul Sharma');
  assert.equal(ambiguousNumbers.status, 'ambiguous');
  assert.equal(ambiguousNumbers.decision, 'DISAMBIGUATE');
  assert.equal(ambiguousNumbers.candidates.length, 2);

  const mobileHinted = await engine.resolveForAction('Rahul Sharma', { phoneTypeHint: 'mobile' });
  assert.equal(mobileHinted.status, 'resolved');
  assert.equal(mobileHinted.candidate?.phone, '9822222222');

  const router = new IntentRouter();
  const parsed = router.parseIntent('call Rahul Sharma mobile');
  assert.equal(parsed?.actionPayload?.details.contact, 'Rahul Sharma');
  assert.equal(parsed?.actionPayload?.details.phoneTypeHint, 'mobile');

  const noNumber = engine.selectPhoneNumberForContact({
    name: 'No Phone Contact',
    phone: '',
    phones: [],
    matchType: 'exact',
    matchScore: 1.0,
    priorScore: 0.5,
    matchConfidence: 0.92,
  });
  assert.equal(noNumber.status, 'no_usable_number');
});

test('PhoneHandler falls back to ACTION_DIAL UI when CALL_PHONE is unavailable', async () => {
  (ExpoAgentTools as any).executeTool = async (tool: string) => {
    if (tool === 'search_smart_contact') {
      return JSON.stringify({
        status: 'success',
        contacts: [
          {
            name: 'Ananya',
            phone: '+919900011223',
            contactId: 7,
            matchType: 'exact',
            matchScore: 1.0,
            priorScore: 0.5,
          },
        ],
      });
    }
    if (tool === 'direct_call_with_speaker') {
      return JSON.stringify({
        status: 'CALL_UI_OPENED',
        message: 'Phone dialer opened for Ananya.',
        phone: '+919900011223',
      });
    }
    return JSON.stringify({ status: 'success' });
  };

  const handler = new PhoneHandler();
  const res = await handler.handle('call', { contact: 'Ananya' });
  assert.equal(res.success, true);
  assert.equal(res.handedOffApp, 'Phone Dialer');
});
