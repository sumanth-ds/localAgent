import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { Logger } from '../src/engine/diagnostics/Logger';
import { BoundedRingBuffer } from '../src/engine/diagnostics/BoundedRingBuffer';
import { LocalDiagnosticsManager } from '../src/engine/privacy/LocalDiagnosticsManager';
import {
  LatencyTracker,
  calculatePercentile,
  calculatePercentiles,
  LATENCY_SLA,
  type IInferenceTrace,
} from '../src/engine/ai/LatencyMetrics';
import { LocalCrashReporter } from '../src/engine/diagnostics/LocalCrashReporter';
import { LocalErrorBoundary } from '../src/presentation/components/LocalErrorBoundary';
import { PrivacyNetworkGuard, PrivacyEgressError } from '../src/engine/privacy/PrivacyNetworkGuard';
import { DatabaseClient } from '../src/engine/storage/DatabaseClient';
import { useDiagnosticsStore } from '../src/state/useDiagnosticsStore';

describe('Observability, Diagnostics & Telemetry Architecture (Phase 4 File 5)', () => {
  beforeEach(() => {
    Logger.clearLogs();
    Logger.setLevel('DEBUG');
    LatencyTracker.getInstance().clear();
    LocalCrashReporter.getInstance().clearCrashes();
    LocalDiagnosticsManager.getInstance().clear();
    useDiagnosticsStore.getState().clearAllDiagnostics();
  });

  describe('1. Centralized Structured Logger & PII Sanitization (AUDIT-OBS-001, AUDIT-OBS-002, AUDIT-OBS-003)', () => {
    it('redacts sensitive user data (passwords, phone numbers, emails, API keys) from log messages and metadata', () => {
      const entry = Logger.info(
        'AuthService',
        'User Alice Smith with email alice@secret.com and phone +1-555-867-5309 logged in with key sk-1234567890abcdef1234567890abcdef',
        {
          fullName: 'Alice Smith',
          phoneNumber: '+1-555-867-5309',
          email: 'alice@secret.com',
          password: 'SuperSecretPassword123!',
          apiKey: 'sk-1234567890abcdef1234567890abcdef',
          modelName: 'qwen2.5-0.5b-instruct.Q4_K_M.gguf', // Developer key preserved
          toolName: 'read_calendar', // Developer key preserved
        }
      );

      assert.ok(entry !== null);
      // Message sanitization
      assert.doesNotMatch(entry.message, /alice@secret\.com/i);
      assert.doesNotMatch(entry.message, /\+1-555-867-5309/);
      assert.doesNotMatch(entry.message, /sk-1234567890abcdef1234567890abcdef/);
      assert.match(entry.message, /\[REDACTED_EMAIL\]/);
      assert.match(entry.message, /\[REDACTED_PHONE\]/);
      assert.match(entry.message, /\[REDACTED_SECRET\]/);

      // Metadata sanitization
      const meta = entry.metadata!;
      assert.equal(meta.fullName, '[REDACTED_PII]');
      assert.equal(meta.phoneNumber, '[REDACTED_PII]');
      assert.equal(meta.email, '[REDACTED_PII]');
      assert.equal(meta.password, '[REDACTED_PII]');
      assert.equal(meta.apiKey, '[REDACTED_PII]');

      // Developer diagnostic tags preserved
      assert.equal(meta.modelName, 'qwen2.5-0.5b-instruct.Q4_K_M.gguf');
      assert.equal(meta.toolName, 'read_calendar');
    });

    it('enforces log level hierarchy and filtering', () => {
      Logger.setLevel('WARN');
      assert.equal(Logger.getLevel(), 'WARN');
      assert.equal(Logger.shouldLog('DEBUG'), false);
      assert.equal(Logger.shouldLog('INFO'), false);
      assert.equal(Logger.shouldLog('WARN'), true);
      assert.equal(Logger.shouldLog('ERROR'), true);

      Logger.setLevel('DEBUG');
      assert.equal(Logger.shouldLog('DEBUG'), true);
      assert.equal(Logger.shouldLog('INFO'), true);
    });

    it('suppresses DEBUG logs from execution and buffer when minLogLevel is WARN', () => {
      Logger.setLevel('WARN');

      const debugResult = Logger.debug('SilencedModule', 'Verbose debug text');
      assert.equal(debugResult, null);

      const infoResult = Logger.info('SilencedModule', 'Info event');
      assert.equal(infoResult, null);

      const warnResult = Logger.warn('ActiveModule', 'Warning event');
      assert.ok(warnResult !== null);
      assert.equal(warnResult.message, 'Warning event');

      const recent = Logger.getRecentLogs(10);
      assert.equal(recent.length, 1);
      assert.equal(recent[0].level, 'WARN');

      // Re-enable DEBUG
      Logger.setLevel('DEBUG');
      const activeDebug = Logger.debug('ActiveModule', 'Now enabled');
      assert.ok(activeDebug !== null);
      assert.equal(Logger.getRecentLogs(10).length, 2);
    });

    it('records entries to in-memory ring buffer and supports live subscribers', () => {
      const received: string[] = [];
      const unsubscribe = Logger.subscribe((entry) => {
        received.push(`${entry.level}:${entry.tag}`);
      });

      Logger.debug('Engine', 'Init complete');
      Logger.info('Model', 'Weights loaded');
      Logger.warn('Thermal', 'Throttling moderate');

      assert.equal(received.length, 3);
      assert.equal(received[0], 'DEBUG:Engine');
      assert.equal(received[1], 'INFO:Model');
      assert.equal(received[2], 'WARN:Thermal');

      unsubscribe();
      Logger.error('Storage', 'Disk error');
      assert.equal(received.length, 3); // Unsubscribed, no new events

      const recent = Logger.getRecentLogs(10);
      assert.equal(recent.length, 4);
    });

    it('exports structured sanitized logs to JSON', () => {
      Logger.info('Init', 'System boot completed');
      const jsonStr = Logger.exportLogsJson();
      const parsed = JSON.parse(jsonStr);

      assert.equal(typeof parsed.exportedAt, 'string');
      assert.equal(parsed.totalLogs, 1);
      assert.equal(parsed.logs[0].tag, 'Init');
      assert.equal(parsed.logs[0].message, 'System boot completed');
    });
  });

  describe('2. Bounded Ring Buffer & Strict Memory Ceiling (AUDIT-OBS-004)', () => {
    it('evicts oldest items when maxCapacity is exceeded (FIFO rollover)', () => {
      const buffer = new BoundedRingBuffer<string>(3);
      buffer.push('item-1');
      buffer.push('item-2');
      buffer.push('item-3');

      assert.equal(buffer.size, 3);
      assert.equal(buffer.isFull(), true);
      assert.equal(buffer.peekOldest(), 'item-1');
      assert.equal(buffer.peekLatest(), 'item-3');

      // 4th push evicts item-1
      buffer.push('item-4');
      assert.equal(buffer.size, 3);
      assert.deepEqual(buffer.toArray(), ['item-2', 'item-3', 'item-4']);
      assert.equal(buffer.peekOldest(), 'item-2');
      assert.equal(buffer.peekLatest(), 'item-4');
    });

    it('enforces maximum memory byte ceiling by evicting items when byte limit is reached', () => {
      // 50 bytes maximum memory capacity
      const buffer = new BoundedRingBuffer<string>(10, 50);

      buffer.push('aaaaa'); // 10 bytes
      buffer.push('bbbbb'); // 10 bytes
      buffer.push('ccccc'); // 10 bytes
      assert.ok(buffer.currentBytes <= 50);

      // Push large string (40 bytes)
      buffer.push('dddddddddddddddddddd'); // 40 bytes -> forces older items out
      assert.ok(buffer.currentBytes <= 50);
      assert.ok(buffer.size < 4);
      assert.equal(buffer.peekLatest(), 'dddddddddddddddddddd');
    });

    it('strictly guards memory budget when a single item exceeds maxEstimatedBytes', () => {
      const buffer = new BoundedRingBuffer<string>(5, 30);
      buffer.push('abc'); // 6 bytes
      assert.equal(buffer.size, 1);

      // Try pushing an item that alone exceeds the entire 30 bytes budget (40 bytes)
      const oversized = 'x'.repeat(20); // 40 bytes
      buffer.push(oversized);

      // Buffer remains strictly within budget and did not store the oversized item
      assert.ok(buffer.currentBytes <= 30);
      assert.equal(buffer.peekLatest(), 'abc');
    });

    it('handles high-frequency stress-test (>10,000 pushes) with true O(1) performance', () => {
      const capacity = 200;
      const buffer = new BoundedRingBuffer<number>(capacity);

      const startTime = Date.now();
      for (let i = 0; i < 15000; i++) {
        buffer.push(i);
      }
      const duration = Date.now() - startTime;

      // True circular buffer runs 15,000 operations in milliseconds
      assert.ok(duration < 200, `Expected < 200ms, took ${duration}ms`);
      assert.equal(buffer.size, capacity);
      assert.equal(buffer.peekOldest(), 15000 - capacity);
      assert.equal(buffer.peekLatest(), 14999);
      assert.equal(buffer.toArray().length, capacity);
    });

    it('provides bounded slice and clear operations', () => {
      const buffer = new BoundedRingBuffer<number>(5);
      [10, 20, 30, 40, 50].forEach((n) => buffer.push(n));

      assert.deepEqual(buffer.slice(2), [40, 50]);
      assert.deepEqual(buffer.slice(10), [10, 20, 30, 40, 50]);

      buffer.clear();
      assert.equal(buffer.size, 0);
      assert.equal(buffer.isEmpty(), true);
      assert.equal(buffer.currentBytes, 0);
    });
  });

  describe('3. Local Diagnostics Manager & Offline Persistence (AUDIT-OBS-004)', () => {
    it('buffers diagnostic events in BoundedRingBuffer and sanitizes metadata', async () => {
      const diagMgr = LocalDiagnosticsManager.getInstance();
      const event = diagMgr.logEvent({
        sessionId: 'session_101',
        turnId: 'turn_202',
        component: 'LLM',
        eventType: 'INFERENCE_COMPLETE',
        durationMs: 450,
        metadata: {
          userEmail: 'user@secret.com',
          modelId: 'qwen2.5-0.5b',
        },
      });

      assert.ok(event.eventId.startsWith('diag-'));
      assert.equal(event.metadata?.userEmail, '[REDACTED_PII]');
      assert.equal(event.metadata?.modelId, 'qwen2.5-0.5b');

      const recent = diagMgr.getRecentEvents(10);
      assert.equal(recent.length, 1);
      assert.equal(recent[0].turnId, 'turn_202');

      const llmEvents = diagMgr.getEventsByComponent('LLM');
      assert.equal(llmEvents.length, 1);

      const sttEvents = diagMgr.getEventsByComponent('STT');
      assert.equal(sttEvents.length, 0);
    });

    it('asynchronously persists diagnostic events to DatabaseClient session_events table', async () => {
      const diagMgr = LocalDiagnosticsManager.getInstance();
      const dbClient = DatabaseClient.getInstance();

      const testSessionId = `diag_session_${Date.now()}`;
      diagMgr.logEvent({
        sessionId: testSessionId,
        component: 'TTS',
        eventType: 'PLAYBACK_FINISHED',
        durationMs: 600,
      });

      // Allow background microtask to persist
      await new Promise((resolve) => setTimeout(resolve, 50));

      const persisted = await dbClient.getSessionEvents(testSessionId);
      assert.ok(persisted.length >= 1);
      assert.equal(persisted[0].eventType, 'DIAG_TTS_PLAYBACK_FINISHED');
    });
  });

  describe('4. Real-Time Latency Tracking & Percentile Aggregations (AGENTS.md Rule 4)', () => {
    it('computes exact statistical percentiles (p50, p90, p95, p99)', () => {
      const samples = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

      assert.equal(calculatePercentile(samples, 0.5), 500);
      assert.equal(calculatePercentile(samples, 0.95), 1000);
      assert.equal(calculatePercentile([], 0.5), null);

      // Filtering negative numbers
      assert.equal(calculatePercentile([-50, 100, 200], 0.5), 100);

      const summary = calculatePercentiles(samples);
      assert.ok(summary !== null);
      assert.equal(summary.count, 10);
      assert.equal(summary.avg, 550);
      assert.equal(summary.min, 100);
      assert.equal(summary.max, 1000);
      assert.equal(summary.p50, 500);
      assert.equal(summary.p95, 1000);
    });

    it('tracks full voice turnaround pipeline milestones and verifies SLA compliance (TTFT <= 800ms, TTFA <= 1200ms)', () => {
      const tracker = LatencyTracker.getInstance();
      const turnId = 'turn_test_sla';
      const baseTime = Date.now();

      tracker.startTurn(turnId, {
        sessionId: 'session_voice_1',
        modelId: 'qwen2.5-0.5b',
        backend: 'gpu_opencl',
        startTime: baseTime,
      });

      // t0: VAD end (+50ms)
      tracker.markMilestone(turnId, 'vadEnd', baseTime + 50);
      // t1: STT transcript complete (+200ms)
      tracker.markMilestone(turnId, 'sttComplete', baseTime + 200);
      // t2: Intent routing complete (+230ms)
      tracker.markMilestone(turnId, 'intentRoute', baseTime + 230);
      // t3: First LLM token emitted (TTFT = (base+500) - (base+50) = 450ms <= 800ms SLA)
      tracker.markMilestone(turnId, 'firstToken', baseTime + 500);
      // llmComplete: (+800ms)
      tracker.markMilestone(turnId, 'llmComplete', baseTime + 800);
      // t5: Audio speaker begins playback (TTFA = (base+900) - (base+50) = 850ms <= 1200ms SLA)
      tracker.markMilestone(turnId, 'playbackStart', baseTime + 900);
      // t6: Turn finished (+1500ms)
      tracker.markMilestone(turnId, 'turnEnd', baseTime + 1500);

      const trace = tracker.completeTurn(turnId, {
        totalTokens: 25,
        tokensPerSecond: 28.5,
        isStreaming: true,
      });

      assert.ok(trace !== null);
      assert.equal(trace.timeToFirstTokenMs, 450);
      assert.equal(trace.timeToFirstAudioMs, 850);
      assert.equal(trace.sttLatencyMs, 150);
      assert.equal(trace.llmLatencyMs, 570); // 800 - 230 = 570ms
      assert.equal(trace.endToEndTurnaroundMs, 1450);
      assert.equal(trace.withinSla, true); // Complies with AGENTS.md Rule 4

      const compliance = tracker.getSlaCompliance();
      assert.equal(compliance.total, 1);
      assert.equal(compliance.compliant, 1);
      assert.equal(compliance.complianceRate, 100);
    });

    it('correctly flags SLA violation when TTFT > 800ms or TTFA > 1200ms', () => {
      const tracker = LatencyTracker.getInstance();
      const trace: IInferenceTrace = {
        traceId: 'trace-slow',
        sessionId: 'session-slow',
        timestamp: Date.now(),
        modelId: 'llama-large',
        backend: 'cpu_neon',
        timeToFirstTokenMs: 950, // Violates 800ms SLA
        timeToFirstAudioMs: 1400, // Violates 1200ms SLA
        vadLatencyMs: 80,
        sttLatencyMs: 350,
        intentLatencyMs: 50,
        llmLatencyMs: 1200,
        ttsLatencyMs: 400,
        endToEndTurnaroundMs: 2900,
        totalTokens: 15,
        tokensPerSecond: 8.2,
        isStreaming: true,
        withinSla: false,
      };

      tracker.recordTrace(trace);
      const compliance = tracker.getSlaCompliance();
      assert.equal(compliance.total, 1);
      assert.equal(compliance.compliant, 0);
      assert.equal(compliance.complianceRate, 0);
    });
  });

  describe('5. Local Crash Reporter & Zero-Egress Diagnostic Archive (SEC-005, ARC-012)', () => {
    it('records local crash with deep PII and stack trace sanitization', () => {
      const reporter = LocalCrashReporter.getInstance();
      const rawError = new Error(
        'Database connection failed for user John Doe with phone +1-555-432-1098'
      );
      rawError.stack =
        'Error at AuthenticateUser (file:///data/user/0/com.app/alice/secret/Auth.ts:42)';

      const report = reporter.recordCrash(rawError, {
        component: 'DatabaseModule',
        fatal: false,
      });

      assert.ok(report.crashId.startsWith('crash-'));
      assert.doesNotMatch(report.errorMessage, /\+1-555-432-1098/);
      assert.match(report.errorMessage, /\[REDACTED_PHONE\]/);
      assert.equal(report.component, 'DatabaseModule');
      assert.equal(report.fatal, false);

      const recent = reporter.getRecentCrashes();
      assert.equal(recent.length, 1);
      assert.equal(recent[0].crashId, report.crashId);
    });

    it('verifies 100% zero-egress: transmitting crash reports is strictly forbidden and throws PrivacyEgressError', () => {
      const reporter = LocalCrashReporter.getInstance();
      assert.throws(
        () => {
          reporter.assertZeroEgressBoundary();
        },
        (err) => err instanceof PrivacyEgressError && err.operation === 'CRASH_REPORT'
      );
    });

    it('generates complete offline diagnostic archive bundle with zero external network transmission', async () => {
      const reporter = LocalCrashReporter.getInstance();
      reporter.recordCrash(new Error('Sample test warning'));

      const bundleStr = await reporter.exportDiagnosticBundle();
      const bundle = JSON.parse(bundleStr);

      assert.equal(bundle.privacyContract, 'LOCAL_ONLY_ZERO_EGRESS');
      assert.equal(bundle.zeroEgressCertified, true);
      assert.ok(Array.isArray(bundle.crashes));
      assert.ok(Array.isArray(bundle.recentLogs));
      assert.ok(bundle.latencySummary);
      assert.equal(bundle.latencySummary.slaTargets.ttftMaxMs, LATENCY_SLA.MAX_TTFT_MS);
      assert.equal(bundle.latencySummary.slaTargets.ttfaMaxMs, LATENCY_SLA.MAX_TTFA_MS);
    });
  });

  describe('6. Local Error Boundary UI Component (ARC-012, SEC-005)', () => {
    it('sanitizes error message in getDerivedStateFromError', () => {
      const state = LocalErrorBoundary.getDerivedStateFromError(
        new Error('Failed on phone +1-555-987-6543 and key sk-abcdef1234567890abcdef1234567890')
      );

      assert.equal(state.hasError, true);
      assert.doesNotMatch(state.errorMessage!, /\+1-555-987-6543/);
      assert.doesNotMatch(state.errorMessage!, /sk-abcdef1234567890abcdef1234567890/);
      assert.match(state.errorMessage!, /\[REDACTED_PHONE\]/);
      assert.match(state.errorMessage!, /\[REDACTED_SECRET\]/);
    });
  });

  describe('7. UI Diagnostics Zustand Store Integration (ARC-012, 10_observability_and_diagnostics.md)', () => {
    it('reactively streams new log entries via Logger subscription into store state', () => {
      const store = useDiagnosticsStore.getState();
      store.clearAllDiagnostics();

      Logger.info('UIStoreTest', 'Testing subscriber event 1');
      Logger.warn('UIStoreTest', 'Testing subscriber event 2');

      const updatedLogs = useDiagnosticsStore.getState().recentLogs;
      assert.ok(updatedLogs.length >= 2);
      assert.equal(updatedLogs[updatedLogs.length - 2].message, 'Testing subscriber event 1');
      assert.equal(updatedLogs[updatedLogs.length - 1].message, 'Testing subscriber event 2');
    });

    it('sets minLogLevel and refreshes log display filtering in store', () => {
      const store = useDiagnosticsStore.getState();
      store.setMinLogLevel('WARN');

      assert.equal(useDiagnosticsStore.getState().minLogLevel, 'WARN');
      assert.equal(Logger.getLevel(), 'WARN');

      // Restoring to DEBUG
      store.setMinLogLevel('DEBUG');
      assert.equal(useDiagnosticsStore.getState().minLogLevel, 'DEBUG');
      assert.equal(Logger.getLevel(), 'DEBUG');
    });

    it('clears all diagnostics across Logger, LatencyTracker, LocalCrashReporter, and LocalDiagnosticsManager', () => {
      const store = useDiagnosticsStore.getState();
      const diagMgr = LocalDiagnosticsManager.getInstance();

      Logger.info('PreClear', 'Log entry');
      diagMgr.logEvent({
        sessionId: 'sess_clear',
        component: 'VAD',
        eventType: 'SPEECH_START',
      });
      assert.ok(diagMgr.getRecentEvents().length > 0);

      store.clearAllDiagnostics();

      assert.equal(useDiagnosticsStore.getState().recentLogs.length, 0);
      assert.equal(useDiagnosticsStore.getState().recentCrashes.length, 0);
      assert.equal(diagMgr.getRecentEvents().length, 0);
      assert.equal(LatencyTracker.getInstance().getRecentTraces().length, 0);
    });

    it('exports complete diagnostic archive bundle via store', async () => {
      const store = useDiagnosticsStore.getState();
      const bundleStr = await store.exportArchiveBundle();
      const bundle = JSON.parse(bundleStr);

      assert.equal(bundle.privacyContract, 'LOCAL_ONLY_ZERO_EGRESS');
      assert.equal(bundle.zeroEgressCertified, true);
      assert.ok(Array.isArray(bundle.crashes));
      assert.ok(bundle.latencySummary);
    });
  });
});
