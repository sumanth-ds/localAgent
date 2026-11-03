import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DeterministicPolicyEngine } from '../src/engine/security/DeterministicPolicyEngine';
import { VoiceSessionBridge } from '../src/engine/voice/VoiceSessionBridge';
import { ConversationState, AudioEngineState, SessionLifecycleState } from '../src/types/voiceSession';

describe('Production Voice Agent Architecture (DOC-VOICE-007 v3.0.0)', () => {

  describe('Subsystem 4 & 5: Deterministic Policy Engine', () => {
    it('classifies read-only navigation actions as LOW risk and ALLOW', () => {
      const openAppRes = DeterministicPolicyEngine.evaluate('OPEN_APP', 'Camera');
      assert.equal(openAppRes.riskTier, 'LOW');
      assert.equal(openAppRes.decision, 'ALLOW');

      const backRes = DeterministicPolicyEngine.evaluate('BACK');
      assert.equal(backRes.riskTier, 'LOW');
      assert.equal(backRes.decision, 'ALLOW');

      const inspectRes = DeterministicPolicyEngine.evaluate('INSPECT_SCREEN');
      assert.equal(inspectRes.riskTier, 'LOW');
      assert.equal(inspectRes.decision, 'ALLOW');
    });

    it('classifies external-state modifying actions as HIGH risk requiring voice confirmation', () => {
      const sendSmsRes = DeterministicPolicyEngine.evaluate('SEND_SMS', '+1234567890');
      assert.equal(sendSmsRes.riskTier, 'HIGH');
      assert.equal(sendSmsRes.decision, 'REQUIRE_VOICE_CONFIRMATION');

      const makeCallRes = DeterministicPolicyEngine.evaluate('CALL_PHONE', 'Mom');
      assert.equal(makeCallRes.riskTier, 'HIGH');
      assert.equal(makeCallRes.decision, 'REQUIRE_VOICE_CONFIRMATION');

      const alarmRes = DeterministicPolicyEngine.evaluate('SET_ALARM');
      assert.equal(alarmRes.riskTier, 'HIGH');
      assert.equal(alarmRes.decision, 'REQUIRE_VOICE_CONFIRMATION');
    });

    it('classifies destructive actions as requiring biometric authorization', () => {
      const deleteRes = DeterministicPolicyEngine.evaluate('DELETE_FILE', 'document.pdf');
      assert.equal(deleteRes.riskTier, 'DESTRUCTIVE');
      assert.equal(deleteRes.decision, 'REQUIRE_BIOMETRIC_AUTH');

      const uninstallRes = DeterministicPolicyEngine.evaluate('UNINSTALL_APP', 'com.example.app');
      assert.equal(uninstallRes.riskTier, 'DESTRUCTIVE');
      assert.equal(uninstallRes.decision, 'REQUIRE_BIOMETRIC_AUTH');
    });

    it('escalates medium risk actions to HIGH if targeted at sensitive/auth targets', () => {
      const normalClick = DeterministicPolicyEngine.evaluate('UI_CLICK', 'Next Page');
      assert.equal(normalClick.riskTier, 'MEDIUM');
      assert.equal(normalClick.decision, 'ALLOW');

      const sensitiveClick = DeterministicPolicyEngine.evaluate('UI_CLICK', 'Authorize Bank Transfer');
      assert.equal(sensitiveClick.riskTier, 'HIGH');
      assert.equal(sensitiveClick.decision, 'REQUIRE_VOICE_CONFIRMATION');
    });

    it('denies unrecognized arbitrary actions', () => {
      const unknownAction = DeterministicPolicyEngine.evaluate('EXECUTE_ARBITRARY_SHELL');
      assert.equal(unknownAction.decision, 'DENY');
    });

    it('validates confirmations strictly bound to a pending transaction ID', () => {
      // Rejects confirmation when no transaction is pending
      assert.equal(DeterministicPolicyEngine.validateConfirmation('yes', null), false);
      assert.equal(DeterministicPolicyEngine.validateConfirmation('yes', undefined), false);

      // Accepts affirmative confirmation when bound to a transaction ID
      const txId = 'tx-12345';
      assert.equal(DeterministicPolicyEngine.validateConfirmation('yes', txId), true);
      assert.equal(DeterministicPolicyEngine.validateConfirmation('Yeah', txId), true);
      assert.equal(DeterministicPolicyEngine.validateConfirmation('proceed', txId), true);
      assert.equal(DeterministicPolicyEngine.validateConfirmation('confirm', txId), true);

      // Rejects non-affirmative utterances
      assert.equal(DeterministicPolicyEngine.validateConfirmation('no', txId), false);
      assert.equal(DeterministicPolicyEngine.validateConfirmation('what time is it', txId), false);
    });
  });

  describe('Subsystem 2: Voice Trigger & Session Bridge', () => {
    it('provides fallback trigger capabilities when running outside native Android harness', async () => {
      const bridge = VoiceSessionBridge.getInstance();
      const capabilities = await bridge.getTriggerCapabilities();

      assert.ok(Array.isArray(capabilities));
      assert.ok(capabilities.length >= 1);
      assert.equal(capabilities[0].id, 'in_app_ptt');
      assert.equal(capabilities[0].available, true);
    });

    it('initializes and manages mock session lifecycles gracefully', async () => {
      const bridge = VoiceSessionBridge.getInstance();
      const sessionId = await bridge.startNativeSession(true, 'IN_APP_PTT');

      assert.ok(sessionId !== null);
      assert.ok(typeof sessionId === 'string');

      const stopped = await bridge.stopNativeSession('Test complete');
      assert.equal(stopped, true);
    });
  });

  describe('Microphone Access Policy & Wake Word Removal', () => {
    it('permanently disables wake word detection to prevent unauthorized idle microphone access', async () => {
      const { WakeWordEngine } = await import('../src/engine/voice/WakeWordEngine');
      const engine = new WakeWordEngine();
      const started = await engine.startListening();
      assert.equal(started, false, 'WakeWordEngine should return false and not open the microphone');
      assert.equal(engine.isActive(), false, 'WakeWordEngine should report inactive');
    });

    it('ensures DefaultConfig does not enable wake word detection by default', async () => {
      const { DefaultConfig } = await import('../src/constants/DefaultConfig');
      assert.equal(DefaultConfig.wakeWordEnabled, false);
    });

    it('allows questions and user commands to punch through TTS playback without being dropped as echo', () => {
      const isLikelyTtsEcho = (transcript: string, isSpeaking: boolean, assistantText = '', currentTts = '') => {
        const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const candidate = normalize(transcript);
        if (!candidate) return true;
        if (!isSpeaking) return false;

        const interruptionWords = [
          'stop', 'cancel', 'pause', 'quiet', 'shut up', 'silence', 'wait',
          'enough', 'halt', 'nevermind', 'never mind', 'hey agent', 'next',
          'no', 'exit', 'close'
        ];
        if (interruptionWords.some((w) => candidate === w || candidate.startsWith(w + ' '))) {
          return false;
        }

        const queryStarters = [
          'what', 'why', 'how', 'who', 'when', 'where', 'which', 'can', 'could',
          'would', 'will', 'is', 'are', 'do', 'does', 'did', 'tell', 'show',
          'open', 'check', 'please', 'help', 'search', 'play', 'call'
        ];
        if (queryStarters.some((w) => candidate === w || candidate.startsWith(w + ' '))) {
          return false;
        }

        const current = normalize(currentTts);
        const response = normalize(assistantText);
        return Boolean(
          (current && (current.includes(candidate) || candidate.includes(current.slice(0, Math.min(current.length, candidate.length))))) ||
          (response && response.includes(candidate))
        );
      };

      const playingTts = 'Your meeting is scheduled tomorrow morning at 10 am.';

      // Questions asked during TTS must punch through
      assert.equal(isLikelyTtsEcho('what time tomorrow?', true, playingTts, playingTts), false);
      assert.equal(isLikelyTtsEcho('can you reschedule that?', true, playingTts, playingTts), false);
      assert.equal(isLikelyTtsEcho('who else is attending?', true, playingTts, playingTts), false);
      assert.equal(isLikelyTtsEcho('wait stop', true, playingTts, playingTts), false);

      // When speaker is not playing, nothing is echo
      assert.equal(isLikelyTtsEcho('Your meeting is scheduled', false, playingTts, playingTts), false);

      // Exact echo of speaker output without query intent is echo
      assert.equal(isLikelyTtsEcho('scheduled tomorrow morning at 10 am', true, playingTts, playingTts), true);
    });
  });

  describe('Full-Duplex Voice Barge-in', () => {
    it('cancels active TTS playback and turn state on barge-in without aborting user utterance processing', async () => {
      const { TurnCoordinator } = await import('../src/engine/voice/TurnCoordinator');
      const coordinator = TurnCoordinator.getInstance();

      // Assistant turn is active speaking
      const assistantTurn = coordinator.startNewTurn('session-barge-in-1');
      assert.equal(coordinator.isTurnActive(assistantTurn.turnId), true);
      assert.equal(coordinator.validateAsyncResult(assistantTurn.turnId), true);

      // User speaks a new question during assistant speech (barge-in):
      // The assistant turn is invalidated/cancelled, and a new user turn begins seamlessly
      const userBargeInTurn = coordinator.startNewTurn('session-barge-in-1');
      assert.equal(coordinator.isTurnActive(assistantTurn.turnId), false, 'Previous assistant turn must be cancelled');
      assert.equal(coordinator.validateAsyncResult(assistantTurn.turnId), false, 'Stale assistant results must be rejected');
      assert.equal(coordinator.isTurnActive(userBargeInTurn.turnId), true, 'New user utterance turn must be active');
    });
  });
});
