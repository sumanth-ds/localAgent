# Observability, Diagnostics, and Telemetry Standards

## 1. Privacy-First Telemetry: Local-Only Observability

In accordance with our zero-egress commitment, **telemetry must never be transmitted off-device**:
- All metrics, logs, latency traces, and diagnostic reports must be stored locally in an encrypted SQLite database or displayed directly to the user in the internal developer diagnostic screen (`DeviceTelemetry.ts`).
- No third-party cloud crash analytics SDKs (e.g., Firebase Crashlytics, Sentry, Datadog) may be integrated unless strictly configured in an offline/local-sink mode or explicitly requested by the user.

---

## 2. Structured Logging Standards

All logging must be structured with explicit context objects:

```typescript
// Standard Logging Pattern
logger.info('Voice session state transition', {
  fromState: 'LISTENING',
  toState: 'THINKING',
  speechDurationMs: 1450,
  vadConfidence: 0.94,
});
```

### Log Levels and Guidelines

| Level | Purpose | In Release Builds | Content Rules |
| :--- | :--- | :--- | :--- |
| **DEBUG** | Detailed diagnostic info (state transitions, audio chunk sizes) | **Disabled** | Excluded from production builds to maximize performance. |
| **INFO** | Key lifecycle events (model loaded, tool executed, session started) | Enabled (Local only) | Metadata only; no raw prompts or personal data. |
| **WARN** | Recoverable issues (thermal throttling active, slow inference) | Enabled (Local only) | Include corrective action taken by runtime. |
| **ERROR** | Unhandled exceptions, failed tool runs, native crashes | Enabled (Local only) | Stack trace, error code, sanitized context. |

### Redaction Rules:
Never include the following in log messages:
- Raw user audio data or PCM byte samples.
- Complete user transcription strings or private calendar/SMS contents.
- Passwords, cryptographic keys, or cloud API tokens.

---

## 3. Latency & Inference Diagnostics (`LatencyMetrics.ts`)

Every AI inference and voice interaction pass must record diagnostic metrics locally:

```typescript
export interface IInferenceTrace {
  sessionId: string;
  timestamp: number;
  modelId: string;
  backend: 'cpu_neon' | 'gpu_opencl' | 'gpu_vulkan' | 'npu_hexagon';
  timeToFirstTokenMs: number;
  totalTokens: number;
  tokensPerSecond: number;
  vadLatencyMs: number;
  sttLatencyMs: number;
  ttsLatencyMs: number;
  endToEndTurnaroundMs: number;
  thermalStatus: string;
  batteryLevel: number;
}
```

### Tracing Critical Pipelines
Measure timestamps at each boundary:
```text
t0: User speech ends (VAD endpoint)
t1: STT completes transcript
t2: Intent router selects path
t3: LLM emits first token (TTFT = t3 - t0)
t4: First sentence chunk reaches TTS
t5: Audio speaker begins playback (TTFA = t5 - t0)
```

---

## 4. Hardware Health & Resource Monitoring

The app continuously samples hardware vitals via `DeviceCapabilityService` and `RuntimeStatusBridge`:
1. **CPU & GPU Load**: Sample average inference load to detect thermal throttling triggers.
2. **Resident Memory (RSS)**: Monitor app RAM usage before and after loading model weights.
3. **Battery Drain Rate**: Track percentage drops per 1000 tokens generated to detect energy regressions.
4. **Thermal Throttling Events**: Record transitions into `MODERATE`, `SEVERE`, or `CRITICAL` thermal states to correlate with latency spikes.

---

## 5. Anti-Patterns & Mistakes to Avoid

| Anti-Pattern | Privacy / Performance Issue | Required Practice |
| :--- | :--- | :--- |
| **Sending crash logs to cloud server** | Violates zero-egress privacy guarantee. | Store crash dumps locally; allow user to export manually. |
| **Logging full user speech to console** | PII leak in Android Logcat. | Log character count or token count only: `{ transcriptLength: 42 }`. |
| **High-frequency console.log in audio loop** | Stutters audio processing and drops frames. | Aggregate metrics or log only on state boundaries. |
| **Unstructured string concatenation logs** | Impossible to parse or query locally. | Pass structured metadata objects to logger. |

---

## 6. Verification Checklist

- [ ] Does structured logging sanitize all PII, transcripts, and credentials?
- [ ] Are DEBUG logs automatically stripped or silenced in release builds?
- [ ] Are TTFT, TTFA, and token throughput metrics recorded for each inference?
- [ ] Are crash reports stored locally in encrypted storage without cloud egress?
