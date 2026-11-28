package expo.modules.localai.runtime

import android.content.ComponentCallbacks2
import android.util.Log
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.Message
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.runBlocking
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Single-owner bridge around Google AI Edge LiteRT-LM (Engine + Conversation).
 * All native lifecycle and inference work executes on [RuntimeSession]'s single background
 * executor. Never runs on the UI thread, never closes native resources twice, and refuses to
 * unload while a generation is active.
 */
class LiteRtLmBridge(
    private val session: RuntimeSession = RuntimeSession()
) {
    private var engine: Engine? = null
    private var conversation: Conversation? = null
    private var activeConfig: RuntimeConfig? = null
    private val cancelled = AtomicBoolean(false)

    fun isReady(): Boolean = engine != null && conversation != null

    fun isGenerating(): Boolean = session.isGenerating()

    fun initialize(config: RuntimeConfig): Pair<Boolean, String?> {
        val file = File(config.modelPath)
        if (!file.exists() || !file.isFile) {
            return false to "Model file does not exist at ${config.modelPath}"
        }

        return session.submit<Pair<Boolean, String?>> {
            if (session.isGenerating()) {
                return@submit false to "Cannot re-initialize while generation is active"
            }

            closeInternal()

            try {
                val litertBackend: Backend = when (config.backend) {
                    RuntimeBackend.GPU -> Backend.GPU()
                    RuntimeBackend.NPU -> throw UnsupportedOperationException(
                        "Experimental NPU backend requires vendor library path"
                    )
                    RuntimeBackend.CPU -> Backend.CPU()
                }

                val engineConfig = EngineConfig(
                    modelPath = file.absolutePath,
                    backend = litertBackend,
                    maxNumTokens = config.maxNumTokens,
                    cacheDir = config.cacheDir
                )

                val newEngine = Engine(engineConfig)
                newEngine.initialize()

                val convConfig = if (!config.systemPrompt.isNullOrBlank()) {
                    ConversationConfig(systemInstruction = Contents.of(config.systemPrompt))
                } else {
                    ConversationConfig()
                }
                val newConversation = newEngine.createConversation(convConfig)

                engine = newEngine
                conversation = newConversation
                activeConfig = config
                true to null
            } catch (t: Throwable) {
                closeInternal()
                false to (t.message ?: t.javaClass.simpleName)
            }
        }.get()
    }

    fun generateAsync(
        requestId: String,
        prompt: String,
        emit: (RuntimeEvent) -> Unit
    ) {
        if (!session.beginGeneration(requestId)) {
            emit(RuntimeEvent.Error(requestId, "Runtime is busy or closed"))
            return
        }
        cancelled.set(false)

        session.submit<Unit> {
            val conv = conversation
            if (conv == null) {
                session.endGeneration(requestId)
                emit(RuntimeEvent.Error(requestId, "LiteRT-LM conversation is not initialized"))
                return@submit
            }

            val startMs = System.currentTimeMillis()
            var ttftMs = 0L
            var tokenCount = 0
            val fullText = StringBuilder()

            try {
                runBlocking {
                    conv.sendMessageAsync(Message.of(prompt))
                        .catch { err ->
                            throw err
                        }
                        .collect { chunk ->
                            if (cancelled.get()) {
                                throw InterruptedException("Generation cancelled")
                            }
                            val text = chunk.toString()
                            if (text.isNotEmpty()) {
                                if (ttftMs == 0L) {
                                    ttftMs = System.currentTimeMillis() - startMs
                                }
                                tokenCount += 1
                                fullText.append(text)
                                emit(RuntimeEvent.Token(requestId, text))
                            }
                        }
                }

                if (cancelled.get()) {
                    emit(RuntimeEvent.Cancelled(requestId))
                } else {
                    val totalMs = (System.currentTimeMillis() - startMs).coerceAtLeast(1L)
                    val tps = (tokenCount * 1000.0) / totalMs
                    emit(
                        RuntimeEvent.Completed(
                            requestId = requestId,
                            fullText = fullText.toString(),
                            timeToFirstTokenMs = ttftMs,
                            decodeTokensPerSec = tps,
                            totalTokens = tokenCount
                        )
                    )
                }
            } catch (_: InterruptedException) {
                emit(RuntimeEvent.Cancelled(requestId))
            } catch (t: Throwable) {
                if (cancelled.get()) {
                    emit(RuntimeEvent.Cancelled(requestId))
                } else {
                    emit(RuntimeEvent.Error(requestId, t.message ?: t.javaClass.simpleName))
                }
            } finally {
                session.endGeneration(requestId)
            }
        }
    }

    fun cancel(requestId: String? = null) {
        val current = session.currentRequestId()
        if (requestId == null || current == requestId) {
            cancelled.set(true)
            try {
                conversation?.cancelProcess()
            } catch (_: Throwable) {
            }
        }
    }

    fun unload(): Boolean {
        return session.submit<Boolean> {
            if (session.isGenerating()) {
                return@submit false
            }
            closeInternal()
            true
        }.get()
    }

    fun onTrimMemory(level: Int) {
        if (session.isGenerating()) {
            Log.w("LiteRtLmBridge", "Deferring memory trim ($level): generation is active")
            return
        }
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
            level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN
        ) {
            unload()
        }
    }

    fun shutdown() {
        unload()
        session.shutdown()
    }

    private fun closeInternal() {
        try {
            conversation?.close()
        } catch (_: Throwable) {
        } finally {
            conversation = null
        }

        try {
            engine?.close()
        } catch (_: Throwable) {
        } finally {
            engine = null
        }
        activeConfig = null
    }
}
