package expo.modules.localai.profiler

import android.os.Build
import java.io.File

data class CpuCapabilities(
    val supportedAbis: List<String>,
    val coreCount: Int?,
    val supportedFeatures: Set<String>
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "supportedAbis" to supportedAbis,
        "coreCount" to coreCount,
        "supportedFeatures" to supportedFeatures.sorted()
    )
}

object CpuDetector {
    private val KNOWN_FEATURES = setOf(
        "neon", "asimd", "fp16", "fphp", "asimdhp",
        "dotprod", "asimddp", "i8mm", "sve", "sve2", "bf16"
    )

    fun detect(cpuInfoText: String? = readProcCpuInfo()): CpuCapabilities {
        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val cores = Runtime.getRuntime().availableProcessors().takeIf { it > 0 }
        val features = parseCpuFeatures(cpuInfoText)
        return CpuCapabilities(
            supportedAbis = abis,
            coreCount = cores,
            supportedFeatures = features
        )
    }

    internal fun parseCpuFeatures(cpuInfoText: String?): Set<String> {
        if (cpuInfoText.isNullOrBlank()) return emptySet()
        val found = mutableSetOf<String>()
        cpuInfoText.lineSequence().forEach { line ->
            val trimmed = line.trim()
            if (trimmed.startsWith("Features", ignoreCase = true)) {
                val colonIdx = trimmed.indexOf(':')
                if (colonIdx >= 0) {
                    val tokens = trimmed.substring(colonIdx + 1)
                        .trim()
                        .split(Regex("\\s+"))
                    for (token in tokens) {
                        val lower = token.lowercase()
                        if (lower in KNOWN_FEATURES) {
                            found.add(lower)
                        }
                    }
                }
            }
        }
        return found
    }

    private fun readProcCpuInfo(): String? {
        return try {
            val file = File("/proc/cpuinfo")
            if (file.canRead()) file.readText() else null
        } catch (_: SecurityException) {
            null
        } catch (_: Exception) {
            null
        }
    }
}
