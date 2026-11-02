package expo.modules.voiceservice

/**
 * Centralized configuration, status enumerations, and diagnostic telemetry
 * for the Always-On Voice & Wake Word engine.
 */

enum class NoiseProfile {
    QUIET,
    NORMAL,
    NOISY,
    VERY_NOISY
}

enum class EnergyLevel {
    NORMAL,
    LOW_ENERGY,
    VERY_LOW_ENERGY
}

enum class AudioHealthState {
    MIC_OK,
    AUDIO_PIPELINE_OK,
    VAD_OK,
    KWS_OK,
    VERIFIER_OK,
    UNHEALTHY
}

enum class VoiceEngineState {
    IDLE,
    ALWAYS_ON,
    WAKE_CANDIDATE,
    VERIFYING,
    AWAKE,
    LISTENING,
    PROCESSING,
    RESPONDING,
    COOLDOWN
}

data class WakeConfig(
    val enabled: Boolean = true,
    val wakePhrase: String = "hey agent",
    val sampleRate: Int = 16_000,
    val frameSize: Int = 320, // 20ms at 16kHz
    val hopSize: Int = 160,   // 10ms at 16kHz
    val windowSize: Int = 24_000, // 1.5s sliding window
    val overlapSamples: Int = 8_000, // 0.5s overlap
    val kwsThreshold: Float = 0.015f,
    val kwsScore: Float = 2.5f,
    val vadThreshold: Float = 0.35f,
    val verifierThreshold: Float = 0.65f,
    val noiseProfile: NoiseProfile = NoiseProfile.NORMAL,
    val lowVoiceMode: Boolean = true,
    val cooldownMs: Long = 2_000L,
    val candidateTimeoutMs: Long = 1_200L,
    val maxDetectionLatencyMs: Long = 800L
)

data class WakeDiagnosticTelemetry(
    val timestampMs: Long,
    val noiseProfile: String,
    val energyLevel: String,
    val vadScore: Float,
    val kwsScore: Float,
    val verifierResult: Boolean,
    val verifierConfidence: Float,
    val detectionLatencyMs: Long,
    val deviceModel: String,
    val backend: String,
    val healthState: String,
    val errorState: String? = null
)
