export type ReasoningMode = 'AUTO' | 'ON' | 'OFF';

export interface ModelRuntimeOptions {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onToken?: (token: string) => void;
  onComplete?: (fullText: string) => void;
  onError?: (err: Error) => void;
}
