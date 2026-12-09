import { create } from 'zustand';
import type { ApkDownloadJob } from '../engine/updates/types';

interface ApkUpdateStore {
  job: ApkDownloadJob | null;
  setJob: (job: ApkDownloadJob) => void;
  patchJob: (patch: Partial<ApkDownloadJob>) => void;
  clearJob: () => void;
}

/**
 * Shared, screen-independent state for the release APK download. The manager is
 * the only writer; every screen subscribes here so navigating away never hides
 * progress.
 */
export const useApkUpdateStore = create<ApkUpdateStore>((set) => ({
  job: null,
  setJob: (job) => set({ job }),
  patchJob: (patch) =>
    set((state) => (state.job ? { job: { ...state.job, ...patch, updatedAt: Date.now() } } : state)),
  clearJob: () => set({ job: null }),
}));