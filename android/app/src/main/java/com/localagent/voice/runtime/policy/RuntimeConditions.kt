package com.localagent.voice.runtime.policy

/**
 * Dynamic runtime conditions representing current device resource constraints.
 */
data class RuntimeConditions(
    val availableMemoryBytes: Long,
    val thermalStatus: Int,
    val batterySaverEnabled: Boolean,
    val activeSessionCount: Int,
    val currentModelSet: Set<String>,
    val offlineModeRequired: Boolean = true
) {
    val availableMemoryMb: Long
        get() = availableMemoryBytes / (1024 * 1024)

    val isSevereThermal: Boolean
        get() = thermalStatus >= 3 // Thermal status severe/critical
}
