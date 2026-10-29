import { create } from 'zustand';

interface AudioVisualizerStore {
  rmsLevel: number;        // Normalized 0.0 to 1.0
  frequencyBands: number[]; // 8-band FFT energy
  isMuted: boolean;
  setAudioMetrics: (rms: number, bands?: number[]) => void;
  setMuted: (isMuted: boolean) => void;
}

export const useAudioVisualizerStore = create<AudioVisualizerStore>((set) => ({
  rmsLevel: 0.1,
  frequencyBands: [0.1, 0.15, 0.2, 0.18, 0.12, 0.08, 0.05, 0.02],
  isMuted: false,

  setAudioMetrics: (rmsLevel, bands) =>
    set({
      rmsLevel,
      frequencyBands: bands || [
        rmsLevel * 0.9,
        rmsLevel * 1.2,
        rmsLevel * 1.4,
        rmsLevel * 1.1,
        rmsLevel * 0.8,
        rmsLevel * 0.6,
        rmsLevel * 0.4,
        rmsLevel * 0.2,
      ],
    }),
  setMuted: (isMuted) => set({ isMuted, rmsLevel: isMuted ? 0 : 0.1 }),
}));
