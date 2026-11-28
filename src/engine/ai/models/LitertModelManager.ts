import type { LitertModelInfo } from './LitertModelCatalog';

export type ModelLifecycleState =
  | 'UNLOADED'
  | 'LOADING'
  | 'READY'
  | 'RUNNING'
  | 'IDLE'
  | 'UNLOADING';

export interface ModelStoragePaths {
  modelDir: string;
  modelFilePath: string;
  metadataFilePath: string;
  tempDownloadPath: string;
}

export class LitertModelManager {
  private state: ModelLifecycleState = 'UNLOADED';
  private activeModelId: string | null = null;
  private activeRequestCount = 0;

  constructor(
    private readonly filesRootDir: string,
    private readonly cacheRootDir: string
  ) {}

  getState(): ModelLifecycleState {
    return this.state;
  }

  getActiveModelId(): string | null {
    return this.activeModelId;
  }

  getStoragePaths(model: Pick<LitertModelInfo, 'id' | 'fileName'>): ModelStoragePaths {
    const cleanFiles = this.filesRootDir.replace(/\/+$/, '');
    const cleanCache = this.cacheRootDir.replace(/\/+$/, '');
    const modelDir = `${cleanFiles}/models/${model.id}`;
    return {
      modelDir,
      modelFilePath: `${modelDir}/${model.fileName}`,
      metadataFilePath: `${modelDir}/metadata.json`,
      tempDownloadPath: `${cleanCache}/downloads/${model.id}.partial`,
    };
  }

  /**
   * Enforces single-model ownership. Returns true if the requested model is already loaded
   * and can be reused without re-loading.
   */
  isModelLoaded(modelId: string): boolean {
    return (
      this.activeModelId === modelId &&
      (this.state === 'READY' || this.state === 'RUNNING' || this.state === 'IDLE')
    );
  }

  beginLoad(modelId: string): boolean {
    if (this.state === 'RUNNING' || this.state === 'LOADING' || this.state === 'UNLOADING') {
      return false;
    }
    this.state = 'LOADING';
    this.activeModelId = modelId;
    return true;
  }

  markReady(modelId: string): void {
    if (this.activeModelId === modelId) {
      this.state = 'READY';
    }
  }

  markLoadFailed(): void {
    this.state = 'UNLOADED';
    this.activeModelId = null;
    this.activeRequestCount = 0;
  }

  beginInference(): boolean {
    if (this.state !== 'READY' && this.state !== 'IDLE') {
      return false;
    }
    this.activeRequestCount += 1;
    this.state = 'RUNNING';
    return true;
  }

  endInference(): void {
    if (this.activeRequestCount > 0) {
      this.activeRequestCount -= 1;
    }
    if (this.activeRequestCount === 0 && this.state === 'RUNNING') {
      this.state = 'IDLE';
    }
  }

  canUnload(): boolean {
    return this.activeRequestCount === 0 && this.state !== 'RUNNING';
  }

  beginUnload(): boolean {
    if (!this.canUnload()) {
      return false;
    }
    if (this.state === 'UNLOADED') {
      return true;
    }
    this.state = 'UNLOADING';
    return true;
  }

  completeUnload(): void {
    this.state = 'UNLOADED';
    this.activeModelId = null;
    this.activeRequestCount = 0;
  }
}
