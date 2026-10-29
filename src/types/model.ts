export interface ModelRuntimeOptions {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  onToken?: (token: string) => void;
  onComplete?: (fullText: string) => void;
  onError?: (err: Error) => void;
}
