package expo.modules.localai.runtime

import java.util.concurrent.Callable
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Owns the single background thread executor and lifecycle state for native LLM Engine/Conversation
 * operations. Guarantees:
 * - No initialization or inference on the UI thread
 * - Single-owner lifecycle (no double close)
 * - Refusal to unload while generation is actively running
 */
class RuntimeSession {
    private val executor: ExecutorService = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "ExpoLocalAiRuntimeThread").apply { isDaemon = true }
    }

    private val isGeneratingFlag = AtomicBoolean(false)
    private val activeRequestId = AtomicReference<String?>(null)
    private val isClosed = AtomicBoolean(false)

    fun isGenerating(): Boolean = isGeneratingFlag.get()

    fun currentRequestId(): String? = activeRequestId.get()

    fun beginGeneration(requestId: String): Boolean {
        if (isClosed.get()) return false
        if (!isGeneratingFlag.compareAndSet(false, true)) {
            return false
        }
        activeRequestId.set(requestId)
        return true
    }

    fun endGeneration(requestId: String) {
        if (activeRequestId.get() == requestId) {
            activeRequestId.set(null)
            isGeneratingFlag.set(false)
        }
    }

    fun <T> submit(task: Callable<T>): Future<T> {
        check(!isClosed.get()) { "RuntimeSession has been closed" }
        return executor.submit(task)
    }

    fun shutdown() {
        if (isClosed.compareAndSet(false, true)) {
            executor.shutdown()
        }
    }
}
