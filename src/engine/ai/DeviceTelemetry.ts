export type ExecutionPath = 'deterministic' | 'accessibility' | 'local_llm' | 'vision_ocr';

export interface LatencyRecord {
  action: string;
  path: ExecutionPath;
  latencyMs: number;
  success: boolean;
  timestamp: number;
}

export interface PathMetricSummary {
  path: ExecutionPath;
  count: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  targetLatencyMs: number;
  withinTarget: boolean;
}

export class DeviceTelemetry {
  private static instance: DeviceTelemetry;
  private records: LatencyRecord[] = [];
  private readonly MAX_RECORDS = 500;

  // Latency SLA Targets from Architecture Specification
  private static TARGETS: Record<ExecutionPath, number> = {
    deterministic: 50,    // Target < 50ms
    accessibility: 150,   // Target < 150ms
    local_llm: 400,       // Target < 400ms
    vision_ocr: 600,      // Target < 600ms
  };

  public static getInstance(): DeviceTelemetry {
    if (!DeviceTelemetry.instance) {
      DeviceTelemetry.instance = new DeviceTelemetry();
    }
    return DeviceTelemetry.instance;
  }

  public record(
    action: string,
    path: ExecutionPath,
    latencyMs: number,
    success = true
  ): LatencyRecord {
    const item: LatencyRecord = {
      action,
      path,
      latencyMs: Math.max(0, Math.round(latencyMs)),
      success,
      timestamp: Date.now(),
    };

    this.records.push(item);
    if (this.records.length > this.MAX_RECORDS) {
      this.records.shift();
    }

    return item;
  }

  public getSummary(path?: ExecutionPath): PathMetricSummary[] {
    const paths: ExecutionPath[] = path ? [path] : ['deterministic', 'accessibility', 'local_llm', 'vision_ocr'];

    return paths.map((p) => {
      const matching = this.records.filter((r) => r.path === p);
      const count = matching.length;
      if (count === 0) {
        return {
          path: p,
          count: 0,
          avgLatencyMs: 0,
          p50LatencyMs: 0,
          p95LatencyMs: 0,
          targetLatencyMs: DeviceTelemetry.TARGETS[p],
          withinTarget: true,
        };
      }

      const sorted = matching.map((r) => r.latencyMs).sort((a, b) => a - b);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const avg = Math.round(sum / count);
      const p50 = sorted[Math.floor(count * 0.5)];
      const p95 = sorted[Math.min(count - 1, Math.floor(count * 0.95))];
      const target = DeviceTelemetry.TARGETS[p];

      return {
        path: p,
        count,
        avgLatencyMs: avg,
        p50LatencyMs: p50,
        p95LatencyMs: p95,
        targetLatencyMs: target,
        withinTarget: p95 <= target,
      };
    });
  }

  public getRecentRecords(limit = 20): LatencyRecord[] {
    return this.records.slice(-limit);
  }

  public clear(): void {
    this.records = [];
  }
}
