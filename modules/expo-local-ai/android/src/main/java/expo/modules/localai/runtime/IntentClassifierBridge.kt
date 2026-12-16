package expo.modules.localai.runtime

import java.io.File
import java.lang.reflect.Method
import java.nio.LongBuffer

/**
 * Lightweight ONNX Runtime bridge for LIDSNet intent classification.
 * Uses reflection against ai.onnxruntime (bundled via react-native-sherpa-onnx)
 * so expo-local-ai requires no duplicate native runtime dependency.
 */
class IntentClassifierBridge {
    @Volatile
    private var ortEnv: Any? = null

    @Volatile
    private var ortSession: Any? = null

    @Volatile
    private var ready: Boolean = false

    fun isReady(): Boolean = ready && ortSession != null

    @Synchronized
    fun initialize(modelPath: String): Pair<Boolean, String?> {
        if (modelPath.isBlank()) {
            return false to "Model path is empty"
        }
        val file = File(modelPath)
        if (!file.exists() || !file.isFile) {
            return false to "Model file not found: $modelPath"
        }

        return try {
            shutdown()
            val envClass = Class.forName("ai.onnxruntime.OrtEnvironment")
            val getEnv: Method = envClass.getMethod("getEnvironment")
            val env = getEnv.invoke(null)

            val sessionOptionsClass = Class.forName("ai.onnxruntime.OrtSession\$SessionOptions")
            val opts = sessionOptionsClass.getDeclaredConstructor().newInstance()
            val session = try {
                val createSession = envClass.getMethod(
                    "createSession",
                    String::class.java,
                    sessionOptionsClass
                )
                createSession.invoke(env, modelPath, opts)
            } finally {
                closeQuietly(opts)
            }

            ortEnv = env
            ortSession = session
            ready = true
            true to null
        } catch (t: Throwable) {
            shutdown()
            false to (t.message ?: "ONNX Runtime unavailable")
        }
    }

    fun classify(
        wordIds: IntArray,
        charIds: IntArray,
        maxWords: Int,
        maxCharsPerWord: Int
    ): FloatArray {
        val env = ortEnv ?: throw IllegalStateException("Intent classifier environment not initialized")
        val session = ortSession ?: throw IllegalStateException("Intent classifier session not initialized")

        val tensorClass = Class.forName("ai.onnxruntime.OnnxTensor")
        val envClass = Class.forName("ai.onnxruntime.OrtEnvironment")
        val createTensor = tensorClass.getMethod(
            "createTensor",
            envClass,
            LongBuffer::class.java,
            LongArray::class.java
        )

        val wordLongs = LongArray(wordIds.size) { wordIds[it].toLong() }
        val charLongs = LongArray(charIds.size) { charIds[it].toLong() }

        val wordTensor = createTensor.invoke(
            null,
            env,
            LongBuffer.wrap(wordLongs),
            longArrayOf(1L, maxWords.toLong())
        )
        val charTensor = createTensor.invoke(
            null,
            env,
            LongBuffer.wrap(charLongs),
            longArrayOf(1L, maxWords.toLong(), maxCharsPerWord.toLong())
        )

        var result: Any? = null
        try {
            val inputs = mapOf("word_ids" to wordTensor, "char_ids" to charTensor)
            val runMethod = session.javaClass.getMethod("run", Map::class.java)
            result = runMethod.invoke(session, inputs)

            val getMethod = result.javaClass.getMethod("get", Int::class.javaPrimitiveType)
            val outputTensor = getMethod.invoke(result, 0)
            val getValue = outputTensor.javaClass.getMethod("getValue")
            val raw = getValue.invoke(outputTensor)

            @Suppress("UNCHECKED_CAST")
            return when (raw) {
                is Array<*> -> (raw.firstOrNull() as? FloatArray) ?: FloatArray(0)
                is FloatArray -> raw
                else -> FloatArray(0)
            }
        } finally {
            closeQuietly(result)
            closeQuietly(wordTensor)
            closeQuietly(charTensor)
        }
    }

    @Synchronized
    fun shutdown() {
        ready = false
        closeQuietly(ortSession)
        ortSession = null
        ortEnv = null
    }

    private fun closeQuietly(resource: Any?) {
        if (resource is AutoCloseable) {
            try {
                resource.close()
            } catch (_: Throwable) {
            }
        }
    }
}
