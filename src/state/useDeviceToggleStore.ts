import { create } from 'zustand';

export interface DeviceToggle {
  id: string; // e.g. 'torch', 'wifi', 'bluetooth', etc.
  title: string;
  icon: string;
  isEnabled: boolean;
  isLoading?: boolean;
  subtitle?: string;
}

interface DeviceToggleState {
  activeToggle: DeviceToggle | null;
  setActiveToggle: (toggle: DeviceToggle | null) => void;
  updateToggleState: (isEnabled: boolean) => void;
  clearToggle: () => void;
}

export const useDeviceToggleStore = create<DeviceToggleState>((set) => ({
  activeToggle: null,
  setActiveToggle: (toggle) => set({ activeToggle: toggle }),
  updateToggleState: (isEnabled) =>
    set((state) =>
      state.activeToggle
        ? { activeToggle: { ...state.activeToggle, isEnabled, isLoading: false } }
        : state
    ),
  clearToggle: () => set({ activeToggle: null }),
}));
