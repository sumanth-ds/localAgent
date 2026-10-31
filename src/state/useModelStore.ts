import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { AvailableModels, type ModelInfo } from '../constants/ModelCatalog';

interface ModelStore {
  models: ModelInfo[];
  activeModelId: string;
  isModelLoaded: boolean;
  setActiveModel: (id: string) => void;
  hydrateActiveModel: () => Promise<string>;
  setModelLoaded: (loaded: boolean) => void;
}

export const useModelStore = create<ModelStore>((set, get) => ({
  models: AvailableModels,
  activeModelId: 'qwen2.5-0.5b-instruct-q4_k_m',
  isModelLoaded: false,

  setActiveModel: (activeModelId) => {
    set({ activeModelId });
    void SecureStore.setItemAsync('local-agent-active-model-v1', activeModelId).catch((error) => console.warn('[ModelStore] Could not save model selection:', error));
  },
  hydrateActiveModel: async (): Promise<string> => {
    try {
      const saved = await SecureStore.getItemAsync('local-agent-active-model-v1');
      if (saved && AvailableModels.some((model) => model.id === saved)) set({ activeModelId: saved });
    } catch (error) {
      console.warn('[ModelStore] Could not restore model selection:', error);
    }
    return get().activeModelId;
  },
  setModelLoaded: (isModelLoaded) => set({ isModelLoaded }),
}));
