package expo.modules.localai.profiler

import android.content.Context
import android.os.Build

data class NpuCapabilities(
    val vendor: String,
    val availableProviders: Set<String>,
    val supported: Boolean
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "vendor" to vendor,
        "availableProviders" to availableProviders.sorted(),
        "supported" to supported
    )
}

data class DeviceProfile(
    val manufacturer: String,
    val model: String,
    val androidApi: Int,
    val cpu: CpuCapabilities,
    val gpu: GpuCapabilities,
    val npu: NpuCapabilities,
    val memory: MemoryCapabilities,
    val thermal: ThermalCapabilities,
    val battery: BatteryCapabilities,
    val profiledAtMs: Long
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "manufacturer" to manufacturer,
        "model" to model,
        "androidApi" to androidApi,
        "cpu" to cpu.toMap(),
        "gpu" to gpu.toMap(),
        "npu" to npu.toMap(),
        "memory" to memory.toMap(),
        "thermal" to thermal.toMap(),
        "battery" to battery.toMap(),
        "profiledAtMs" to profiledAtMs
    )
}

object DeviceProfiler {
    fun profile(context: Context): DeviceProfile {
        val manufacturer = Build.MANUFACTURER?.takeIf { it.isNotBlank() } ?: "unknown"
        val model = Build.MODEL?.takeIf { it.isNotBlank() } ?: "unknown"

        // NPU is never inferred from chipset names. It stays unknown/unsupported until a runtime
        // provider is explicitly discovered and validated.
        val npu = NpuCapabilities(
            vendor = "unknown",
            availableProviders = emptySet(),
            supported = false
        )

        return DeviceProfile(
            manufacturer = manufacturer,
            model = model,
            androidApi = Build.VERSION.SDK_INT,
            cpu = CpuDetector.detect(),
            gpu = GpuDetector.detect(context),
            npu = npu,
            memory = MemoryDetector.detect(context),
            thermal = ThermalDetector.detectThermal(context),
            battery = ThermalDetector.detectBattery(context),
            profiledAtMs = System.currentTimeMillis()
        )
    }
}
