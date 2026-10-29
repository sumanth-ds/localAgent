# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_file(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Created: {rel_path} ({len(content)} bytes)")

# ==============================================================================
# 1. CONSTANTS
# ==============================================================================

write_file("src/constants/DesignTokens.ts", """export const DesignTokens = {
  colors: {
    backgroundDark: '#0D0E12',
    surfaceDark: '#16181F',
    surfaceElevated: '#1E212B',
    accentPrimary: '#6366F1',    // Indigo / Lavender
    accentSecondary: '#10B981',  // Emerald Green
    accentWarning: '#F59E0B',    // Amber
    accentDanger: '#EF4444',     // Rose Red
    textPrimary: '#FFFFFF',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    borderDark: '#2D313E',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  borderRadius: {
    sm: 6,
    md: 10,
    lg: 16,
    full: 9999,
  },
};
""")

write_file("src/constants/ModelCatalog.ts", """export interface ModelInfo {
  id: string;
  name: string;
  parameterCount: string;
  quantization: string;
  fileSizeBytes: number;
  formattedSize: string;
  minRamRequirementMb: number;
  isDefault: boolean;
  description: string;
}

export const AvailableModels: ModelInfo[] = [
  {
    id: 'qwen2.5-0.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 0.5B Instruct',
    parameterCount: '490M',
    quantization: 'Q4_K_M',
    fileSizeBytes: 411041792,
    formattedSize: '392 MB',
    minRamRequirementMb: 3500,
    isDefault: true,
    description: 'High-speed, multilingual, reliable tool caller. Recommended for all devices.',
  },
  {
    id: 'smollm2-360m-instruct-q4_k_m',
    name: 'SmolLM2 360M Instruct',
    parameterCount: '360M',
    quantization: 'Q4_K_M',
    fileSizeBytes: 293601280,
    formattedSize: '280 MB',
    minRamRequirementMb: 2800,
    isDefault: false,
    description: 'Ultra-lightweight model designed for low-tier hardware and minimum battery impact.',
  },
  {
    id: 'llama-3.2-1b-instruct-q4_k_m',
    name: 'Llama 3.2 1B Instruct',
    parameterCount: '1.23B',
    quantization: 'Q4_K_M',
    fileSizeBytes: 891289600,
    formattedSize: '850 MB',
    minRamRequirementMb: 5500,
    isDefault: false,
    description: 'Rich conversational reasoning and deep knowledge synthesis. Requires 6GB+ RAM.',
  },
];
""")

write_file("src/constants/DefaultConfig.ts", """export const DefaultConfig = {
  maxTokens: 512,
  temperature: 0.2,
  topP: 0.95,
  wakeWordSensitivity: 0.65,
  wakeWordEnabled: true,
  tier2AutoApprove: true,
  tier3RequireBiometric: true,
  zeroEgressStrict: true,
};
""")

# ==============================================================================
# 2. TYPES
# ==============================================================================

write_file("src/types/voice.ts", """export type ConversationStatus =
  | 'IDLE'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'THINKING'
  | 'EXECUTING_TOOL'
  | 'SPEAKING'
  | 'ERROR';

export interface VoiceSessionState {
  status: ConversationStatus;
  partialTranscript: string;
  streamingResponse: string;
  activeToolName: string | null;
  error: string | null;
}
""")

write_file("src/types/tools.ts", """import { z } from 'zod';

export type SecurityTier = 1 | 2 | 3; // 1 = Safe (Auto), 2 = Reversible, 3 = High Risk

export interface ToolContext {
  sessionId: string;
  timestamp: number;
  isConfirmedByUser: boolean;
}

export interface AgentTool<TParams = any, TResult = any> {
  name: string;
  description: string;
  securityTier: SecurityTier;
  schema: z.ZodSchema<TParams>;
  execute(params: TParams, context: ToolContext): Promise<TResult>;
}

export interface ToolCallPayload {
  tool: string;
  params: Record<string, any>;
}

export interface ToolInvocationRecord {
  id: string;
  toolName: string;
  parameters: Record<string, any>;
  result?: Record<string, any>;
  status: 'pending' | 'approved' | 'rejected' | 'success' | 'failed';
  securityTier: SecurityTier;
  executedAt: number;
}
""")

write_file("src/types/memory.ts", """export type MemoryCategory =
  | 'user_preference'
  | 'personal_fact'
  | 'contact_note'
  | 'work_task'
  | 'general_context';

export interface MemoryRecord {
  id: string;
  factText: string;
  category: MemoryCategory;
  confidence: number;
  accessCount: number;
  createdAt: number;
  updatedAt: number;
}
""")

write_file("src/types/model.ts", """export interface ModelRuntimeOptions {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  onToken?: (token: string) => void;
  onComplete?: (fullText: string) => void;
  onError?: (err: Error) => void;
}
""")

# ==============================================================================
# 3. STATE STORES (ZUSTAND)
# ==============================================================================

write_file("src/state/useVoiceSessionStore.ts", """import { create } from 'zustand';
import type { ConversationStatus, VoiceSessionState } from '../types/voice';
import type { ToolInvocationRecord } from '../types/tools';

interface VoiceSessionStore extends VoiceSessionState {
  recentToolInvocations: ToolInvocationRecord[];
  isSimulationMode: boolean;
  setStatus: (status: ConversationStatus) => void;
  setPartialTranscript: (text: string) => void;
  appendStreamingResponse: (token: string) => void;
  resetStreamingResponse: () => void;
  setActiveTool: (name: string | null) => void;
  addToolInvocation: (inv: ToolInvocationRecord) => void;
  setError: (err: string | null) => void;
  setSimulationMode: (sim: boolean) => void;
  resetSession: () => void;
}

export const useVoiceSessionStore = create<VoiceSessionStore>((set) => ({
  status: 'IDLE',
  partialTranscript: '',
  streamingResponse: '',
  activeToolName: null,
  error: null,
  recentToolInvocations: [],
  isSimulationMode: false,

  setStatus: (status) => set({ status }),
  setPartialTranscript: (partialTranscript) => set({ partialTranscript }),
  appendStreamingResponse: (token) =>
    set((state) => ({ streamingResponse: state.streamingResponse + token })),
  resetStreamingResponse: () => set({ streamingResponse: '' }),
  setActiveTool: (activeToolName) => set({ activeToolName }),
  addToolInvocation: (inv) =>
    set((state) => ({ recentToolInvocations: [inv, ...state.recentToolInvocations] })),
  setError: (error) => set({ error, status: error ? 'ERROR' : 'IDLE' }),
  setSimulationMode: (isSimulationMode) => set({ isSimulationMode }),
  resetSession: () =>
    set({
      status: 'IDLE',
      partialTranscript: '',
      streamingResponse: '',
      activeToolName: null,
      error: null,
    }),
}));
""")

write_file("src/state/useAudioVisualizerStore.ts", """import { create } from 'zustand';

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
""")

write_file("src/state/useMemoryStore.ts", """import { create } from 'zustand';
import type { MemoryRecord, MemoryCategory } from '../types/memory';

interface MemoryStore {
  memories: MemoryRecord[];
  addMemory: (factText: string, category?: MemoryCategory) => void;
  deleteMemory: (id: string) => void;
  clearAll: () => void;
  searchMemories: (query: string) => MemoryRecord[];
}

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  memories: [
    {
      id: 'mem-1',
      factText: 'User prefers concise, direct answers without pleasantries',
      category: 'user_preference',
      confidence: 0.98,
      accessCount: 12,
      createdAt: Date.now() - 86400000 * 5,
      updatedAt: Date.now() - 86400000 * 5,
    },
    {
      id: 'mem-2',
      factText: 'Office gate access code is 4821',
      category: 'personal_fact',
      confidence: 0.95,
      accessCount: 4,
      createdAt: Date.now() - 86400000 * 2,
      updatedAt: Date.now() - 86400000 * 2,
    },
    {
      id: 'mem-3',
      factText: 'User is allergic to penicillin',
      category: 'personal_fact',
      confidence: 1.0,
      accessCount: 2,
      createdAt: Date.now() - 86400000 * 10,
      updatedAt: Date.now() - 86400000 * 10,
    },
  ],

  addMemory: (factText, category = 'personal_fact') => {
    const newRecord: MemoryRecord = {
      id: `mem-${Date.now()}`,
      factText,
      category,
      confidence: 0.92,
      accessCount: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    set((state) => ({ memories: [newRecord, ...state.memories] }));
  },

  deleteMemory: (id) =>
    set((state) => ({ memories: state.memories.filter((m) => m.id !== id) })),

  clearAll: () => set({ memories: [] }),

  searchMemories: (query) => {
    const q = query.toLowerCase().trim();
    if (!q) return get().memories;
    return get().memories.filter(
      (m) => m.factText.toLowerCase().includes(q) || m.category.includes(q)
    );
  },
}));
""")

write_file("src/state/useModelStore.ts", """import { create } from 'zustand';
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
  isModelLoaded: true,

  setActiveModel: (activeModelId) => set({ activeModelId }),
  setModelLoaded: (isModelLoaded) => set({ isModelLoaded }),
}));
""")

write_file("src/state/usePrivacyAuditStore.ts", """import { create } from 'zustand';

export interface AuditEvent {
  id: string;
  timestamp: number;
  type: 'MIC_ACCESS' | 'TOOL_EXEC' | 'MEMORY_READ' | 'NETWORK_BLOCKED';
  description: string;
  bytesEgress: number; // Always 0
}

interface PrivacyAuditStore {
  totalBytesEgress: number;
  auditEvents: AuditEvent[];
  logEvent: (type: AuditEvent['type'], description: string) => void;
  clearLogs: () => void;
}

export const usePrivacyAuditStore = create<PrivacyAuditStore>((set) => ({
  totalBytesEgress: 0,
  auditEvents: [
    {
      id: 'aud-1',
      timestamp: Date.now() - 300000,
      type: 'MIC_ACCESS',
      description: 'Microphone opened locally via AudioRecord (16kHz PCM)',
      bytesEgress: 0,
    },
    {
      id: 'aud-2',
      timestamp: Date.now() - 150000,
      type: 'MEMORY_READ',
      description: 'Retrieved 2 memory facts from local SQLite store',
      bytesEgress: 0,
    },
    {
      id: 'aud-3',
      timestamp: Date.now() - 60000,
      type: 'TOOL_EXEC',
      description: 'Executed local tool: get_battery (Read-Only Tier 1)',
      bytesEgress: 0,
    },
  ],

  logEvent: (type, description) => {
    const event: AuditEvent = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: Date.now(),
      type,
      description,
      bytesEgress: 0,
    };
    set((state) => ({ auditEvents: [event, ...state.auditEvents] }));
  },

  clearLogs: () => set({ auditEvents: [] }),
}));
""")

write_file("src/state/useSettingsStore.ts", """import { create } from 'zustand';
import { DefaultConfig } from '../constants/DefaultConfig';

interface SettingsStore {
  config: typeof DefaultConfig;
  hardwareTier: 'LOW' | 'MID' | 'HIGH';
  isDarkMode: boolean;
  updateConfig: (patch: Partial<typeof DefaultConfig>) => void;
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  config: DefaultConfig,
  hardwareTier: 'MID',
  isDarkMode: true,

  updateConfig: (patch) =>
    set((state) => ({ config: { ...state.config, ...patch } })),
}));
""")

print("State and types generated.")
