import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Linking } from 'react-native';
import { GmailIntentAdapter } from '../src/integrations/gmail/GmailIntentAdapter';
import { WhatsAppIntentAdapter } from '../src/integrations/whatsapp/WhatsAppIntentAdapter';
import { YouTubeNavigationAdapter } from '../src/integrations/youtube/YouTubeNavigationAdapter';
import { ExecutionVerifier } from '../src/engine/agent/execution/ExecutionVerifier';
import { ExecutionRecovery } from '../src/engine/agent/execution/ExecutionRecovery';
import { IdempotencyManager } from '../src/engine/agent/execution/IdempotencyManager';
import { TaskExecutionManager } from '../src/engine/agent/TaskExecutionManager';
import { ExecutionRegistry } from '../src/engine/agent/execution/ExecutionRegistry';
import type { AgentAction } from '../src/engine/agent/contracts/AgentAction';
import type { ExecutionContext } from '../src/engine/agent/contracts/ExecutionContext';

const baseContext: ExecutionContext = {
  schemaVersion: 1,
  requestId: 'req-1',
  sessionId: 'sess-1',
  taskId: 'task-1',
  stepId: 'step-1',
  distributionProfile: 'play',
  networkAllowed: true,
  idempotencyKey: 'utt-1:0:app:op',
  cancellationToken: 'cancel-1',
  signal: new AbortController().signal,
};

describe('Kyvanta Automation Handoffs, Verification & Recovery', () => {
  beforeEach(() => {
    IdempotencyManager.getInstance().clearForTesting();
    ExecutionRegistry.getInstance().clearForTesting();
  });

  it('reports Gmail compose as HANDED_OFF (never sent) and denies direct Gmail API send in V1', async () => {
    const origOpenUrl = Linking.openURL;
    Linking.openURL = async () => true;
    try {
      const composeAction: AgentAction = {
        actionId: 'a1',
        app: 'gmail',
        operation: 'OPEN_COMPOSE',
        target: 'hr@example.com',
        parameters: { to: 'hr@example.com', subject: 'Leave', body: 'Tomorrow' },
        executionMethod: 'USER_MEDIATED_UI',
        networkRequirement: 'LOCAL_ONLY',
        riskTier: 'TIER_1_READ',
        requiresPhysicalConfirmation: false,
        requiresBiometricAuth: false,
        isReversible: true,
      };
      const res = await GmailIntentAdapter.execute(composeAction, baseContext);
      assert.equal(res.success, true);
      assert.equal(res.evidenceLevel, 'HANDED_OFF');
      assert.equal(res.verified, false);

      const sendRes = await GmailIntentAdapter.execute(
        { ...composeAction, operation: 'SEND_EMAIL' },
        baseContext
      );
      assert.equal(sendRes.success, false);
      assert.equal(sendRes.status, 'CAPABILITY_DENIED');
    } finally {
      Linking.openURL = origOpenUrl;
    }
  });

  it('handles WhatsApp contact ambiguity and reports handoff instead of sent', async () => {
    const origOpenUrl = Linking.openURL;
    Linking.openURL = async () => true;
    try {
      const ambiguousAction: AgentAction = {
        actionId: 'a2',
        app: 'whatsapp',
        operation: 'PREPARE_MESSAGE',
        target: 'Srimanth',
        parameters: {
          contact: 'Srimanth',
          message: 'I will come later',
          contactCandidates: [
            { name: 'Srimanth A', phone: '+91111' },
            { name: 'Srimanth B', phone: '+91222' },
          ],
        },
        executionMethod: 'USER_MEDIATED_UI',
        networkRequirement: 'EXTERNAL_SERVICE',
        riskTier: 'TIER_1_READ',
        requiresPhysicalConfirmation: false,
        requiresBiometricAuth: false,
        isReversible: true,
      };
      const ambRes = await WhatsAppIntentAdapter.execute(ambiguousAction, baseContext);
      assert.equal(ambRes.success, false);
      assert.equal(ambRes.errorCode, 'CONTACT_AMBIGUOUS');

      const handoffRes = await WhatsAppIntentAdapter.execute(
        {
          ...ambiguousAction,
          parameters: { contact: '+91111', message: 'I will come later' },
        },
        baseContext
      );
      assert.equal(handoffRes.success, true);
      assert.equal(handoffRes.evidenceLevel, 'HANDED_OFF');
      assert.equal(handoffRes.verified, false);
    } finally {
      Linking.openURL = origOpenUrl;
    }
  });

  it('reports YouTube search navigation as HANDED_OFF rather than verified playback', async () => {
    const origCanOpen = Linking.canOpenURL;
    const origOpenUrl = Linking.openURL;
    Linking.canOpenURL = async () => true;
    Linking.openURL = async () => true;
    try {
      const ytAction: AgentAction = {
        actionId: 'a3',
        app: 'youtube',
        operation: 'SEARCH_VIDEO',
        target: 'lofi beats',
        parameters: { query: 'lofi beats' },
        executionMethod: 'ANDROID_INTENT',
        networkRequirement: 'EXTERNAL_SERVICE',
        riskTier: 'TIER_1_READ',
        requiresPhysicalConfirmation: false,
        requiresBiometricAuth: false,
        isReversible: true,
      };
      const res = await YouTubeNavigationAdapter.execute(ytAction, baseContext);
      assert.equal(res.success, true);
      assert.equal(res.evidenceLevel, 'HANDED_OFF');
      assert.equal(res.verified, false);
    } finally {
      Linking.canOpenURL = origCanOpen;
      Linking.openURL = origOpenUrl;
    }
  });

  it('never reports VERIFIED_COMPLETED for USER_MEDIATED_UI handoff in ExecutionVerifier', () => {
    const verified = ExecutionVerifier.verify({
      action: {
        actionId: 'a4',
        app: 'whatsapp',
        operation: 'HANDOFF_TO_WHATSAPP',
        parameters: {},
        executionMethod: 'USER_MEDIATED_UI',
        networkRequirement: 'EXTERNAL_SERVICE',
        riskTier: 'TIER_3_EXTERNAL',
        requiresPhysicalConfirmation: true,
        requiresBiometricAuth: false,
        isReversible: false,
      },
      rawResult: { success: true, message: 'Opened WhatsApp.', verified: true },
    });
    assert.equal(verified.evidenceLevel, 'HANDED_OFF');
    assert.equal(verified.verified, false);
  });

  it('marks interrupted irreversible steps as OUTCOME_UNKNOWN and refuses blind retry', async () => {
    const manager = TaskExecutionManager.getInstance();
    const idempotency = IdempotencyManager.getInstance();
    const key = 'utt-crash:0:sms:SEND_SMS';

    const task = await manager.executeTask(
      {
        taskId: 'task-crash',
        requestId: 'req-crash',
        sessionId: 'sess-1',
        utteranceId: 'utt-crash',
        source: 'floating_icon',
        transcript: 'send sms',
        status: 'PLANNING',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        steps: [
          {
            stepId: 's1',
            index: 0,
            status: 'PLANNING',
            idempotencyKey: key,
            dependsOn: [],
            action: {
              actionId: 'a5',
              app: 'sms',
              operation: 'SEND_SMS',
              parameters: {},
              executionMethod: 'ANDROID_INTENT',
              networkRequirement: 'DEVICE_NETWORK',
              riskTier: 'TIER_3_EXTERNAL',
              requiresPhysicalConfirmation: false,
              requiresBiometricAuth: false,
              isReversible: false,
            },
          },
        ],
      },
      {
        schemaVersion: 1,
        requestId: 'req-crash',
        sessionId: 'sess-1',
        distributionProfile: 'play',
        networkAllowed: true,
        cancellationToken: 'cancel-crash',
        signal: new AbortController().signal,
      },
      async () => {
        throw new Error('Process killed during external intent');
      }
    );

    assert.equal(task.status, 'OUTCOME_UNKNOWN');
    assert.equal(idempotency.canExecute(key).allowed, false);

    const reconciled = ExecutionRecovery.reconcileInterruptedSteps([
      { ...task.steps[0], status: 'EXECUTING', result: undefined },
    ]);
    assert.equal(reconciled[0].status, 'OUTCOME_UNKNOWN');
  });
});
