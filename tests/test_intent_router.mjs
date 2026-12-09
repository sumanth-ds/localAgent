import test from 'node:test';
import assert from 'node:assert/strict';
import { IntentRouter } from '../src/engine/agent/IntentRouter';

function parseAgentIntent(utterance, contextMemory = {}) {
  const router = IntentRouter.getInstance();
  if (Object.keys(contextMemory).length > 0) {
    router.updateContext(contextMemory);
  }
  return router.parseIntent(utterance);
}

// ─── UNIT TESTS ─────────────────────────────────────────────────────────────

test('App Control: YouTube open, search, and play', () => {
  const r1 = parseAgentIntent('Hey Agent, open YouTube.');
  assert.ok(r1 && r1.actionPayload);
  assert.equal(r1.actionPayload.app, 'youtube');
  assert.equal(r1.actionPayload.action, 'open');
  assert.equal(r1.actionPayload.riskLevel, 'low');

  const r2 = parseAgentIntent('Hey Agent, search YouTube for AI news.');
  assert.ok(r2 && r2.actionPayload);
  assert.equal(r2.actionPayload.app, 'youtube');
  assert.equal(r2.actionPayload.action, 'search');
  assert.equal(r2.actionPayload.details.query, 'AI news');

  const r3 = parseAgentIntent('Play Coldplay on YouTube');
  assert.ok(r3 && r3.actionPayload);
  assert.equal(r3.actionPayload.app, 'youtube');
  assert.equal(r3.actionPayload.action, 'search_and_play');
  assert.equal(r3.actionPayload.details.query, 'Coldplay');
});

test('App Control: Music playback intent', () => {
  const r1 = parseAgentIntent('Hey Agent, play some relaxing music.');
  assert.ok(r1 && r1.actionPayload);
  assert.equal(r1.actionPayload.app, 'music');
  assert.equal(r1.actionPayload.action, 'play');
  assert.equal(r1.actionPayload.details.songOrArtist, 'relaxing music');
});

test('App Control: Google search intent', () => {
  const r1 = parseAgentIntent('Hey Agent, search Google for local AI companies.');
  assert.ok(r1 && r1.actionPayload);
  assert.equal(r1.actionPayload.app, 'google');
  assert.equal(r1.actionPayload.action, 'search');
  assert.equal(r1.actionPayload.details.query, 'local AI companies');
});

test('App Control: WhatsApp intent with confirmation check (medium risk)', () => {
  const r1 = parseAgentIntent("Hey Agent, send Rahul a WhatsApp message saying I'll call you later.");
  assert.ok(r1 && r1.actionPayload);
  assert.equal(r1.actionPayload.app, 'whatsapp');
  assert.equal(r1.actionPayload.action, 'send_message');
  assert.equal(r1.actionPayload.details.contact, 'Rahul');
  assert.ok(r1.actionPayload.details.message.includes("I'll call you later"));
  assert.equal(r1.actionPayload.riskLevel, 'medium');
  assert.equal(r1.actionPayload.requiresConfirmation, true);
});

test('App Control: Telegram intent with confirmation check (medium risk)', () => {
  const r1 = parseAgentIntent('Hey Agent, send this message to John on Telegram');
  assert.ok(r1 && r1.actionPayload);
  assert.equal(r1.actionPayload.app, 'telegram');
  assert.equal(r1.actionPayload.action, 'send_message');
  assert.equal(r1.actionPayload.details.contact, 'John');
  assert.equal(r1.actionPayload.riskLevel, 'medium');
  assert.equal(r1.actionPayload.requiresConfirmation, true);
});

test('App Control: Ambiguous commands ask clarifying questions without guessing', () => {
  const r1 = parseAgentIntent('Play music.');
  assert.ok(r1 && r1.clarificationQuestion);
  assert.ok(r1.clarificationQuestion.includes('What would you like to listen to?'));

  const r2 = parseAgentIntent('Message Rahul');
  assert.ok(r2 && r2.clarificationQuestion);
  assert.ok(r2.clarificationQuestion.includes('WhatsApp or Telegram?'));

  const r3 = parseAgentIntent('Open Google');
  assert.ok(r3 && r3.clarificationQuestion);
  assert.ok(r3.clarificationQuestion.includes('Google Search or Chrome'));
});

test('App Control: Contextual follow-up memory', () => {
  const context = {
    previousApp: 'youtube',
    previousQuery: 'local AI',
    previousAction: 'search',
  };

  const followUp = parseAgentIntent('Play the first one', context);
  assert.ok(followUp && followUp.actionPayload);
  assert.equal(followUp.actionPayload.app, 'youtube');
  assert.equal(followUp.actionPayload.action, 'play');
  assert.equal(followUp.actionPayload.details.query, 'local AI');
});
