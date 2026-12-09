import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';

/** Explicit unavailable-runtime adapter for environments without native llama.cpp. */
export class UnavailableModelRuntime implements IModelRuntime {
  async initialize(): Promise<boolean> {
    return false;
  }

  async generate(_prompt: string, _options: ModelRuntimeOptions): Promise<string> {
    return 'No AI model is installed yet. You can download an on-device model anytime in Settings → AI Models. In the meantime, device commands (apps, calculator, reminders, notes) work completely offline.';
  }

  async cancel(): Promise<void> {
    return Promise.resolve();
  }
  async unload(): Promise<void> {
    return Promise.resolve();
  }
  isReady(): boolean { return false; }
  getRuntimeName(): string { return 'Standby (No model downloaded)'; }
  getLastError(): string | null {
    return 'No AI model downloaded. Download a supported model in Settings → AI Models.';
  }
}

/** @deprecated Use UnavailableModelRuntime */
export { UnavailableModelRuntime as MockSimulationRuntime };
