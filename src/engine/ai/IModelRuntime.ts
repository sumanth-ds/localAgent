import type { ModelRuntimeOptions } from '../../types/model';

export interface IModelRuntime {
  initialize(): Promise<boolean>;
  generate(prompt: string, options: ModelRuntimeOptions): Promise<string>;
  cancel(): void;
  isReady(): boolean;
  getRuntimeName(): string;
}
