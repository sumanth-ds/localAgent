/**
 * @file voice-conversation-flow-fixes.test.ts
 * @description Regression tests for all ISSUE-00x defects identified and fixed
 * in the 2026-11-04 voice conversation flow audit.
 *
 * Tests verify:
 *   ISSUE-004: VoiceStateMachine SPEAKING + TTS_COMPLETED → COOLDOWN (not IDLE) in session-active mode
 *   ISSUE-007: LocalTTSEngine.cancelStreamingSpeech() resets streamActive to prevent pump deadlock
 *
 * Tests that require native RN modules (LocalTTSEngine, ConversationPipeline, IntentRouter)
 * depend on the native harness and are excluded from the Node test runner.
 * They are verified structurally via type checking and the production-voice-architecture tests.
 */

// Set up globals required by some imports
(global as any).__DEV__ = true;

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';

// ─── Helper: reset Zustand store between tests ───────────────────────────────
function resetStore() {
  useVoiceSessionStore.getState().resetSession();
}

// ─── ISSUE-004: VoiceStateMachine continuous session mode ─────────────────────
describe('ISSUE-004: VoiceStateMachine continuous session mode', () => {
  it('TOUCH_MIC_PRESSED activates session; TTS_COMPLETED goes to COOLDOWN not IDLE', () => {
    resetStore();
    // Dynamically require so we get a fresh import within test globals
    const { VoiceStateMachine } = require('../src/engine/voice/VoiceStateMachine');
    const vsm = new VoiceStateMachine();

    // Activate session via touch press
    vsm.transition('TOUCH_MIC_PRESSED');
    assert.equal(vsm.getCurrentState(), 'LISTENING', 'Should enter LISTENING');

    vsm.transition('VAD_SPEECH_ENDPOINT');
    assert.equal(vsm.getCurrentState(), 'TRANSCRIBING', 'Should enter TRANSCRIBING');

    vsm.transition('STT_TRANSCRIPTION_DONE');
    assert.equal(vsm.getCurrentState(), 'THINKING', 'Should enter THINKING');

    vsm.transition('LLM_FIRST_TOKEN');
    assert.equal(vsm.getCurrentState(), 'SPEAKING', 'Should enter SPEAKING');

    // FIX ISSUE-004: With an active session, TTS_COMPLETED must NOT drop to IDLE
    vsm.transition('TTS_COMPLETED');
    const afterTts = vsm.getCurrentState();
    assert.notEqual(afterTts, 'IDLE', 'TTS_COMPLETED in an active session must not go to IDLE');
    assert.equal(afterTts, 'COOLDOWN', 'TTS_COMPLETED in session-active mode should go to COOLDOWN');
  });

  it('COOLDOWN_EXPIRED in session-active mode returns to LISTENING (via same instance)', () => {
    resetStore();
    const { VoiceStateMachine } = require('../src/engine/voice/VoiceStateMachine');
    // Use ONE instance for the full flow to preserve isSessionActive
    const vsm = new VoiceStateMachine();

    vsm.transition('TOUCH_MIC_PRESSED'); // sets isSessionActive = true
    vsm.transition('VAD_SPEECH_ENDPOINT');
    vsm.transition('STT_TRANSCRIPTION_DONE');
    vsm.transition('LLM_FIRST_TOKEN');
    vsm.transition('TTS_COMPLETED'); // → COOLDOWN (isSessionActive=true)

    assert.equal(vsm.getCurrentState(), 'COOLDOWN', 'Should be in COOLDOWN before firing COOLDOWN_EXPIRED');

    // Manually fire COOLDOWN_EXPIRED on same instance — isSessionActive is still true
    vsm.transition('COOLDOWN_EXPIRED');
    const finalState = vsm.getCurrentState();
    assert.equal(finalState, 'LISTENING', 'COOLDOWN_EXPIRED in session-active mode should re-arm LISTENING');
  });

  it('RESET in session-active mode clears to IDLE', () => {
    resetStore();
    const { VoiceStateMachine } = require('../src/engine/voice/VoiceStateMachine');
    const vsm = new VoiceStateMachine();
    vsm.transition('TOUCH_MIC_PRESSED');
    assert.equal(vsm.getCurrentState(), 'LISTENING');
    vsm.transition('RESET');
    assert.equal(vsm.getCurrentState(), 'IDLE', 'RESET should always go to IDLE');
  });

  it('without TOUCH_MIC_PRESSED, TTS_COMPLETED in ALWAYS_ON mode goes to COOLDOWN', () => {
    resetStore();
    const { VoiceStateMachine } = require('../src/engine/voice/VoiceStateMachine');
    const vsm = new VoiceStateMachine();
    vsm.setAlwaysOnMode(true);
    vsm.transition('WAKE_WORD_DETECTED');
    vsm.transition('VAD_SPEECH_ENDPOINT');
    vsm.transition('STT_TRANSCRIPTION_DONE');
    vsm.transition('LLM_FIRST_TOKEN');
    vsm.transition('TTS_COMPLETED');
    assert.equal(vsm.getCurrentState(), 'COOLDOWN', 'AlwaysOn TTS_COMPLETED → COOLDOWN');
    vsm.transition('COOLDOWN_EXPIRED');
    assert.equal(vsm.getCurrentState(), 'ALWAYS_ON', 'AlwaysOn COOLDOWN_EXPIRED → ALWAYS_ON');
  });

  it('USER_BARGE_IN during SPEAKING immediately returns to LISTENING', () => {
    resetStore();
    const { VoiceStateMachine } = require('../src/engine/voice/VoiceStateMachine');
    const vsm = new VoiceStateMachine();
    vsm.transition('TOUCH_MIC_PRESSED');
    vsm.transition('VAD_SPEECH_ENDPOINT');
    vsm.transition('STT_TRANSCRIPTION_DONE');
    vsm.transition('LLM_FIRST_TOKEN');
    // Barge-in while speaking
    vsm.transition('USER_BARGE_IN');
    assert.equal(vsm.getCurrentState(), 'LISTENING', 'USER_BARGE_IN should immediately return to LISTENING');
  });

  it('TIMEOUT_ERROR while LISTENING returns to IDLE (non-session) or ALWAYS_ON', () => {
    resetStore();
    const { VoiceStateMachine } = require('../src/engine/voice/VoiceStateMachine');
    const vsm = new VoiceStateMachine();
    vsm.transition('TOUCH_MIC_PRESSED');
    // Simulate timeout without speaking (inactivity)
    vsm.transition('TIMEOUT_ERROR');
    // Not in always-on mode, so should go IDLE
    assert.equal(vsm.getCurrentState(), 'IDLE', 'TIMEOUT_ERROR in LISTENING (non-always-on) → IDLE');
  });
});

// ─── ISSUE-007: LocalTTSEngine cancel does not block pump ────────────────────
describe('ISSUE-007: LocalTTSEngine.cancelStreamingSpeech resets streamActive', () => {
  it('LocalTTSEngine class has cancelStreamingSpeech that resets streamActive before clearing queue', () => {
    // Read the source to verify the fix is present (since we cannot import native modules in Node)
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/engine/voice/LocalTTSEngine.ts'),
      'utf8'
    );
    // The fix must set streamActive = false BEFORE clearing the queue
    const cancelIdx = src.indexOf('cancelStreamingSpeech()');
    assert.ok(cancelIdx !== -1, 'cancelStreamingSpeech method must exist');
    const cancelBody = src.slice(cancelIdx, cancelIdx + 400);
    const activeResetIdx = cancelBody.indexOf('this.streamActive = false');
    const queueClearIdx = cancelBody.indexOf('this.streamQueue = []');
    assert.ok(activeResetIdx !== -1, 'cancelStreamingSpeech must reset streamActive');
    assert.ok(
      activeResetIdx < queueClearIdx,
      'streamActive must be reset BEFORE clearing streamQueue to prevent pump deadlock'
    );
  });
});

// ─── ISSUE-002: ConversationPipeline uses singleton ──────────────────────────
describe('ISSUE-002: ConversationPipeline uses LocalTTSEngine singleton', () => {
  it('ConversationPipeline source uses getInstance() not constructor instantiation', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/features/voice/conversation/ConversationPipeline.ts'),
      'utf8'
    );
    assert.ok(
      src.includes('private tts = LocalTTSEngine.getInstance()'),
      'ConversationPipeline must instantiate tts using LocalTTSEngine.getInstance()'
    );
  });
});

// ─── ISSUE-005: VoiceAgentOrchestrator does not call TTS ─────────────────────
describe('ISSUE-005: VoiceAgentOrchestrator no longer owns TTS', () => {
  it('processVoicePipeline source does not contain tts.speak() call', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/engine/agent/VoiceAgentOrchestrator.ts'),
      'utf8'
    );
    // The problematic tts.speak() block should be gone
    assert.ok(
      !src.includes('await tts.speak(responseText)'),
      'VoiceAgentOrchestrator.processVoicePipeline must not call tts.speak() — causes double TTS'
    );
  });
});

// ─── ISSUE-006: Generation counter in ConversationPipeline ───────────────────
describe('ISSUE-006: ConversationPipeline uses generation counter for cancellation', () => {
  it('ConversationPipeline source has activeGeneration and AbortController pattern', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/features/voice/conversation/ConversationPipeline.ts'),
      'utf8'
    );
    assert.ok(src.includes('activeGeneration'), 'Must use generation counter to detect superseded turns');
    assert.ok(src.includes('AbortController'), 'Must use AbortController for cancellation');
    assert.ok(src.includes('activeAbortController?.abort()'), 'Must abort previous turn on new entry');
  });
});

// ─── ISSUE-009: Native VoiceSessionManager emits onReadyToListen ─────────────
describe('ISSUE-009: VoiceSessionManager emits onReadyToListen after TTS', () => {
  it('VoiceSessionManager.kt onSpeakingCompleted emits onReadyToListen in continuous mode', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/VoiceSessionManager.kt'),
      'utf8'
    );
    assert.ok(
      src.includes('onReadyToListen'),
      'VoiceSessionManager.onSpeakingCompleted must emit onReadyToListen for the TS layer to restart recognition'
    );
  });

  it('ExpoVoiceServiceModule declares onReadyToListen as an event', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/ExpoVoiceServiceModule.kt'),
      'utf8'
    );
    assert.ok(src.includes('"onReadyToListen"'), 'ExpoVoiceServiceModule must declare onReadyToListen event');
  });

  it('NativeSpeechEngine.ts subscribes to onReadyToListen', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/engine/voice/NativeSpeechEngine.ts'),
      'utf8'
    );
    assert.ok(src.includes('onReadyToListen'), 'NativeSpeechEngine must subscribe to onReadyToListen event');
  });
});

// ─── ISSUE-013: VoiceForegroundService uses START_REDELIVER_INTENT ────────────
describe('ISSUE-013: VoiceForegroundService resilience to process kill', () => {
  it('ACTION_START_CAPTURE uses START_REDELIVER_INTENT instead of START_NOT_STICKY', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/VoiceForegroundService.kt'),
      'utf8'
    );
    // Find the onStartCommand block where intent.action == ACTION_START_CAPTURE is handled
    const captureIdx = src.indexOf('intent.action == ACTION_START_CAPTURE');
    assert.ok(captureIdx !== -1, 'intent.action == ACTION_START_CAPTURE handler must exist');
    const captureBlock = src.slice(captureIdx, captureIdx + 1200);
    assert.ok(
      captureBlock.includes('START_REDELIVER_INTENT'),
      'Voice capture service must use START_REDELIVER_INTENT so Android re-delivers intent after process kill'
    );
  });
});

// ─── ISSUE-008: NativeSpeechEngine subscribes to native conversation state ───
describe('ISSUE-008: NativeSpeechEngine bridges native conversation state events', () => {
  it('NativeSpeechEngine subscribes to onConversationStateChanged', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/engine/voice/NativeSpeechEngine.ts'),
      'utf8'
    );
    assert.ok(
      src.includes('onConversationStateChanged'),
      'NativeSpeechEngine must subscribe to native onConversationStateChanged events'
    );
  });

  it('ConversationController subscribes to onBargeInTriggered and onSessionStopped', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/features/voice/conversation/ConversationController.ts'),
      'utf8'
    );
    assert.ok(src.includes('onBargeInTriggered'), 'ConversationController must subscribe to onBargeInTriggered');
    assert.ok(src.includes('onSessionStopped'), 'ConversationController must subscribe to onSessionStopped');
  });
});

// ─── ISSUE-010: Contextual Follow-Up & Ordinal Resolution ────────────────────
describe('ISSUE-010: IntentRouter contextual multi-turn resolution', () => {
  it('IntentRouter source resolves "scroll down", "go back", "stop", and ordinals', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/engine/agent/IntentRouter.ts'),
      'utf8'
    );
    assert.ok(src.includes("'scroll down'"), 'Must handle scroll down follow-up');
    assert.ok(src.includes("'go back'"), 'Must handle go back follow-up');
    assert.ok(src.includes("'try again'"), 'Must handle try again follow-up');
    assert.ok(src.includes('ordinalFollowUp'), 'Must extract ordinal follow-up references');
  });

  it('SystemAppHandler handles scroll, back, and stop actions', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/engine/agent/handlers/SystemAppHandler.ts'),
      'utf8'
    );
    assert.ok(src.includes("case 'scroll':"), 'SystemAppHandler must implement scroll action');
    assert.ok(src.includes("case 'back':"), 'SystemAppHandler must implement back action');
    assert.ok(src.includes("case 'stop':"), 'SystemAppHandler must implement stop action');
  });

  it('YouTubeHandler refuses to fabricate ordinal playback without UI observation', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/engine/agent/handlers/YouTubeHandler.ts'),
      'utf8'
    );
    assert.ok(
      src.includes('Cannot play the ${ordinal} video via intent alone'),
      'YouTubeHandler must refuse to fabricate ordinal playback without UI observation'
    );
  });
});

// ─── ISSUE-014: Confirmation Expiry & Transaction Safety ─────────────────────
describe('ISSUE-014: ActionPolicyEngine and AutomationTransaction expiration', () => {
  it('AutomationTransaction.kt has isExpired() check', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/automation/AutomationTransaction.kt'),
      'utf8'
    );
    assert.ok(src.includes('fun isExpired(): Boolean'), 'AutomationTransaction must provide isExpired()');
  });

  it('ActionPolicyEngine.kt checks transaction existence and expiration', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/policy/ActionPolicyEngine.kt'),
      'utf8'
    );
    assert.ok(src.includes('tx.isExpired()'), 'ActionPolicyEngine must verify transaction expiration');
    assert.ok(src.includes('tx.isTerminal()'), 'ActionPolicyEngine must reject reused/terminal transactions');
  });
});

// ─── ISSUE-015: VoiceAssistantScreen Multi-turn & Button Status Mapping ───────
describe('ISSUE-015: VoiceAssistantScreen multi-turn and state representation', () => {
  it('VoiceAssistantScreen.tsx enables multi-turn by default', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/features/voice/screens/VoiceAssistantScreen.tsx'),
      'utf8'
    );
    assert.ok(
      src.includes('controllerRef.current.setMultiTurn(true)'),
      'VoiceAssistantScreen must explicitly enable multi-turn continuous conversation'
    );
  });

  it('VoiceAssistantScreen maps INTERRUPTED and COOLDOWN to LISTENING', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../src/features/voice/screens/VoiceAssistantScreen.tsx'),
      'utf8'
    );
    assert.ok(
      src.includes("status === 'LISTENING' || status === 'INTERRUPTED' || status === 'COOLDOWN'"),
      'buttonStatus must map INTERRUPTED and COOLDOWN to LISTENING to prevent UI flash'
    );
  });
});

// ─── ISSUE-016: Configurable Silence Endpoint & Event-Driven Readiness ────────
describe('ISSUE-016 & A11y: Configurable silence endpoint and event-driven readiness', () => {
  it('ExpoVoiceServiceModule exposes setSpeechEndpointSilenceMs', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/ExpoVoiceServiceModule.kt'),
      'utf8'
    );
    assert.ok(
      src.includes('AsyncFunction("setSpeechEndpointSilenceMs")'),
      'ExpoVoiceServiceModule must expose setSpeechEndpointSilenceMs'
    );
  });

  it('DirectAccessibilityBridge uses event-driven CountDownLatch on window change', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../modules/expo-agent-tools/android/src/direct/java/expo/modules/agenttools/accessibility/DirectAccessibilityBridge.kt'),
      'utf8'
    );
    assert.ok(
      src.includes('AgentAccessibilityService.addWindowChangeListener'),
      'DirectAccessibilityBridge must attach a window change listener for event-driven wakeups'
    );
    assert.ok(
      src.includes('latch.await'),
      'DirectAccessibilityBridge must use CountDownLatch to avoid fixed sleep polling'
    );
  });
});

// ─── ISSUE-017: Microphone earcons & recognizer reuse ─────────────────────────
describe('ISSUE-017: recognition earcons are muted and the recognizer is reused', () => {
  const readModule = () =>
    require('fs').readFileSync(
      require('path').join(
        __dirname,
        '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/ExpoVoiceServiceModule.kt'
      ),
      'utf8'
    ) as string;

  it('mutes every earcon stream around recognition start/stop and restores them', () => {
    const src = readModule();
    assert.ok(src.includes('suppressRecognitionEarcons'), 'must suppress platform recognition earcons');
    assert.ok(src.includes('AudioManager.STREAM_SYSTEM'), 'system stream earcon must be muted');
    assert.ok(src.includes('AudioManager.STREAM_NOTIFICATION'), 'notification stream earcon must be muted');
    assert.ok(
      src.includes('AudioManager.STREAM_MUSIC'),
      'media stream must be muted: the Google recognition beep routes through it on most devices'
    );
    assert.ok(src.includes('AudioManager.ADJUST_MUTE'), 'must mute while recognition starts/stops');
    assert.ok(src.includes('restoreRecognitionEarconStreams'), 'must restore the user volume state afterwards');
  });

  it('never silences assistant speech with the earcon mute window', () => {
    const src = readModule();
    // Media muting must be skipped while TTS is talking...
    assert.ok(
      src.includes('isTtsSpeaking()'),
      'earcon muting must check whether the assistant is currently speaking'
    );
    // ...and unmuted before every native utterance.
    const speakIdx = src.indexOf('AsyncFunction("speak")');
    assert.ok(speakIdx !== -1, 'native speak must exist');
    const speakBlock = src.slice(speakIdx, speakIdx + 1200);
    assert.ok(
      speakBlock.includes('restoreRecognitionEarconStreams()'),
      'native speak must restore the media stream before starting TTS'
    );
    assert.ok(
      speakBlock.indexOf('restoreRecognitionEarconStreams()') < speakBlock.indexOf('tts?.speak'),
      'the media stream must be restored before tts.speak is called'
    );
  });

  it('startSpeechRecognition reuses the live recognizer instead of recreating it each turn', () => {
    const src = readModule();
    const startIdx = src.indexOf('AsyncFunction("startSpeechRecognition")');
    assert.ok(startIdx !== -1, 'startSpeechRecognition must exist');
    const block = src.slice(startIdx, startIdx + 900);
    assert.ok(
      !block.includes('destroyRecognizerThen'),
      'a normal turn start must not destroy and recreate the recognizer'
    );
    assert.ok(
      src.includes('val recognizer = speechRecognizer ?: run {'),
      'startRecognitionSession must reuse an existing recognizer'
    );
  });
});


