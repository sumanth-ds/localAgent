package com.localagent.voice.runtime.capabilities

/**
 * Execution backends supported by on-device model runtimes.
 */
enum class ExecutionBackend {
    CPU,
    GPU,
    NNAPI
}

/**
 * Comprehensive snapshot of on-device hardware capabilities and system resource constraints.
 */
data class DeviceCapabilityProfile(
    val sdkInt: Int,
    val abiList: List<String>,
    val totalMemoryBytes: Long,
    val memoryClassMb: Int,
    val lowRamDevice: Boolean,
    val cpuCoreCount: Int,
    val supportedExecutionBackends: Set<ExecutionBackend>,
    val audioInputSupported: Boolean,
    val thermalStatus: Int,
    val batterySaverEnabled: Boolean
) {
    val totalMemoryMb: Long
        get() = totalMemoryBytes / (1024 * 1024)

    val isHighPerformanceDevice: Boolean
        get() = totalMemoryMb >= 8000 && cpuCoreCount >= 8 && !lowRamDevice

    val isLowMemoryDevice: Boolean
        get() = totalMemoryMb < 4000 || lowRamDevice
}
