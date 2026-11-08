package com.localagent.voice.runtime.performance

import java.util.concurrent.ConcurrentLinkedQueue

/**
 * In-memory rolling window diagnostics store for tracking performance percentiles (p50, p90, p95).
 * Enforces zero PII: captures only numerical latency, memory, and status codes.
 */
class LocalDiagnosticsStore(
    private val maxCapacity: Int = 100
) {
    private val latencySamples = ConcurrentLinkedQueue<Long>()
    private val metricsLog = ConcurrentLinkedQueue<InferenceMetrics>()

    fun recordLatency(ms: Long) {
        latencySamples.add(ms)
        while (latencySamples.size > maxCapacity) {
            latencySamples.poll()
        }
    }

    fun recordMetrics(metrics: InferenceMetrics) {
        metricsLog.add(metrics)
        while (metricsLog.size > maxCapacity) {
            metricsLog.poll()
        }
    }

    data class PercentileReport(
        val sampleCount: Int,
        val p50Ms: Long,
        val p90Ms: Long,
        val p95Ms: Long,
        val averageMs: Long
    )

    fun computePercentiles(): PercentileReport {
        val list = latencySamples.toList().sorted()
        if (list.isEmpty()) {
            return PercentileReport(0, 0, 0, 0, 0)
        }

        val p50 = list[(list.size * 0.50).toInt().coerceAtMost(list.size - 1)]
        val p90 = list[(list.size * 0.90).toInt().coerceAtMost(list.size - 1)]
        val p95 = list[(list.size * 0.95).toInt().coerceAtMost(list.size - 1)]
        val avg = list.average().toLong()

        return PercentileReport(
            sampleCount = list.size,
            p50Ms = p50,
            p90Ms = p90,
            p95Ms = p95,
            averageMs = avg
        )
    }

    fun getRecentMetrics(): List<InferenceMetrics> = metricsLog.toList()
}
