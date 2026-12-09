/**
 * Production Latency & Inference Diagnostics Engine (10_observability_and_diagnostics.md, Section 3).
 *
 * Enforces and validates performance SLA targets (AGENTS.md Rule 4):
 * - Time-to-First-Token (TTFT) <= 800ms
 * - Time-to-First-Audio (TTFA) <= 1200ms
 * - Real-time milestone tracing across speech pipeline (t0_vadEnd -> t1_stt -> t2_intent -> t3_ttft -> t4_tts -> t5_ttfa -> t6_turnEnd)
 * - Exact percentile aggregations (p50, p90, p95, p99)
 * - In-memory BoundedRingBuffer for zero-allocation telemetry
 */

import { BoundedRingBuffer } from '../diagnostics/BoundedRingBuffer';

export const LATENCY_SLA = {
  MAX_TTFT_MS: 800, // AGENTS.md Rule 4: TTFT <= 800ms
  MAX_TTFA_MS: 1200, // AGENTS.md Rule 4: TTFA <= 1200ms
  MAX_E2E_MS: 2500, // Target turnaround SLA <= 2.5s
  MAX_VAD_MS: 200, // VAD speech end detection <= 200ms
  MAX_STT_MS: 300, // STT final chunk transcription <= 300ms
  MAX_INTENT_ROUTING_MS: 50, // Intent fast-path routing <= 50ms
  MAX_CONTEXT_ASSEMBLY_MS: 30, // Sliding window context assembly <= 30ms
  MAX_LOCAL_TOOL_MS: 100, // Local device automation tool execution <= 100ms
  MAX_COLD_START_MS: 1200, // Cold app startup <= 1200ms
  MAX_WARM_START_MS: 400, // Warm app startup <= 400ms
  MIN_TOKENS_PER_SEC: 12, // LLM generation throughput on ARM64 >= 12 tok/s
  MAX_PROCESS_RAM_MB: 1600, // Peak resident process RAM ceiling <= 1.6GB
  MAX_MODEL_BUDGET_MB: 1200, // Maximum AI model weight memory budget <= 1.2GB
} as const;

export interface LatencyPercentilesSummary {
  count: number;
  avg: number;
  min: number;
  max: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
}

export type HardwareBackendType =
  'cpu_neon' | 'gpu_opencl' | 'gpu_vulkan' | 'npu_hexagon' | 'unknown';

export interface IInferenceTrace {
  traceId: string;
  sessionId: string;
  turnId?: string;
  timestamp: number;
  modelId: string;
  backend: HardwareBackendType;
  timeToFirstTokenMs: number;
  timeToFirstAudioMs: number;
  vadLatencyMs: number;
  sttLatencyMs: number;
  intentLatencyMs: number;
  llmLatencyMs: number;
  ttsLatencyMs: number;
  endToEndTurnaroundMs: number;
  totalTokens: number;
  tokensPerSecond: number;
  thermalStatus?: string;
  batteryLevel?: number;
  isStreaming: boolean;
  withinSla: boolean;
}

export type LatencyMilestone =
  | 'vadEnd'
  | 'sttComplete'
  | 'intentRoute'
  | 'firstToken'
  | 'llmComplete'
  | 'firstAudioChunk'
  | 'playbackStart'
  | 'turnEnd';

interface ActiveTurnMilestones {
  turnId: string;
  sessionId: string;
  modelId: string;
  backend: HardwareBackendType;
  startTime: number;
  milestones: Partial<Record<LatencyMilestone, number>>;
}

export function calculatePercentile(samples: readonly number[], percentile: number): number | null {
  if (!samples || samples.length === 0) return null;
  const sorted = [...samples].filter((s) => Number.isFinite(s) && s >= 0).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const normalized = Math.min(1, Math.max(0, percentile));
  return sorted[Math.max(0, Math.ceil(normalized * sorted.length) - 1)];
}

export function calculatePercentiles(samples: readonly number[]): LatencyPercentilesSummary | null {
  if (!samples || samples.length === 0) return null;
  const valid = samples.filter((s) => Number.isFinite(s) && s >= 0);
  if (valid.length === 0) return null;

  const sorted = [...valid].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((acc, val) => acc + val, 0);

  const getP = (p: number) => {
    const idx = Math.max(0, Math.min(count - 1, Math.ceil(p * count) - 1));
    return sorted[idx];
  };

  return {
    count,
    avg: Math.round(sum / count),
    min: sorted[0],
    max: sorted[count - 1],
    p50: getP(0.5),
    p90: getP(0.9),
    p95: getP(0.95),
    p99: getP(0.99),
  };
}

export class LatencyTracker {
  private static instance: LatencyTracker | null = null;
  private readonly traces = new BoundedRingBuffer<IInferenceTrace>(200, 256 * 1024);
  private readonly activeTurns = new Map<string, ActiveTurnMilestones>();

  static getInstance(): LatencyTracker {
    if (!this.instance) {
      this.instance = new LatencyTracker();
    }
    return this.instance;
  }

  startTurn(
    turnId: string,
    options?: {
      sessionId?: string;
      modelId?: string;
      backend?: HardwareBackendType;
      startTime?: number;
    }
  ): void {
    const now = options?.startTime ?? Date.now();
    this.activeTurns.set(turnId, {
      turnId,
      sessionId: options?.sessionId || 'session-default',
      modelId: options?.modelId || 'local-gguf',
      backend: options?.backend || 'cpu_neon',
      startTime: now,
      milestones: { vadEnd: now },
    });
  }

  markMilestone(turnId: string, milestone: LatencyMilestone, timestamp = Date.now()): void {
    const active = this.activeTurns.get(turnId);
    if (!active) return;
    active.milestones[milestone] = timestamp;
  }

  completeTurn(
    turnId: string,
    options?: {
      totalTokens?: number;
      tokensPerSecond?: number;
      isStreaming?: boolean;
      thermalStatus?: string;
      batteryLevel?: number;
    }
  ): IInferenceTrace | null {
    const active = this.activeTurns.get(turnId);
    if (!active) return null;
    this.activeTurns.delete(turnId);

    const now = Date.now();
    const m = active.milestones;
    const t0 = m.vadEnd ?? active.startTime;
    const t1 = m.sttComplete ?? t0;
    const t2 = m.intentRoute ?? t1;
    const t3 = m.firstToken ?? t2;
    const t5 = m.playbackStart ?? m.firstAudioChunk ?? t3;
    const t6 = m.turnEnd ?? now;
    const tLlmEnd = m.llmComplete ?? (m.firstAudioChunk ? Math.max(m.firstAudioChunk, t3) : t6);

    const timeToFirstTokenMs = Math.max(0, t3 - t0);
    const timeToFirstAudioMs = Math.max(0, t5 - t0);
    const vadLatencyMs = Math.max(0, t0 - active.startTime);
    const sttLatencyMs = Math.max(0, t1 - t0);
    const intentLatencyMs = Math.max(0, t2 - t1);
    const llmLatencyMs = Math.max(0, tLlmEnd - t2);
    const ttsLatencyMs = Math.max(0, t6 - t5);
    const endToEndTurnaroundMs = Math.max(0, t6 - t0);

    const withinSla =
      timeToFirstTokenMs <= LATENCY_SLA.MAX_TTFT_MS &&
      timeToFirstAudioMs <= LATENCY_SLA.MAX_TTFA_MS;

    const trace: IInferenceTrace = {
      traceId: `trace-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      sessionId: active.sessionId,
      turnId: active.turnId,
      timestamp: now,
      modelId: active.modelId,
      backend: active.backend,
      timeToFirstTokenMs,
      timeToFirstAudioMs,
      vadLatencyMs,
      sttLatencyMs,
      intentLatencyMs,
      llmLatencyMs,
      ttsLatencyMs,
      endToEndTurnaroundMs,
      totalTokens: options?.totalTokens ?? 0,
      tokensPerSecond: options?.tokensPerSecond ?? 0,
      thermalStatus: options?.thermalStatus,
      batteryLevel: options?.batteryLevel,
      isStreaming: options?.isStreaming ?? true,
      withinSla,
    };

    return this.recordTrace(trace);
  }

  recordTrace(trace: IInferenceTrace): IInferenceTrace {
    this.traces.push(trace);
    return trace;
  }

  getRecentTraces(limit = 50): IInferenceTrace[] {
    return this.traces.slice(limit);
  }

  getTtftPercentiles(): LatencyPercentilesSummary | null {
    const samples = this.traces.toArray().map((t) => t.timeToFirstTokenMs);
    return calculatePercentiles(samples);
  }

  getTtfaPercentiles(): LatencyPercentilesSummary | null {
    const samples = this.traces.toArray().map((t) => t.timeToFirstAudioMs);
    return calculatePercentiles(samples);
  }

  getEndToEndPercentiles(): LatencyPercentilesSummary | null {
    const samples = this.traces.toArray().map((t) => t.endToEndTurnaroundMs);
    return calculatePercentiles(samples);
  }

  getSlaCompliance(): {
    total: number;
    compliant: number;
    complianceRate: number;
  } {
    const all = this.traces.toArray();
    if (all.length === 0) return { total: 0, compliant: 0, complianceRate: 100 };
    const compliant = all.filter((t) => t.withinSla).length;
    return {
      total: all.length,
      compliant,
      complianceRate: Number(((compliant / all.length) * 100).toFixed(1)),
    };
  }

  clear(): void {
    this.activeTurns.clear();
    this.traces.clear();
  }

  exportTracesJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalTraces: this.traces.size,
        slaTargets: LATENCY_SLA,
        compliance: this.getSlaCompliance(),
        percentiles: {
          ttft: this.getTtftPercentiles(),
          ttfa: this.getTtfaPercentiles(),
          e2e: this.getEndToEndPercentiles(),
        },
        traces: this.traces.toArray(),
      },
      null,
      2
    );
  }
}
