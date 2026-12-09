import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  ConfirmationManager,
  computeCanonicalActionHash,
} from '../src/engine/agent/security/ConfirmationManager';
import { ActionAuthorizationService } from '../src/engine/agent/security/ActionAuthorizationService';
import { CapabilityPolicy } from '../src/engine/agent/capabilities/CapabilityPolicy';
import { CapabilityResolver } from '../src/engine/agent/capabilities/CapabilityResolver';
import { AgentPlanner } from '../src/engine/agent/AgentPlanner';

describe('Kyvanta Security, Confirmation & Distribution Policy', () => {
  beforeEach(() => {
    ConfirmationManager.getInstance().clearForTesting();
  });

  it('allows only one winner on concurrent confirmation taps and rejects replay', async () => {
    const manager = ConfirmationManager.getInstance();
    const challenge = await manager.issueChallenge({
      requestId: 'req-1',
      taskId: 'task-1',
      app: 'whatsapp',
      packageName: 'com.whatsapp',
      operation: 'SEND_WHATSAPP',
      target: 'Srimanth',
      parameters: { message: 'Hello' },
    });

    const [first, second] = await Promise.all([
      manager.consume(challenge.confirmationId, challenge.actionHash),
      manager.consume(challenge.confirmationId, challenge.actionHash),
    ]);

    assert.equal(first.valid, true);
    assert.equal(second.valid, false);
    assert.equal(second.state, 'CONSUMED');
  });

  it('invalidates confirmation challenge when action parameters are modified', async () => {
    const manager = ConfirmationManager.getInstance();
    const challenge = await manager.issueChallenge({
      requestId: 'req-2',
      taskId: 'task-2',
      app: 'whatsapp',
      packageName: 'com.whatsapp',
      operation: 'SEND_WHATSAPP',
      target: 'Srimanth',
      parameters: { message: 'Hello' },
    });

    const alteredHash = await computeCanonicalActionHash({
      app: 'whatsapp',
      packageName: 'com.whatsapp',
      operation: 'SEND_WHATSAPP',
      target: 'Srimanth',
      parameters: { message: 'Send money now' },
    });

    const res = await manager.consume(challenge.confirmationId, alteredHash);
    assert.equal(res.valid, false);
    assert.equal(res.state, 'REVOKED');
  });

  it('revokes issued challenges on task cancellation and rejects unknown/restarted IDs', async () => {
    const manager = ConfirmationManager.getInstance();
    const challenge = await manager.issueChallenge({
      requestId: 'req-3',
      taskId: 'task-3',
      app: 'sms',
      operation: 'SEND_SMS',
      target: '+911234567890',
      parameters: { message: 'Hi' },
    });

    assert.equal(manager.revokeForTask('task-3'), 1);
    const afterRevoke = await manager.consume(challenge.confirmationId, challenge.actionHash);
    assert.equal(afterRevoke.valid, false);
    assert.equal(afterRevoke.state, 'REVOKED');

    const unknown = await manager.consume('conf_missing_after_restart');
    assert.equal(unknown.valid, false);
    assert.equal(unknown.state, null);
  });

  it('denies Accessibility automation and SEND_SMS direct API on Play flavor', () => {
    const a11yPlay = CapabilityPolicy.evaluate({
      operation: 'UI_CLICK',
      method: 'ACCESSIBILITY',
      distributionProfile: 'play',
      networkRequirement: 'LOCAL_ONLY',
      networkAllowed: false,
    });
    assert.equal(a11yPlay.allowed, false);

    const smsDirect = CapabilityPolicy.evaluate({
      operation: 'SEND_SMS',
      method: 'NATIVE_DEVICE_API',
      distributionProfile: 'play',
      networkRequirement: 'DEVICE_NETWORK',
      networkAllowed: true,
    });
    assert.equal(smsDirect.allowed, false);

    const forceStop = CapabilityPolicy.evaluate({
      operation: 'FORCE_STOP_APP',
      method: 'NATIVE_DEVICE_API',
      distributionProfile: 'direct',
      networkRequirement: 'LOCAL_ONLY',
      networkAllowed: false,
    });
    assert.equal(forceStop.allowed, false);
  });

  it('requires physical confirmation for Tier 3/4 and sensitive targets', () => {
    const evalTier3 = ActionAuthorizationService.evaluate({
      actionId: 'a1',
      proposed: {
        app: 'sms',
        operation: 'SEND_SMS',
        target: '+911234567890',
        parameters: { message: 'Hi' },
        confidence: 0.9,
      },
      selectedMethod: 'ANDROID_INTENT',
      networkRequirement: 'DEVICE_NETWORK',
      distributionProfile: 'play',
      networkAllowed: true,
    });

    assert.equal(evalTier3.allowed, true);
    assert.equal(evalTier3.action?.requiresPhysicalConfirmation, true);
    assert.equal(evalTier3.action?.riskTier, 'TIER_3_EXTERNAL');
  });

  it('returns multi-factor CapabilityAvailability without collapsing to a single boolean', () => {
    const decision = CapabilityResolver.resolve({
      spec: {
        app: 'whatsapp',
        operation: 'UI_CLICK',
        preferredMethods: ['ACCESSIBILITY'],
        supportedProfiles: ['direct'],
        networkRequirement: 'LOCAL_ONLY',
        requiredPermissions: ['android.permission.SYSTEM_ALERT_WINDOW'],
        requiresSpecialAccess: true,
      },
      distributionProfile: 'play',
      networkAllowed: true,
      grantedPermissions: new Set(),
      specialAccessGranted: false,
    });

    assert.equal(decision.allowed, false);
    assert.equal(decision.availability.distributionAllowed, false);
    assert.equal(decision.availability.permissionGranted, false);
    assert.equal(decision.availability.specialAccessGranted, false);
    assert.equal(decision.availability.currentlyExecutable, false);
  });

  it('fails closed with LOCAL_MODEL_UNAVAILABLE when Internet is available but local model is disabled', async () => {
    const result = await AgentPlanner.getInstance().proposeActions(
      ['summarize my complex quarterly workflow'],
      { localModelAvailable: false }
    );

    assert.equal(result.success, false);
    assert.equal(result.errorCode, 'LOCAL_MODEL_UNAVAILABLE');
  });
});
