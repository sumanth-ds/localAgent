import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceInstructionService } from '../src/engine/agent/VoiceInstructionService';
import { IdempotencyManager } from '../src/engine/agent/execution/IdempotencyManager';
import { ExecutionRegistry } from '../src/engine/agent/execution/ExecutionRegistry';
import { AgentSessionCoordinator } from '../src/services/AgentSessionCoordinator';
import { GlobalAgentOverlay } from '../src/services/GlobalAgentOverlay';
import { VoiceCapabilityService } from '../src/services/VoiceCapabilityService';
import { WakeWordEngine } from '../src/engine/voice/WakeWordEngine';
import { AudioSessionCoordinator } from '../src/engine/voice/modular/AudioSessionCoordinator';
import { VoiceSessionController } from '../src/engine/voice/VoiceSessionController';

describe('Kyvanta Voice Instruction & Disposable Overlay', () => {
  beforeEach(() => {
    IdempotencyManager.getInstance().clearForTesting();
    ExecutionRegistry.getInstance().clearForTesting();
  });

  it('starts voice capture on floating icon tap when RECORD_AUDIO is granted', async () => {
    let started = false;
    const capService = new VoiceCapabilityService({
      getOverlayDiagnostics: async () => ({
        overlayPermissionGranted: true,
        overlayVisible: true,
        recordAudioGranted: true,
        postNotificationsGranted: true,
        appInForeground: false,
      }),
      startAuthorizedVoiceCapture: async () => ({ success: true, usedTrampoline: true }),
    });
    const fakeVoiceController = {
      startSession: async () => {
        started = true;
        return true;
      },
      endSession: async () => {},
    } as unknown as VoiceSessionController;

    const coord = new AgentSessionCoordinator(capService, fakeVoiceController, AudioSessionCoordinator.getInstance());
    const auth = await coord.handleOverlayTap();
    assert.equal(auth?.success, true);
    assert.equal(auth?.usedTrampoline, true);
    assert.equal(started, false);

    await coord.handleTrampolineAuthorized(auth?.sessionId || 'vs_test');
    assert.equal(started, true);
  });

  it('reports actionable RECORD_AUDIO_MISSING when microphone permission is missing', async () => {
    let blockedCode = '';
    const capService = new VoiceCapabilityService({
      getOverlayDiagnostics: async () => ({
        overlayPermissionGranted: true,
        overlayVisible: true,
        recordAudioGranted: false,
        postNotificationsGranted: true,
        appInForeground: true,
      }),
    });
    const coord = new AgentSessionCoordinator(
      capService,
      VoiceSessionController.getInstance(),
      AudioSessionCoordinator.getInstance()
    );
    coord.subscribe({
      onCaptureBlocked: (code) => {
        blockedCode = code;
      },
    });

    const res = await coord.handleOverlayTap();
    assert.equal(res?.success, false);
    assert.equal(blockedCode, 'RECORD_AUDIO_MISSING');
  });

  it('keeps WakeWordEngine permanently disabled', async () => {
    let woken = false;
    const wake = new WakeWordEngine(() => {
      woken = true;
    });
    const started = await wake.startListening();
    assert.equal(started, false);
    assert.equal(wake.isActive(), false);
    assert.equal(woken, false);
  });

  it('keeps running task alive when GlobalAgentOverlay disconnects and inspects progress on tap', async () => {
    let progressInspected = false;
    const coord = new AgentSessionCoordinator(
      VoiceCapabilityService.getInstance(),
      VoiceSessionController.getInstance(),
      AudioSessionCoordinator.getInstance()
    );
    coord.subscribe({
      onInspectProgress: () => {
        progressInspected = true;
      },
    });
    coord.setTaskStatus(true, false);

    const overlay = new GlobalAgentOverlay(coord, {
      addListener: () => ({ remove: () => {} }),
      updateFloatingIconState: async () => true,
    });
    overlay.connect();
    overlay.disconnect();

    assert.equal(coord.getDerivedOverlayState(), 'PROGRESS');
    await coord.handleOverlayTap();
    assert.equal(progressInspected, true);
  });

  it('ignores duplicate STT transcripts with same utteranceId while accepting two distinct intentional commands', async () => {
    const service = VoiceInstructionService.getInstance();
    let execCount = 0;

    const req1 = {
      requestId: 'req-1',
      sessionId: 'sess-1',
      utteranceId: 'utt-1',
      source: 'floating_icon' as const,
      transcript: 'turn on flashlight',
      locale: 'en-US',
      createdAt: 1000,
      signal: new AbortController().signal,
    };

    const opts = {
      distributionProfile: 'play' as const,
      networkAllowed: false,
      grantedPermissions: new Set<string>(),
      executor: async () => {
        execCount++;
        return { success: true, message: 'Flashlight on.', verified: true };
      },
    };

    const t1 = await service.processInstruction(req1, opts);
    assert.equal(t1.status, 'COMPLETED');

    // Duplicate delivery with same utteranceId
    const tDup = await service.processInstruction({ ...req1, requestId: 'req-1b', createdAt: 1100 }, opts);
    assert.equal(tDup.status, 'CANCELLED');
    assert.equal(execCount, 1);

    // Distinct intentional command (new utteranceId)
    const t2 = await service.processInstruction(
      { ...req1, requestId: 'req-2', utteranceId: 'utt-2', createdAt: 2000 },
      opts
    );
    assert.equal(t2.status, 'COMPLETED');
    assert.equal(execCount, 2);
  });
});
