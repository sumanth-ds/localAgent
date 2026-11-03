import type { WakeHealthState, WakeTelemetry } from '../../types/voice';

/**
 * WakeWordEngine is permanently disabled.
 * Wake word detection has been removed to prevent unwanted microphone access when idle.
 * All voice interactions must be explicitly user-triggered (push-to-talk / in-app tap).
 */
export class WakeWordEngine {
  private active = false;
  private lastHealth: WakeHealthState = 'UNHEALTHY';

  constructor(
    private onWake: (telemetry?: WakeTelemetry) => void = () => {},
    private onEnded: () => void = () => {},
    private onError: (message: string) => void = () => {},
    private onReady: () => void = () => {},
    private onHealthChanged: (health: WakeHealthState) => void = () => {},
  ) {}

  async startListening(): Promise<boolean> {
    // Wake word detection permanently disabled
    this.active = false;
    return false;
  }

  async ensureListening(): Promise<boolean> {
    this.active = false;
    return false;
  }

  async getHealth(): Promise<WakeHealthState> {
    return this.lastHealth;
  }

  async getModelMetadata(): Promise<null> {
    return null;
  }

  isActive() {
    return false;
  }

  async stopListening() {
    this.active = false;
  }

  async pauseListening() {
    this.active = false;
  }
}
