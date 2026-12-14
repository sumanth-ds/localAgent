import { create } from 'zustand';
import * as FileSystem from 'expo-file-system/legacy';
import type { WorkflowStep } from '../engine/skills/WorkflowExecutor';
import { Logger } from '../engine/diagnostics/Logger';

export interface VoiceRoutine {
  id: string;
  name: string;
  description: string;
  triggerPhrase: string;
  enabled: boolean;
  steps: WorkflowStep[];
  createdAt: number;
  lastRunAt?: number;
}

const ROUTINES_FILE = `${FileSystem.documentDirectory || ''}local-routines-v1.json`;
let writeQueue = Promise.resolve();

function persistRoutines(routines: VoiceRoutine[]): void {
  if (!FileSystem.documentDirectory) return;
  writeQueue = writeQueue
    .then(() => FileSystem.writeAsStringAsync(ROUTINES_FILE, JSON.stringify(routines)))
    .catch((err: unknown) => {
      Logger.debug('useRoutinesStore', 'Failed to persist routines', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
}

const DEFAULT_ROUTINES: VoiceRoutine[] = [
  {
    id: 'routine-morning-briefing',
    name: 'Morning Briefing',
    description: 'Check battery status, summarize notifications, and list today’s reminders.',
    triggerPhrase: 'good morning',
    enabled: true,
    createdAt: 1700000000000,
    steps: [
      { id: 'step-battery', skillId: 'device_commands', action: 'battery_status', params: {}, dependsOn: [] },
      { id: 'step-notifs', skillId: 'notifications', action: 'summarize', params: {}, dependsOn: ['step-battery'] },
      { id: 'step-reminders', skillId: 'reminders', action: 'list', params: {}, dependsOn: ['step-notifs'] },
    ],
  },
  {
    id: 'routine-focus-mode',
    name: 'Focus Mode',
    description: 'Check reminders and create a focus session note.',
    triggerPhrase: 'start focus mode',
    enabled: true,
    createdAt: 1700000000001,
    steps: [
      { id: 'step-reminders', skillId: 'reminders', action: 'list', params: {}, dependsOn: [] },
      {
        id: 'step-note',
        skillId: 'notes',
        action: 'create',
        params: { title: 'Focus Session', content: 'Started deep-focus session.' },
        dependsOn: ['step-reminders'],
      },
    ],
  },
];

interface RoutinesStore {
  routines: VoiceRoutine[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  addRoutine: (input: Omit<VoiceRoutine, 'id' | 'createdAt'>) => VoiceRoutine;
  toggleRoutine: (id: string) => void;
  deleteRoutine: (id: string) => void;
  markRoutineRun: (id: string) => void;
}

export const useRoutinesStore = create<RoutinesStore>((set, get) => ({
  routines: DEFAULT_ROUTINES,
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated || !FileSystem.documentDirectory) {
      set({ hydrated: true });
      return;
    }
    try {
      const info = await FileSystem.getInfoAsync(ROUTINES_FILE);
      if (info.exists) {
        const raw = await FileSystem.readAsStringAsync(ROUTINES_FILE);
        const parsed = JSON.parse(raw) as VoiceRoutine[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          set({ routines: parsed, hydrated: true });
          return;
        }
      }
    } catch (err) {
      Logger.debug('useRoutinesStore', 'Hydration failed, using defaults', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    set({ hydrated: true });
  },

  addRoutine: (input) => {
    const created: VoiceRoutine = {
      ...input,
      id: `routine-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
    };
    const next = [created, ...get().routines];
    set({ routines: next });
    persistRoutines(next);
    return created;
  },

  toggleRoutine: (id) => {
    const next = get().routines.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    set({ routines: next });
    persistRoutines(next);
  },

  deleteRoutine: (id) => {
    const next = get().routines.filter((r) => r.id !== id);
    set({ routines: next });
    persistRoutines(next);
  },

  markRoutineRun: (id) => {
    const next = get().routines.map((r) => (r.id === id ? { ...r, lastRunAt: Date.now() } : r));
    set({ routines: next });
    persistRoutines(next);
  },
}));
