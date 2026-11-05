import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';

/** Explicit unavailable-runtime adapter for environments without native llama.cpp. */
export class UnavailableModelRuntime implements IModelRuntime {
  async initialize(): Promise<boolean> {
    return false;
  }

  async generate(_prompt: string, _options: ModelRuntimeOptions): Promise<string> {
    throw new Error('Local AI is unavailable in this build. Install the app development build and download a supported model in Settings → AI model.');
  }

  async cancel(): Promise<void> {}
  async unload(): Promise<void> {}
  isReady(): boolean { return false; }
  getRuntimeName(): string { return 'Local model unavailable'; }
  getLastError(): string | null {
    return 'Local AI is unavailable in this build. Install the app development build and download a supported model in Settings → AI model.';
  }
}

/** @deprecated Use UnavailableModelRuntime */
export { UnavailableModelRuntime as MockSimulationRuntime };
