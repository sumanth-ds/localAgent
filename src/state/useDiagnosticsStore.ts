/**
 * UI Observability & Diagnostics Zustand Store (ARC-012, 10_observability_and_diagnostics.md).
 *
 * Exposes real-time on-device telemetry, structured logs, latency SLA percentiles,
 * and crash diagnostics directly to settings and diagnostic screens.
 * Strictly local-first and zero-egress.
 */

import { create } from 'zustand';
import { Logger, type LogEntry, type LogLevel } from '../engine/diagnostics/Logger';
import { LatencyTracker, type LatencyPercentilesSummary } from '../engine/ai/LatencyMetrics';
import {
  LocalCrashReporter,
  type LocalCrashReport,
} from '../engine/diagnostics/LocalCrashReporter';
import { LocalDiagnosticsManager } from '../engine/privacy/LocalDiagnosticsManager';

interface DiagnosticsStoreState {
  recentLogs: LogEntry[];
  recentCrashes: LocalCrashReport[];
  slaCompliance: { total: number; compliant: number; complianceRate: number };
  ttftPercentiles: LatencyPercentilesSummary | null;
  ttfaPercentiles: LatencyPercentilesSummary | null;
  e2ePercentiles: LatencyPercentilesSummary | null;
  minLogLevel: LogLevel;

  setMinLogLevel: (level: LogLevel) => void;
  refreshDiagnostics: () => void;
  clearAllDiagnostics: () => void;
  exportArchiveBundle: () => Promise<string>;
}

export const useDiagnosticsStore = create<DiagnosticsStoreState>((set) => {
  // Sync state from engines
  const getSnapshot = () => {
    const latencyTracker = LatencyTracker.getInstance();
    const crashReporter = LocalCrashReporter.getInstance();

    return {
      recentLogs: Logger.getRecentLogs(50),
      recentCrashes: crashReporter.getRecentCrashes(20),
      slaCompliance: latencyTracker.getSlaCompliance(),
      ttftPercentiles: latencyTracker.getTtftPercentiles(),
      ttfaPercentiles: latencyTracker.getTtfaPercentiles(),
      e2ePercentiles: latencyTracker.getEndToEndPercentiles(),
      minLogLevel: Logger.getLevel(),
    };
  };

  // Wire automatic subscription to new log entries
  Logger.subscribe((entry) => {
    set((state) => ({
      recentLogs: [...state.recentLogs.slice(-49), entry],
    }));
  });

  return {
    ...getSnapshot(),

    setMinLogLevel: (level: LogLevel) => {
      Logger.setLevel(level);
      set({
        minLogLevel: level,
        recentLogs: Logger.getRecentLogs(50),
      });
    },

    refreshDiagnostics: () => {
      set(getSnapshot());
    },

    clearAllDiagnostics: () => {
      Logger.clearLogs();
      LatencyTracker.getInstance().clear();
      LocalCrashReporter.getInstance().clearCrashes();
      LocalDiagnosticsManager.getInstance().clear();
      set({
        recentLogs: [],
        recentCrashes: [],
        slaCompliance: { total: 0, compliant: 0, complianceRate: 100 },
        ttftPercentiles: null,
        ttfaPercentiles: null,
        e2ePercentiles: null,
      });
    },

    exportArchiveBundle: async () => {
      return LocalCrashReporter.getInstance().exportDiagnosticBundle();
    },
  };
});
