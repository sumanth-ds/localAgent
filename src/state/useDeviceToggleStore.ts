import { create } from 'zustand';

export interface DeviceToggle {
  id: string; // e.g. 'torch', 'wifi', 'bluetooth', etc.
  title: string;
  icon: string;
  isEnabled: boolean;
  isLoading?: boolean;
  subtitle?: string;
  error?: string | null;
}

interface DeviceToggleState {
  activeToggle: DeviceToggle | null;
  setActiveToggle: (toggle: DeviceToggle | null) => void;
  updateToggleState: (isEnabled: boolean) => void;
  syncFromHardware: (id: string, isEnabled: boolean) => void;
  setToggleError: (id: string, error: string | null) => void;
  clearToggle: () => void;
}

export const useDeviceToggleStore = create<DeviceToggleState>((set) => ({
  activeToggle: null,
  setActiveToggle: (toggle) => set({ activeToggle: toggle ? { ...toggle, error: toggle.error ?? null } : null }),
  updateToggleState: (isEnabled) =>
    set((state) =>
      state.activeToggle
        ? { activeToggle: { ...state.activeToggle, isEnabled, isLoading: false, error: null } }
        : state
    ),
  syncFromHardware: (id, isEnabled) =>
    set((state) =>
      state.activeToggle && state.activeToggle.id === id
        ? { activeToggle: { ...state.activeToggle, isEnabled, isLoading: false, error: null } }
        : state
    ),
  setToggleError: (id, error) =>
    set((state) =>
      state.activeToggle && state.activeToggle.id === id
        ? { activeToggle: { ...state.activeToggle, isLoading: false, error } }
        : state
    ),
  clearToggle: () => set({ activeToggle: null }),
}));
