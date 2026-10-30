import { create } from 'zustand';
import { AvailableModels, type ModelInfo } from '../constants/ModelCatalog';

interface ModelStore {
  models: ModelInfo[];
  activeModelId: string;
  isModelLoaded: boolean;
  setActiveModel: (id: string) => void;
  setModelLoaded: (loaded: boolean) => void;
}

export const useModelStore = create<ModelStore>((set) => ({
  models: AvailableModels,
  activeModelId: 'qwen2.5-0.5b-instruct-q4_k_m',
  isModelLoaded: false,

  setActiveModel: (activeModelId) => set({ activeModelId }),
  setModelLoaded: (isModelLoaded) => set({ isModelLoaded }),
}));
