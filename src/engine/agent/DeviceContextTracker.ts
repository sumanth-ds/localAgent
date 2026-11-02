import type { ActiveDeviceContext, DeviceActionPayload, DeviceActionType } from '../../types/deviceAutomation';

export class DeviceContextTracker {
  private static instance: DeviceContextTracker;
  private context: ActiveDeviceContext = {
    lastUpdated: Date.now(),
  };

  private constructor() {}

  public static getInstance(): DeviceContextTracker {
    if (!DeviceContextTracker.instance) {
      DeviceContextTracker.instance = new DeviceContextTracker();
    }
    return DeviceContextTracker.instance;
  }

  public getContext(): ActiveDeviceContext {
    return { ...this.context };
  }

  public updateContext(partial: Partial<ActiveDeviceContext>) {
    this.context = {
      ...this.context,
      ...partial,
      lastUpdated: Date.now(),
    };
  }

  public setForegroundApp(packageName: string, label: string) {
    this.updateContext({
      foregroundPackage: packageName,
      foregroundAppLabel: label,
      lastTarget: label,
    });
  }

  public setCandidates(candidates: string[]) {
    this.updateContext({
      recentCandidates: candidates,
    });
  }

  public setAwaitingConfirmation(action: DeviceActionPayload | undefined) {
    this.updateContext({
      awaitingConfirmationAction: action,
    });
  }

  /**
   * Resolves anaphoric reference like "it", "that", "the app"
   */
  public resolveTargetReference(reference: string): string | undefined {
    const lower = reference.trim().toLowerCase();
    if (lower === 'it' || lower === 'that' || lower === 'the app' || lower === 'this') {
      return this.context.foregroundAppLabel || this.context.lastTarget;
    }
    return reference;
  }

  /**
   * Resolves ordinal references such as "the first one", "second", "the 3rd option"
   */
  public resolveOrdinalReference(text: string): string | undefined {
    if (!this.context.recentCandidates || this.context.recentCandidates.length === 0) {
      return undefined;
    }

    const lower = text.toLowerCase();
    let index = -1;

    if (/\b(?:fourth|4th)\b/.test(lower)) {
      index = 3;
    } else if (/\b(?:third|3rd)\b/.test(lower)) {
      index = 2;
    } else if (/\b(?:second|2nd)\b/.test(lower)) {
      index = 1;
    } else if (/\b(?:first|1st)\b/.test(lower) || /\b(?:number\s+one|option\s+1)\b/.test(lower)) {
      index = 0;
    }

    if (index >= 0 && index < this.context.recentCandidates.length) {
      return this.context.recentCandidates[index];
    }
    return undefined;
  }

  public clear() {
    this.context = {
      lastUpdated: Date.now(),
    };
  }
}
