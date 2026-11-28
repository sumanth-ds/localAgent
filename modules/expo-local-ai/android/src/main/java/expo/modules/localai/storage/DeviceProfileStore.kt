package expo.modules.localai.storage

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import expo.modules.localai.profiler.CpuCapabilities
import expo.modules.localai.profiler.DeviceProfile
import expo.modules.localai.profiler.GpuCapabilities
import expo.modules.localai.profiler.MemoryDetector
import expo.modules.localai.profiler.NpuCapabilities
import expo.modules.localai.profiler.ThermalDetector
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject

private val Context.deviceProfileDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "local_ai_device_profile"
)

class DeviceProfileStore(private val context: Context) {
    private val profileKey = stringPreferencesKey("cached_static_device_profile_v1")

    suspend fun loadCachedProfile(): DeviceProfile? {
        return try {
            val prefs = context.deviceProfileDataStore.data.first()
            val raw = prefs[profileKey] ?: return null
            val json = JSONObject(raw)

            val cpuJson = json.getJSONObject("cpu")
            val gpuJson = json.getJSONObject("gpu")

            DeviceProfile(
                manufacturer = json.optString("manufacturer", "unknown"),
                model = json.optString("model", "unknown"),
                androidApi = json.optInt("androidApi", 0),
                cpu = CpuCapabilities(
                    supportedAbis = jsonArrayToList(cpuJson.optJSONArray("supportedAbis")),
                    coreCount = cpuJson.optInt("coreCount", -1).takeIf { it > 0 },
                    supportedFeatures = jsonArrayToList(cpuJson.optJSONArray("supportedFeatures")).toSet()
                ),
                gpu = GpuCapabilities(
                    vendor = gpuJson.optString("vendor", "unknown"),
                    renderer = gpuJson.optString("renderer", "unknown"),
                    supportedApis = jsonArrayToList(gpuJson.optJSONArray("supportedApis")).toSet(),
                    supportedExtensions = jsonArrayToList(gpuJson.optJSONArray("supportedExtensions")).toSet()
                ),
                npu = NpuCapabilities(
                    vendor = "unknown",
                    availableProviders = emptySet(),
                    supported = false
                ),
                memory = MemoryDetector.detect(context),
                thermal = ThermalDetector.detectThermal(context),
                battery = ThermalDetector.detectBattery(context),
                profiledAtMs = json.optLong("profiledAtMs", System.currentTimeMillis())
            )
        } catch (_: Throwable) {
            null
        }
    }

    suspend fun saveStaticProfile(profile: DeviceProfile) {
        val json = JSONObject().apply {
            put("manufacturer", profile.manufacturer)
            put("model", profile.model)
            put("androidApi", profile.androidApi)
            put("profiledAtMs", profile.profiledAtMs)
            put("cpu", JSONObject().apply {
                put("supportedAbis", JSONArray(profile.cpu.supportedAbis))
                put("coreCount", profile.cpu.coreCount ?: -1)
                put("supportedFeatures", JSONArray(profile.cpu.supportedFeatures.sorted()))
            })
            put("gpu", JSONObject().apply {
                put("vendor", profile.gpu.vendor)
                put("renderer", profile.gpu.renderer)
                put("supportedApis", JSONArray(profile.gpu.supportedApis.sorted()))
                put("supportedExtensions", JSONArray(profile.gpu.supportedExtensions.sorted()))
            })
        }

        context.deviceProfileDataStore.edit { prefs ->
            prefs[profileKey] = json.toString()
        }
    }

    suspend fun clear() {
        context.deviceProfileDataStore.edit { prefs ->
            prefs.remove(profileKey)
        }
    }

    private fun jsonArrayToList(array: JSONArray?): List<String> {
        if (array == null) return emptyList()
        val result = ArrayList<String>(array.length())
        for (i in 0 until array.length()) {
            val item = array.optString(i, "")
            if (item.isNotEmpty()) result.add(item)
        }
        return result
    }
}
