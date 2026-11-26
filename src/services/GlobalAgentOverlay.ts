import { Logger } from '../engine/diagnostics/Logger';
import { AgentSessionCoordinator, type OverlayDisplayState } from './AgentSessionCoordinator';

interface NativeOverlayBridge {
  showFloatingIcon?: () => Promise<boolean>;
  hideFloatingIcon?: () => Promise<boolean>;
  updateFloatingIconState?: (state: string) => Promise<boolean>;
  addListener?: (event: string, listener: (payload: Record<string, unknown>) => void) => { remove: () => void };
}

function resolveOverlayBridge(): NativeOverlayBridge | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../modules/expo-voice-service/src');
    return (mod.default || mod) as NativeOverlayBridge;
  } catch {
    return null;
  }
}

/**
 * Disposable presentation projection for Kyvanta's global floating icon.
 *
 * The native WindowManager owner (AssistantOverlayManager.kt) owns attaching,
 * detaching, and tracking the actual window. If this TypeScript observer disconnects
 * or is recreated, any running task in TaskExecutionManager continues unaffected.
 */
export class GlobalAgentOverlay {
  private static instance: GlobalAgentOverlay | null = null;
  private subs: Array<{ remove: () => void }> = [];
  private isConnected = false;
  private bridgeOverride: NativeOverlayBridge | null = null;

  constructor(
    private readonly sessionCoordinator = AgentSessionCoordinator.getInstance(),
    bridge?: NativeOverlayBridge
  ) {
    this.bridgeOverride = bridge ?? null;
  }

  static getInstance(): GlobalAgentOverlay {
    if (!this.instance) {
      this.instance = new GlobalAgentOverlay();
    }
    return this.instance;
  }

  private getBridge(): NativeOverlayBridge | null {
    return this.bridgeOverride ?? resolveOverlayBridge();
  }

  connect(): void {
    if (this.isConnected) return;
    const bridge = this.getBridge();
    if (!bridge?.addListener) return;

    this.isConnected = true;
    this.subs.push(
      bridge.addListener('onOverlayAction', (payload) => {
        const action = String(payload?.action || '');
        if (action === 'tap') {
          void this.sessionCoordinator.handleOverlayTap();
        } else if (action === 'long_press') {
          this.sessionCoordinator.handleLongPress();
        }
      })
    );
    this.subs.push(
      bridge.addListener('onVoiceCaptureAuthorized', (payload) => {
        const sessionId = String(payload?.sessionId || '');
        void this.sessionCoordinator.handleTrampolineAuthorized(sessionId);
      })
    );
    this.subs.push(
      bridge.addListener('onVoiceCaptureBlocked', (payload) => {
        this.sessionCoordinator.handleCaptureBlocked(
          String(payload?.code || 'CAPTURE_BLOCKED'),
          String(payload?.reason || 'Voice capture could not start.')
        );
      })
    );

    // Reconstruct display state on connect/reconnect
    void this.syncState(this.sessionCoordinator.getDerivedOverlayState());
  }

  disconnect(): void {
    for (const sub of this.subs) {
      try {
        sub.remove();
      } catch (e) {
        Logger.debug('GlobalAgentOverlay', 'Listener cleanup error', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    this.subs = [];
    this.isConnected = false;
  }

  async show(): Promise<boolean> {
    const bridge = this.getBridge();
    if (!bridge?.showFloatingIcon) return false;
    this.connect();
    return bridge.showFloatingIcon();
  }

  async hide(): Promise<boolean> {
    const bridge = this.getBridge();
    if (!bridge?.hideFloatingIcon) return false;
    return bridge.hideFloatingIcon();
  }

  async syncState(state: OverlayDisplayState): Promise<void> {
    const bridge = this.getBridge();
    if (!bridge?.updateFloatingIconState) return;
    try {
      await bridge.updateFloatingIconState(state);
    } catch (e) {
      Logger.debug('GlobalAgentOverlay', 'Failed to sync overlay state', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
}
