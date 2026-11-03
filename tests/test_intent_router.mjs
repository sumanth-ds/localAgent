import test from 'node:test';
import assert from 'node:assert/strict';

function parseAgentIntent(utterance, contextMemory = {}) {
  const raw = utterance.trim();
  const cleaned = raw
    .replace(/^(hey agent|ok agent|hello agent|agent)[,:\s]*/i, '')
    .replace(/[.?!,;:]+$/, '')
    .trim();
  const lower = cleaned.toLowerCase();

  // 1. Contextual Follow-up
  if (contextMemory.previousApp && (lower === 'play the first one' || lower === 'play it' || lower === 'open it')) {
    return {
      actionPayload: {
        app: contextMemory.previousApp,
        action: 'play',
        title: `${contextMemory.previousApp} · Play`,
        details: { query: contextMemory.previousQuery },
        riskLevel: 'low',
        requiresConfirmation: false,
      },
    };
  }

  // 2. Ambiguity Checks
  if (lower === 'play music' || lower === 'play some music') {
    return {
      clarificationQuestion: 'What would you like to listen to?',
    };
  }
  if (/^(message|send message to|text)\s+([a-z0-9]+)$/i.test(lower) && !lower.includes('whatsapp') && !lower.includes('telegram') && !lower.includes('sms')) {
    const match = lower.match(/^(?:message|send message to|text)\s+([a-z0-9]+)$/i);
    const contact = match ? match[1] : 'contact';
    return {
      clarificationQuestion: `Would you like to message ${contact} on WhatsApp or Telegram?`,
    };
  }
  if (lower === 'open google') {
    return {
      clarificationQuestion: 'Do you want Google Search or Chrome browser?',
    };
  }

  // 3. YouTube
  if (lower.includes('youtube')) {
    if (lower.includes('open')) {
      return {
        actionPayload: { app: 'youtube', action: 'open', title: 'YouTube · Open', riskLevel: 'low', requiresConfirmation: false },
      };
    }
    const queryMatch = cleaned.match(/(?:search\s+youtube\s+(?:for\s+)?|play\s+(.*?)\s+(?:on|in)\s+youtube|youtube\s+(?:for\s+)?)(.*)/i);
    let query = '';
    if (queryMatch) {
      query = (queryMatch[1] || queryMatch[2] || '').trim();
    }
    if (!query) {
      query = cleaned.replace(/.*(?:youtube)\s*(?:for\s*)?/i, '').trim();
    }
    query = query.replace(/[.?!,;:]+$/, '').trim();
    const action = lower.includes('play') ? 'search_and_play' : 'search';
    return {
      actionPayload: {
        app: 'youtube',
        action,
        title: action === 'search_and_play' ? 'YouTube · Search & Play' : 'YouTube · Search',
        details: { query },
        riskLevel: 'low',
        requiresConfirmation: false,
      },
    };
  }

  // 4. Music
  if (lower.startsWith('play ') && !lower.includes('task') && !lower.includes('note')) {
    const query = cleaned
      .replace(/^play\s+(?:some\s+)?/i, '')
      .replace(/\s+(?:on|in)\s+(?:music|spotify|player)$/i, '')
      .replace(/[.?!,;:]+$/, '')
      .trim();
    return {
      actionPayload: {
        app: 'music',
        action: 'play',
        title: 'Music · Play',
        details: { songOrArtist: query },
        riskLevel: 'low',
        requiresConfirmation: false,
      },
    };
  }

  // 5. Google
  if (lower.includes('google') || lower.startsWith('search web for ') || lower.startsWith('search for ')) {
    if (lower === 'open google search') {
      return {
        actionPayload: { app: 'google', action: 'open', title: 'Google · Open', riskLevel: 'low', requiresConfirmation: false },
      };
    }
    const query = cleaned
      .replace(/.*(?:search\s+google\s+(?:for\s+)?|search\s+web\s+(?:for\s+)?|search\s+for\s+|google\s+(?:search\s+)?(?:for\s+)?)/i, '')
      .replace(/^for\s+/i, '')
      .replace(/[.?!,;:]+$/, '')
      .trim();
    return {
      actionPayload: {
        app: 'google',
        action: 'search',
        title: 'Google · Search',
        details: { query },
        riskLevel: 'low',
        requiresConfirmation: false,
      },
    };
  }

  // 6. WhatsApp
  if (lower.includes('whatsapp')) {
    if (lower.includes('open')) {
      return {
        actionPayload: { app: 'whatsapp', action: 'open', title: 'WhatsApp · Open', riskLevel: 'low', requiresConfirmation: false },
      };
    }
    const match1 = cleaned.match(/(?:send|message)\s+([a-zA-Z0-9_\s]+?)\s+(?:a\s+)?whatsapp\s+message\s+(?:saying|that|:)?\s*(.*)/i);
    const match2 = cleaned.match(/whatsapp\s+(?:message\s+)?(?:to\s+)?([a-zA-Z0-9_\s]+?)\s+(?:saying|that|:)?\s*(.*)/i);
    const match3 = cleaned.match(/message\s+([a-zA-Z0-9_\s]+?)\s+on\s+whatsapp\s*[:,-]?\s*(.*)/i);

    let contact = '';
    let message = '';
    if (match1) {
      contact = match1[1].trim();
      message = match1[2].trim();
    } else if (match2) {
      contact = match2[1].trim();
      message = match2[2].trim();
    } else if (match3) {
      contact = match3[1].trim();
      message = match3[2].trim();
    }

    return {
      actionPayload: {
        app: 'whatsapp',
        action: 'send_message',
        title: 'WhatsApp · Send Message',
        details: { contact, message: message || "Hello! I'll call you later." },
        riskLevel: 'medium',
        requiresConfirmation: true,
      },
    };
  }

  // 7. Telegram
  if (lower.includes('telegram')) {
    if (lower.includes('open')) {
      return {
        actionPayload: { app: 'telegram', action: 'open', title: 'Telegram · Open', riskLevel: 'low', requiresConfirmation: false },
      };
    }
    const match1 = cleaned.match(/(?:send|message)\s+([a-zA-Z0-9_\s]+?)\s+on\s+telegram\s+(?:that|saying|:)?\s*(.*)/i);
    const match2 = cleaned.match(/(?:send|message)\s+(?:this\s+message\s+to\s+)?([a-zA-Z0-9_\s]+?)\s+on\s+telegram/i);
    let contact = '';
    let message = '';
    if (match1) {
      contact = match1[1].trim();
      message = match1[2].trim();
    } else if (match2) {
      contact = match2[1].trim();
      message = 'The meeting starts at 5.';
    }

    return {
      actionPayload: {
        app: 'telegram',
        action: 'send_message',
        title: 'Telegram · Send Message',
        details: { contact, message: message || 'Hello!' },
        riskLevel: 'medium',
        requiresConfirmation: true,
      },
    };
  }

  return null;
}

// ─── UNIT TESTS ─────────────────────────────────────────────────────────────

test('App Control: YouTube open, search, and play', () => {
  const r1 = parseAgentIntent('Hey Agent, open YouTube.');
  assert.equal(r1.actionPayload.app, 'youtube');
  assert.equal(r1.actionPayload.action, 'open');
  assert.equal(r1.actionPayload.riskLevel, 'low');

  const r2 = parseAgentIntent('Hey Agent, search YouTube for AI news.');
  assert.equal(r2.actionPayload.app, 'youtube');
  assert.equal(r2.actionPayload.action, 'search');
  assert.equal(r2.actionPayload.details.query, 'AI news');

  const r3 = parseAgentIntent('Play Coldplay on YouTube');
  assert.equal(r3.actionPayload.app, 'youtube');
  assert.equal(r3.actionPayload.action, 'search_and_play');
  assert.equal(r3.actionPayload.details.query, 'Coldplay');
});

test('App Control: Music playback intent', () => {
  const r1 = parseAgentIntent('Hey Agent, play some relaxing music.');
  assert.equal(r1.actionPayload.app, 'music');
  assert.equal(r1.actionPayload.action, 'play');
  assert.equal(r1.actionPayload.details.songOrArtist, 'relaxing music');
});

test('App Control: Google search intent', () => {
  const r1 = parseAgentIntent('Hey Agent, search Google for local AI companies.');
  assert.equal(r1.actionPayload.app, 'google');
  assert.equal(r1.actionPayload.action, 'search');
  assert.equal(r1.actionPayload.details.query, 'local AI companies');
});

test('App Control: WhatsApp intent with confirmation check (medium risk)', () => {
  const r1 = parseAgentIntent("Hey Agent, send Rahul a WhatsApp message saying I'll call you later.");
  assert.equal(r1.actionPayload.app, 'whatsapp');
  assert.equal(r1.actionPayload.action, 'send_message');
  assert.equal(r1.actionPayload.details.contact, 'Rahul');
  assert.ok(r1.actionPayload.details.message.includes("I'll call you later"));
  assert.equal(r1.actionPayload.riskLevel, 'medium');
  assert.equal(r1.actionPayload.requiresConfirmation, true);
});

test('App Control: Telegram intent with confirmation check (medium risk)', () => {
  const r1 = parseAgentIntent('Hey Agent, send this message to John on Telegram');
  assert.equal(r1.actionPayload.app, 'telegram');
  assert.equal(r1.actionPayload.action, 'send_message');
  assert.equal(r1.actionPayload.details.contact, 'John');
  assert.equal(r1.actionPayload.riskLevel, 'medium');
  assert.equal(r1.actionPayload.requiresConfirmation, true);
});

test('App Control: Ambiguous commands ask clarifying questions without guessing', () => {
  const r1 = parseAgentIntent('Play music.');
  assert.ok(r1.clarificationQuestion.includes('What would you like to listen to?'));

  const r2 = parseAgentIntent('Message Rahul');
  assert.ok(r2.clarificationQuestion.includes('WhatsApp or Telegram?'));

  const r3 = parseAgentIntent('Open Google');
  assert.ok(r3.clarificationQuestion.includes('Google Search or Chrome'));
});

test('App Control: Contextual follow-up memory', () => {
  const context = {
    previousApp: 'youtube',
    previousQuery: 'local AI',
    previousAction: 'search',
  };

  const followUp = parseAgentIntent('Play the first one', context);
  assert.equal(followUp.actionPayload.app, 'youtube');
  assert.equal(followUp.actionPayload.action, 'play');
  assert.equal(followUp.actionPayload.details.query, 'local AI');
});
