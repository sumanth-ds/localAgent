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
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.ThinkingConfig
import java.io.File
import java.util.concurrent.CountDownLatch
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
        val normalizedPath = config.modelPath.removePrefix("file://")
        val file = File(normalizedPath)
        if (!file.exists() || !file.isFile) {
            return false to "Model file does not exist at $normalizedPath"
        }

        return session.submit<Pair<Boolean, String?>> {
            if (session.isGenerating()) {
                return@submit false to "Cannot re-initialize while generation is active"
            }

            closeInternal()

            try {
                val cpuThreads = Runtime.getRuntime().availableProcessors().coerceIn(2, 4)
                val litertBackend: Backend = when (config.backend) {
                    RuntimeBackend.GPU -> Backend.GPU()
                    RuntimeBackend.NPU -> throw UnsupportedOperationException(
                        "Experimental NPU backend requires vendor library path"
                    )
                    RuntimeBackend.CPU -> Backend.CPU(threadCount = cpuThreads)
                }

                val engineConfig = EngineConfig(
                    modelPath = file.absolutePath,
                    backend = litertBackend,
                    maxNumTokens = config.maxNumTokens,
                    cacheDir = config.cacheDir?.removePrefix("file://")
                )

                val newEngine = Engine(engineConfig)
                newEngine.initialize()

                val noThinking = ThinkingConfig(enableThinking = false)
                val convConfig = if (!config.systemPrompt.isNullOrBlank()) {
                    ConversationConfig(
                        systemInstruction = Contents.of(config.systemPrompt),
                        thinkingConfig = noThinking
                    )
                } else {
                    ConversationConfig(thinkingConfig = noThinking)
                }
                val newConversation = newEngine.createConversation(convConfig)

                engine = newEngine
                conversation = newConversation
                activeConfig = config
                Log.i(
                    "LiteRtLmBridge",
                    "initialize OK: model=${file.name}, backend=${config.backend}, maxNumTokens=${config.maxNumTokens}"
                )
                true to null
            } catch (t: Throwable) {
                Log.e("LiteRtLmBridge", "initialize FAILED: ${t.message}", t)
                closeInternal()
                false to (t.message ?: t.javaClass.simpleName)
            }
        }.get()
    }

    fun generateAsync(
        requestId: String,
        prompt: String,
        systemPrompt: String? = null,
        emit: (RuntimeEvent) -> Unit
    ) {
        if (!session.beginGeneration(requestId)) {
            emit(RuntimeEvent.Error(requestId, "Runtime is busy or closed"))
            return
        }
        cancelled.set(false)

        session.submit<Unit> {
            val activeEngine = engine
            if (activeEngine == null) {
                session.endGeneration(requestId)
                emit(RuntimeEvent.Error(requestId, "LiteRT-LM engine is not initialized"))
                return@submit
            }

            // Create a fresh Conversation per request so systemInstruction is applied cleanly
            // and prior turns or KV-cache state never poison or overflow maxNumTokens.
            val effectiveSystem = systemPrompt?.takeIf { it.isNotBlank() } ?: activeConfig?.systemPrompt
            val noThinking = ThinkingConfig(enableThinking = false)
            val convConfig = if (!effectiveSystem.isNullOrBlank()) {
                ConversationConfig(
                    systemInstruction = Contents.of(effectiveSystem),
                    thinkingConfig = noThinking
                )
            } else {
                ConversationConfig(thinkingConfig = noThinking)
            }

            val conv: Conversation = try {
                activeEngine.createConversation(convConfig).also { conversation = it }
            } catch (t: Throwable) {
                session.endGeneration(requestId)
                emit(RuntimeEvent.Error(requestId, t.message ?: t.javaClass.simpleName))
                return@submit
            }

            val startMs = System.currentTimeMillis()
            var ttftMs = 0L
            var tokenCount = 0
            val fullText = StringBuilder()
            val latch = CountDownLatch(1)
            var callbackError: Throwable? = null

            Log.i(
                "LiteRtLmBridge",
                "generateAsync START req=$requestId sysLen=${effectiveSystem?.length ?: 0} promptLen=${prompt.length} promptPreview=${prompt.take(80).replace("\n", " ")}"
            )

            try {
                conv.sendMessageAsync(
                    Message.user(prompt),
                    object : MessageCallback {
                        override fun onMessage(message: Message) {
                            if (cancelled.get()) return
                            val text = message.toString()
                            if (text.isNotEmpty()) {
                                if (ttftMs == 0L) {
                                    ttftMs = System.currentTimeMillis() - startMs
                                }
                                tokenCount += 1
                                fullText.append(text)
                                emit(RuntimeEvent.Token(requestId, text))
                            }
                        }

                        override fun onDone() {
                            latch.countDown()
                        }

                        override fun onError(throwable: Throwable) {
                            callbackError = throwable
                            latch.countDown()
                        }
                    }
                )

                latch.await()

                val err = callbackError
                if (cancelled.get()) {
                    Log.i("LiteRtLmBridge", "generateAsync CANCELLED req=$requestId")
                    emit(RuntimeEvent.Cancelled(requestId))
                } else if (err != null) {
                    Log.e("LiteRtLmBridge", "generateAsync ERROR req=$requestId: ${err.message}", err)
                    emit(RuntimeEvent.Error(requestId, err.message ?: err.javaClass.simpleName))
                } else {
                    val totalMs = (System.currentTimeMillis() - startMs).coerceAtLeast(1L)
                    val tps = (tokenCount * 1000.0) / totalMs
                    Log.i(
                        "LiteRtLmBridge",
                        "generateAsync DONE req=$requestId tokens=$tokenCount fullLen=${fullText.length} ttftMs=$ttftMs totalMs=$totalMs preview=${fullText.toString().take(80).replace("\n", " ")}"
                    )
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
                try {
                    if (conversation === conv) {
                        conversation = null
                    }
                    conv.close()
                } catch (_: Throwable) {
                }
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
