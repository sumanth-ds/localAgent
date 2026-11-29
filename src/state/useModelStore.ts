import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { AvailableModels, type ModelInfo } from '../constants/ModelCatalog';

interface ModelStore {
  models: ModelInfo[];
  activeModelId: string;
  activeModelHydrated: boolean;
  isModelLoaded: boolean;
  setActiveModel: (id: string) => void;
  hydrateActiveModel: () => Promise<string>;
  setModelLoaded: (loaded: boolean) => void;
}

let activeModelHydration: Promise<string> | null = null;

export const useModelStore = create<ModelStore>((set, get) => ({
  models: AvailableModels,
  activeModelId: AvailableModels.find((m) => m.isDefault)?.id ?? AvailableModels[0]?.id ?? 'qwen3-0.6b-litertlm',
  activeModelHydrated: false,
  isModelLoaded: false,

  setActiveModel: (activeModelId) => {
    set({ activeModelId, activeModelHydrated: true });
    void SecureStore.setItemAsync('local-agent-active-model-v1', activeModelId).catch((error) => console.warn('[ModelStore] Could not save model selection:', error));
  },
  hydrateActiveModel: async (): Promise<string> => {
    if (get().activeModelHydrated) return get().activeModelId;
    if (activeModelHydration) return activeModelHydration;

    activeModelHydration = (async () => {
      try {
        const saved = await SecureStore.getItemAsync('local-agent-active-model-v1');
        if (!get().activeModelHydrated && saved && AvailableModels.some((model) => model.id === saved)) {
          set({ activeModelId: saved });
        }
      } catch (error) {
        console.warn('[ModelStore] Could not restore model selection:', error);
      } finally {
        set({ activeModelHydrated: true });
      }
      return get().activeModelId;
    })().finally(() => {
      activeModelHydration = null;
    });

    return activeModelHydration;
  },
  setModelLoaded: (isModelLoaded) => set({ isModelLoaded }),
}));
