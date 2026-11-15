import { create } from 'zustand';
import type { DownloadJob } from '../engine/downloads/types';

interface DownloadStore {
  jobs: Record<string, DownloadJob>;
  replaceJobs: (jobs: Record<string, DownloadJob>) => void;
  upsertJob: (job: DownloadJob) => void;
  patchJob: (id: string, patch: Partial<DownloadJob>) => void;
  removeJob: (id: string) => void;
  clearJobs: () => void;
}

/**
 * Screen-independent state for every background download. DownloadManager is
 * the only writer; settings screens subscribe here so navigating away never
 * hides progress.
 */
export const useDownloadStore = create<DownloadStore>((set) => ({
  jobs: {},
  replaceJobs: (jobs) => set({ jobs }),
  upsertJob: (job) =>
    set((state) => ({
      jobs: { ...state.jobs, [job.id]: { ...job, updatedAt: Date.now() } },
    })),
  patchJob: (id, patch) =>
    set((state) => {
      const existing = state.jobs[id];
      if (!existing) return state;
      return {
        jobs: {
          ...state.jobs,
          [id]: { ...existing, ...patch, updatedAt: Date.now() },
        },
      };
    }),
  removeJob: (id) =>
    set((state) => {
      if (!state.jobs[id]) return state;
      const next = { ...state.jobs };
      delete next[id];
      return { jobs: next };
    }),
  clearJobs: () => set({ jobs: {} }),
}));
