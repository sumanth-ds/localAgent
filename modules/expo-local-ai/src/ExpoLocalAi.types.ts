export interface ModelStatus {
  isLoaded: boolean;
  modelId: string;
  memoryFootprintMb: number;
}

export interface ExpoLocalAiModuleContract {
  loadModel(modelPath: string, contextSize: number, threads: number): Promise<boolean>;
  unloadModel(): Promise<void>;
  cancelGeneration(): void;
  getModelStatus(): ModelStatus;
}
