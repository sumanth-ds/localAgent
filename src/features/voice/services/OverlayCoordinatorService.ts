/**
 * @file OverlayCoordinatorService.ts
 * Application-layer coordinator for Android system assistant overlay queries and invocations.
 * Decouples on-device LLM inference, native event listeners, and system overlay lifecycles from presentation navigation.
 */

import { AIOrchestrator } from '../../../engine/orchestrator/AIOrchestrator';
import { useBiometricAuthStore } from '../../../state/useBiometricAuthStore';
import { Logger } from '../../../engine/diagnostics/Logger';

const isNodeTestEnv =
  typeof process !== 'undefined' &&
  Boolean(process.versions?.node) &&
  !process.env.REACT_NATIVE_RUN;

export interface VoiceServiceContract {
  addListener?: (event: string, listener: (data: unknown) => void) => { remove: () => void };
  sendOverlayResponse?: (response: string) => Promise<boolean | void>;
  consumeAssistantInvocation?: () => { invoked: boolean; transcript?: string };
}

function resolveVoiceService(): VoiceServiceContract | null {
  if (isNodeTestEnv) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../../../modules/expo-voice-service/src');
    return (mod.default || mod) as VoiceServiceContract;
  } catch {
    return null;
  }
}

export interface IUtteranceProcessor {
  processUtterance(
    query: string,
    requireSummary?: boolean,
    requireAudio?: boolean,
    onResponseToken?: (token: string) => void,
    options?: { manageVoiceSessionState?: boolean; turnSource?: string }
  ): Promise<string>;
}

export class OverlayCoordinatorService {
  private static instance: OverlayCoordinatorService | null = null;
  private orchestrator: IUtteranceProcessor;
  private voiceServiceOverride: VoiceServiceContract | null = null;
  private overlaySubscription: { remove: () => void } | null = null;
  private isRunning = false;
  private isProcessing = false;

  public constructor(orchestrator?: IUtteranceProcessor, voiceService?: VoiceServiceContract) {
    this.orchestrator = orchestrator || AIOrchestrator.getInstance();
    this.voiceServiceOverride = voiceService || null;
  }

  public static getInstance(): OverlayCoordinatorService {
    if (!OverlayCoordinatorService.instance) {
      OverlayCoordinatorService.instance = new OverlayCoordinatorService();
    }
    return OverlayCoordinatorService.instance;
  }

  public static resetInstanceForTesting(instance?: OverlayCoordinatorService | null): void {
    if (OverlayCoordinatorService.instance?.isRunning) {
      OverlayCoordinatorService.instance.stop();
    }
    OverlayCoordinatorService.instance = instance || null;
  }

  private getVoiceService(): VoiceServiceContract | null {
    if (this.voiceServiceOverride) return this.voiceServiceOverride;
    return resolveVoiceService();
  }

  public getIsRunning(): boolean {
    return this.isRunning;
  }

  public getIsProcessing(): boolean {
    return this.isProcessing;
  }

  /**
   * Starts listening for system overlay queries dispatched from native floating orb / assistant.
   */
  public start(): void {
    if (this.isRunning) return;
    const voiceService = this.getVoiceService();
    if (!voiceService?.addListener) return;

    this.isRunning = true;
    this.overlaySubscription = voiceService.addListener(
      'onOverlayQuery',
      async (data: unknown) => {
        const payload = data && typeof data === 'object' ? (data as { query?: string }) : {};
        const query = payload.query;
        if (!query || typeof query !== 'string' || !query.trim()) return;
        const trimmedQuery = query.trim();

        if (this.isProcessing) {
          Logger.warn('OverlayCoordinatorService', 'Overlay query dropped: inference already in progress');
          await voiceService.sendOverlayResponse?.(
            'Assistant is currently busy processing another request. Please try again in a moment.'
          );
          return;
        }

        try {
          this.isProcessing = true;
          Logger.info('OverlayCoordinatorService', 'Overlay query received for local AI execution');
          if (useBiometricAuthStore.getState().isLocked) {
            await voiceService.sendOverlayResponse?.(
              'The app is locked with biometric security. Please unlock the app first.'
            );
            return;
          }
          const reply = await this.orchestrator.processUtterance(trimmedQuery, true, true, undefined, {
            turnSource: 'overlay',
          });
          await voiceService.sendOverlayResponse?.(reply);
        } catch (err: unknown) {
          Logger.error('OverlayCoordinatorService', 'Overlay model inference failed', err);
          await voiceService.sendOverlayResponse?.('Sorry, could not process that request.');
        } finally {
          this.isProcessing = false;
        }
      }
    );
  }

  /**
   * Consumes pending assistant invocation event from native platform.
   */
  public consumeAssistantInvocation(): { invoked: boolean; transcript?: string } | null {
    const voiceService = this.getVoiceService();
    try {
      return voiceService?.consumeAssistantInvocation?.() ?? null;
    } catch (err) {
      Logger.warn('OverlayCoordinatorService', 'Failed to consume assistant invocation', {
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  /**
   * Registers a callback listener for native assistant invocation events.
   */
  public addAssistantInvocationListener(listener: () => void): { remove: () => void } {
    const voiceService = this.getVoiceService();
    if (!voiceService?.addListener) return { remove: () => {} };
    try {
      const sub = voiceService.addListener('onAssistantInvocation', listener);
      return sub ?? { remove: () => {} };
    } catch {
      return { remove: () => {} };
    }
  }

  /**
   * Cleans up native overlay query listener.
   */
  public stop(): void {
    if (this.overlaySubscription) {
      this.overlaySubscription.remove?.();
      this.overlaySubscription = null;
    }
    this.isRunning = false;
  }
}
