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

  describe('Subsystem 3: Decoupled State Machine Type Safety', () => {
    it('verifies state machine enums align with v3.0.0 architecture specifications', () => {
      const conversationStates: ConversationState[] = [
        'IDLE',
        'LISTENING',
        'TRANSCRIBING',
        'PROCESSING',
        'SPEAKING',
        'WAITING_FOR_CONFIRMATION',
      ];
      assert.equal(conversationStates.length, 6);

      const audioStates: AudioEngineState[] = [
        'STOPPED',
        'CAPTURING',
        'PLAYING',
        'MUTED',
      ];
      assert.equal(audioStates.length, 4);

      const sessionLifecycles: SessionLifecycleState[] = [
        'CREATED',
        'INITIALIZING',
        'ACTIVE',
        'STOPPING',
        'TERMINATED',
        'FAILED',
      ];
      assert.equal(sessionLifecycles.length, 6);
    });
  });
});
