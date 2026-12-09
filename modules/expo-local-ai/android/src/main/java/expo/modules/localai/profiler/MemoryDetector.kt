package expo.modules.localai.profiler

import android.app.ActivityManager
import android.content.Context

data class MemoryCapabilities(
    val totalMemoryBytes: Long?,
    val availableMemoryBytes: Long?,
    val lowMemoryDevice: Boolean,
    val thresholdBytes: Long?
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "totalMemoryBytes" to totalMemoryBytes,
        "availableMemoryBytes" to availableMemoryBytes,
        "lowMemoryDevice" to lowMemoryDevice,
        "thresholdBytes" to thresholdBytes
    )
}

object MemoryDetector {
    fun detect(context: Context): MemoryCapabilities {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            ?: return MemoryCapabilities(
                totalMemoryBytes = null,
                availableMemoryBytes = null,
                lowMemoryDevice = false,
                thresholdBytes = null
            )

        val memInfo = ActivityManager.MemoryInfo()
        am.getMemoryInfo(memInfo)

        return MemoryCapabilities(
            totalMemoryBytes = memInfo.totalMem.takeIf { it > 0L },
            availableMemoryBytes = memInfo.availMem.takeIf { it > 0L },
            lowMemoryDevice = am.isLowRamDevice || memInfo.lowMemory,
            thresholdBytes = memInfo.threshold.takeIf { it > 0L }
        )
    }
}
