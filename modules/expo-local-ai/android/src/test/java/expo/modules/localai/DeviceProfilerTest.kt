package expo.modules.localai

import expo.modules.localai.profiler.CpuDetector
import expo.modules.localai.profiler.ThermalDetector
import expo.modules.localai.profiler.ThermalStatus
import android.os.PowerManager
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DeviceProfilerTest {
    @Test
    fun `parseCpuFeatures extracts known ARM vector extensions`() {
        val sampleCpuInfo = """
            processor       : 0
            BogoMIPS        : 38.40
            Features        : fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics fphp asimdhp cpuid asimdrdm jscvt fcma lrcpc dcpop sha3 sm3 sm4 asimddp sha512 sve asimdfhm dit uscat ilrcpc flagm sb paca pacg dcpodp sve2 i8mm bf16
            CPU implementer : 0x41
        """.trimIndent()

        val features = CpuDetector.parseCpuFeatures(sampleCpuInfo)
        assertTrue(features.contains("asimd"))
        assertTrue(features.contains("fphp"))
        assertTrue(features.contains("asimddp"))
        assertTrue(features.contains("i8mm"))
        assertTrue(features.contains("sve2"))
        assertTrue(features.contains("bf16"))
    }

    @Test
    fun `parseCpuFeatures returns empty set when cpuinfo is null or blank`() {
        assertTrue(CpuDetector.parseCpuFeatures(null).isEmpty())
        assertTrue(CpuDetector.parseCpuFeatures("   ").isEmpty())
    }

    @Test
    fun `mapAndroidThermalStatus maps PowerManager constants accurately`() {
        assertEquals(ThermalStatus.NORMAL, ThermalDetector.mapAndroidThermalStatus(PowerManager.THERMAL_STATUS_NONE))
        assertEquals(ThermalStatus.LIGHT, ThermalDetector.mapAndroidThermalStatus(PowerManager.THERMAL_STATUS_LIGHT))
        assertEquals(ThermalStatus.MODERATE, ThermalDetector.mapAndroidThermalStatus(PowerManager.THERMAL_STATUS_MODERATE))
        assertEquals(ThermalStatus.SEVERE, ThermalDetector.mapAndroidThermalStatus(PowerManager.THERMAL_STATUS_SEVERE))
        assertEquals(ThermalStatus.CRITICAL, ThermalDetector.mapAndroidThermalStatus(PowerManager.THERMAL_STATUS_CRITICAL))
        assertEquals(ThermalStatus.UNKNOWN, ThermalDetector.mapAndroidThermalStatus(-999))
    }
}
