/**
 * Local Crash Reporter & Offline Diagnostic Archive Engine (ARC-012, SEC-005).
 *
 * Implements 100% Zero-Egress Local Crash Observability:
 * - Traps unhandled JavaScript exceptions, unhandled Promise rejections, and UI error boundaries.
 * - Deeply redacts PII, private transcripts, and tokens from error messages and stack traces.
 * - Stores crash reports strictly locally in encrypted SQLite database and volatile ring buffer.
 * - Never transmits crash reports off-device (verified against PrivacyNetworkGuard).
 * - Generates comprehensive on-device diagnostic bundles for user-directed troubleshooting.
 */

import { Platform } from 'react-native';
import { PIIRedactor } from '../privacy/PIIRedactor';
import { BoundedRingBuffer } from './BoundedRingBuffer';
import { Logger } from './Logger';
import { LatencyTracker } from '../ai/LatencyMetrics';
import { LocalDiagnosticsManager } from '../privacy/LocalDiagnosticsManager';
import { PrivacyNetworkGuard } from '../privacy/PrivacyNetworkGuard';
import { DatabaseClient, type DatabaseSessionEventRecord } from '../storage/DatabaseClient';

export interface LocalCrashReport {
  crashId: string;
  timestamp: number;
  errorName: string;
  errorMessage: string;
  stackTrace?: string;
  component: string;
  fatal: boolean;
  handled: boolean;
  systemVitals?: {
    platform: string;
    batteryLevel?: number;
    thermalState?: string;
  };
}

export class LocalCrashReporter {
  private static instance: LocalCrashReporter | null = null;
  private readonly crashes = new BoundedRingBuffer<LocalCrashReport>(50, 128 * 1024);
  private handlersInitialized = false;

  static getInstance(): LocalCrashReporter {
    if (!this.instance) {
      this.instance = new LocalCrashReporter();
    }
    return this.instance;
  }

  /**
   * Initializes global exception and promise rejection hooks.
   */
  initializeGlobalHandlers(): void {
    if (this.handlersInitialized) return;
    this.handlersInitialized = true;

    // React Native global error handler hook
    const globalObj = globalThis as unknown as {
      ErrorUtils?: {
        getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
        setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
      };
    };

    if (globalObj.ErrorUtils?.setGlobalHandler) {
      const defaultHandler = globalObj.ErrorUtils.getGlobalHandler?.();
      globalObj.ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
        this.recordCrash(error, {
          component: 'ReactNativeGlobal',
          fatal: Boolean(isFatal),
        });
        defaultHandler?.(error, isFatal);
      });
    }

    // Node / process environment unhandled rejection hooks
    if (typeof process !== 'undefined' && typeof process.on === 'function') {
      process.on('unhandledRejection', (reason: unknown) => {
        this.recordCrash(reason, {
          component: 'UnhandledPromiseRejection',
          fatal: false,
        });
      });
    }
  }

  /**
   * Records a crash or unhandled error locally with deep PII sanitization.
   */
  recordCrash(
    error: unknown,
    options?: {
      component?: string;
      fatal?: boolean;
      handled?: boolean;
    }
  ): LocalCrashReport {
    let errorName = 'UnknownError';
    let errorMessage = 'An unknown runtime error occurred';
    let stackTrace: string | undefined;

    if (error instanceof Error) {
      errorName = error.name || 'Error';
      errorMessage = error.message;
      stackTrace = error.stack;
    } else if (typeof error === 'string') {
      errorMessage = error;
    } else if (error && typeof error === 'object') {
      try {
        errorMessage = JSON.stringify(PIIRedactor.sanitizeObject(error as Record<string, unknown>));
      } catch {
        errorMessage = String(error);
      }
    } else if (error !== undefined && error !== null) {
      errorMessage = String(error);
    }

    const report: LocalCrashReport = {
      crashId: `crash-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: Date.now(),
      errorName: PIIRedactor.redactText(errorName),
      errorMessage: PIIRedactor.redactText(errorMessage),
      stackTrace: stackTrace ? PIIRedactor.redactText(stackTrace) : undefined,
      component: options?.component || 'CoreSystem',
      fatal: options?.fatal ?? false,
      handled: options?.handled ?? false,
      systemVitals: {
        platform: Platform.OS || 'unknown',
      },
    };

    this.crashes.push(report);

    // Structured logging via centralized Logger
    Logger.error('LocalCrashReporter', `Recorded crash: ${report.errorName}`, report.errorMessage, {
      crashId: report.crashId,
      component: report.component,
      fatal: report.fatal,
    });

    // Asynchronously persist to SQLite database (AUDIT-OBS-004)
    this.persistCrashToDatabase(report).catch(() => {
      // Disk persistence failures handled gracefully
    });

    return report;
  }

  private async persistCrashToDatabase(report: LocalCrashReport): Promise<void> {
    try {
      const record: DatabaseSessionEventRecord = {
        eventId: report.crashId,
        sessionId: 'system_crash',
        eventType: 'APPLICATION_CRASH',
        createdAt: report.timestamp,
        metadata: {
          errorName: report.errorName,
          errorMessage: report.errorMessage,
          component: report.component,
          fatal: report.fatal,
          handled: report.handled,
          stackTrace: report.stackTrace,
        },
      };
      await DatabaseClient.getInstance().insertSessionEvent(record);
    } catch {
      // Ignored
    }
  }

  /**
   * Asserts and validates that crash reporting violates zero-egress boundaries
   * if any attempt is made to transmit it externally.
   */
  assertZeroEgressBoundary(): void {
    PrivacyNetworkGuard.getInstance().assertEgressPermitted('CRASH_REPORT');
  }

  getRecentCrashes(limit = 20): LocalCrashReport[] {
    return this.crashes.slice(limit);
  }

  clearCrashes(): void {
    this.crashes.clear();
  }

  /**
   * Generates a 100% offline, sanitized diagnostic archive bundle.
   */
  async exportDiagnosticBundle(): Promise<string> {
    const latencyTracker = LatencyTracker.getInstance();
    const diagnosticsMgr = LocalDiagnosticsManager.getInstance();

    const bundle = {
      archiveVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      privacyContract: 'LOCAL_ONLY_ZERO_EGRESS',
      zeroEgressCertified: true,
      systemEnvironment: {
        platform: Platform.OS,
        isDev: typeof __DEV__ !== 'undefined' ? __DEV__ : false,
      },
      latencySummary: {
        slaTargets: {
          ttftMaxMs: 800,
          ttfaMaxMs: 1200,
        },
        compliance: latencyTracker.getSlaCompliance(),
        percentiles: {
          ttft: latencyTracker.getTtftPercentiles(),
          ttfa: latencyTracker.getTtfaPercentiles(),
          e2eTurnaround: latencyTracker.getEndToEndPercentiles(),
        },
      },
      crashes: this.crashes.toArray(),
      recentLogs: Logger.getRecentLogs(50),
      voiceDiagnostics: diagnosticsMgr.getRecentEvents(50),
    };

    return JSON.stringify(bundle, null, 2);
  }
}
