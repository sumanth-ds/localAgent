import { Logger } from '../engine/diagnostics/Logger';
import { AudioSessionCoordinator } from '../engine/voice/modular/AudioSessionCoordinator';
import { VoiceSessionController } from '../engine/voice/VoiceSessionController';
import { VoiceCapabilityService, type MicCaptureAuthorizationResult } from './VoiceCapabilityService';

export type OverlayDisplayState =
  | 'IDLE'
  | 'LISTENING'
  | 'PROCESSING'
  | 'CONFIRMATION'
  | 'PROGRESS';

export interface SessionCoordinatorEvents {
  onCaptureBlocked?: (errorCode: string, reason: string) => void;
  onInspectProgress?: () => void;
  onOpenConfirmation?: () => void;
  onOpenControls?: () => void;
}

/**
 * Coordinates explicit user voice-session requests with AudioSessionCoordinator
 * and Android 14+ microphone FGS authorization.
 *
 * Does NOT own task execution or native WindowManager attach/detach.
 */
export class AgentSessionCoordinator {
  private static instance: AgentSessionCoordinator | null = null;
  private activeSessionId: string | null = null;
  private activeTaskInProgress = false;
  private pendingConfirmation = false;
  private listeners = new Set<SessionCoordinatorEvents>();

  constructor(
    private readonly capabilityService = VoiceCapabilityService.getInstance(),
    private readonly voiceController = VoiceSessionController.getInstance(),
    private readonly audioCoordinator = AudioSessionCoordinator.getInstance()
  ) {}

  static getInstance(): AgentSessionCoordinator {
    if (!this.instance) {
      this.instance = new AgentSessionCoordinator();
    }
    return this.instance;
  }

  subscribe(listener: SessionCoordinatorEvents): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setTaskStatus(inProgress: boolean, awaitingConfirmation: boolean): void {
    this.activeTaskInProgress = inProgress;
    this.pendingConfirmation = awaitingConfirmation;
  }

  getDerivedOverlayState(): OverlayDisplayState {
    const audioState = this.audioCoordinator.getState();
    if (audioState === 'LISTENING' || audioState === 'STARTING_LISTENING') {
      return 'LISTENING';
    }
    if (this.pendingConfirmation) {
      return 'CONFIRMATION';
    }
    if (this.activeTaskInProgress) {
      return 'PROGRESS';
    }
    if (audioState === 'PROCESSING' || audioState === 'ASSISTANT_SPEAKING') {
      return 'PROCESSING';
    }
    return 'IDLE';
  }

  async handleOverlayTap(): Promise<MicCaptureAuthorizationResult | null> {
    const audioState = this.audioCoordinator.getState();

    // 1-tap stop while active (listening, processing, or speaking)
    if (
      audioState === 'LISTENING' ||
      audioState === 'STARTING_LISTENING' ||
      audioState === 'PROCESSING' ||
      audioState === 'ASSISTANT_SPEAKING'
    ) {
      this.activeSessionId = null;
      await this.voiceController.endSession();
      return null;
    }

    // Tap on pending confirmation -> open confirmation details
    if (this.pendingConfirmation) {
      this.listeners.forEach((l) => l.onOpenConfirmation?.());
      return null;
    }

    // Tap while task executing -> inspect progress, NEVER cancel running task
    if (this.activeTaskInProgress) {
      this.listeners.forEach((l) => l.onInspectProgress?.());
      return null;
    }

    // Idle -> authorize and start voice capture
    const sessionId = `vs_${Date.now()}`;
    const diag = await this.capabilityService.getDiagnostics();
    if (!diag.recordAudioGranted) {
      const reason = 'Microphone permission is required to start voice capture.';
      this.listeners.forEach((l) => l.onCaptureBlocked?.('RECORD_AUDIO_MISSING', reason));
      return { success: false, errorCode: 'RECORD_AUDIO_MISSING', reason };
    }

    const authResult = await this.capabilityService.authorizeCaptureStart(sessionId);
    if (!authResult.success) {
      Logger.warn('AgentSessionCoordinator', 'Authorized capture start rejected', {
        errorCode: authResult.errorCode,
      });
      this.listeners.forEach((l) =>
        l.onCaptureBlocked?.(
          authResult.errorCode || 'CAPTURE_START_FAILED',
          authResult.reason || 'Unable to start voice capture.'
        )
      );
      return authResult;
    }

    this.activeSessionId = sessionId;
    // Start continuous hands-free capture until 1-tap stop
    if (!authResult.usedTrampoline) {
      await this.voiceController.startSession(true);
    }
    return { ...authResult, sessionId };
  }

  async handleTrampolineAuthorized(sessionId: string): Promise<void> {
    if (this.activeSessionId && this.activeSessionId !== sessionId) {
      return;
    }
    await this.voiceController.startSession(true);
  }

  handleCaptureBlocked(code: string, reason: string): void {
    this.activeSessionId = null;
    this.listeners.forEach((l) => l.onCaptureBlocked?.(code, reason));
  }

  handleLongPress(): void {
    this.listeners.forEach((l) => l.onOpenControls?.());
  }
}
