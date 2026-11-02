package expo.modules.agenttools.appresolver

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import expo.modules.agenttools.accessibility.FastUIMatcher
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

data class AppEntry(
    val label: String,
    val packageName: String,
    val isSystemApp: Boolean,
    val normalizedLabel: String
)

data class ResolveAppResult(
    val resolved: Boolean,
    val packageName: String?,
    val label: String?,
    val matchType: String,
    val confidence: Float,
    val candidates: List<String> = emptyList()
)

object AppResolver {
    private const val TAG = "AppResolver"

    @Volatile
    private var isCacheInitialized = false
    private val appCache = mutableListOf<AppEntry>()
    private val aliasMap = mutableMapOf<String, String>()

    init {
        initCommonAliases()
    }

    private fun initCommonAliases() {
        aliasMap["whatsapp"] = "com.whatsapp"
        aliasMap["whatsapp business"] = "com.whatsapp.w4b"
        aliasMap["chrome"] = "com.android.chrome"
        aliasMap["google chrome"] = "com.android.chrome"
        aliasMap["youtube"] = "com.google.android.youtube"
        aliasMap["yt"] = "com.google.android.youtube"
        aliasMap["yt music"] = "com.google.android.apps.youtube.music"
        aliasMap["youtube music"] = "com.google.android.apps.youtube.music"
        aliasMap["music"] = "com.google.android.apps.youtube.music"
        aliasMap["maps"] = "com.google.android.apps.maps"
        aliasMap["google maps"] = "com.google.android.apps.maps"
        aliasMap["gmail"] = "com.google.android.gm"
        aliasMap["mail"] = "com.google.android.gm"
        aliasMap["telegram"] = "org.telegram.messenger"
        aliasMap["instagram"] = "com.instagram.android"
        aliasMap["insta"] = "com.instagram.android"
        aliasMap["spotify"] = "com.spotify.music"
        aliasMap["netflix"] = "com.netflix.mediaclient"
        aliasMap["chatgpt"] = "com.openai.chatgpt"
        aliasMap["grok"] = "ai.x.grok"
        aliasMap["perplexity"] = "ai.perplexity.comet"
        aliasMap["phonepe"] = "com.phonepe.app"
        aliasMap["paytm"] = "net.one97.paytm"
        aliasMap["flipkart"] = "com.flipkart.android"
        aliasMap["amazon"] = "in.amazon.mShop.android.shopping"
        aliasMap["hotstar"] = "in.startv.hotstar"
        aliasMap["disney hotstar"] = "in.startv.hotstar"
        aliasMap["edge"] = "com.microsoft.emmx"
        aliasMap["microsoft edge"] = "com.microsoft.emmx"
        aliasMap["brave"] = "com.brave.browser"
        aliasMap["brave browser"] = "com.brave.browser"
        aliasMap["facebook"] = "com.facebook.katana"
        aliasMap["fb"] = "com.facebook.katana"
        aliasMap["twitter"] = "com.twitter.android"
        aliasMap["x"] = "com.twitter.android"
        aliasMap["linkedin"] = "com.linkedin.android"
        aliasMap["wynk"] = "tv.accedo.airtel.wynk"
        aliasMap["wynk music"] = "tv.accedo.airtel.wynk"
        aliasMap["jio"] = "com.jio.myjio"
        aliasMap["my jio"] = "com.jio.myjio"
        aliasMap["myjio"] = "com.jio.myjio"
        aliasMap["camera"] = "com.android.camera"
        aliasMap["settings"] = "com.android.settings"
        aliasMap["clock"] = "com.google.android.deskclock"
        aliasMap["calculator"] = "com.google.android.calculator"
        aliasMap["messages"] = "com.google.android.apps.messaging"
        aliasMap["sms"] = "com.google.android.apps.messaging"
        aliasMap["phone"] = "com.google.android.dialer"
        aliasMap["dialer"] = "com.google.android.dialer"
        aliasMap["contacts"] = "com.google.android.contacts"
        aliasMap["photos"] = "com.google.android.apps.photos"
        aliasMap["gallery"] = "com.google.android.apps.photos"
        aliasMap["play store"] = "com.android.vending"
        aliasMap["google play"] = "com.android.vending"
        aliasMap["playstore"] = "com.android.vending"
    }

    @Synchronized
    fun ensureCache(context: Context) {
        if (isCacheInitialized && appCache.isNotEmpty()) return
        refreshCache(context)
    }

    @Synchronized
    fun refreshCache(context: Context) {
        try {
            val pm = context.packageManager
            val newCache = mutableListOf<AppEntry>()
            val seenPackages = mutableSetOf<String>()

            // Method 1: Query Launcher Activities
            val launcherIntent = Intent(Intent.ACTION_MAIN, null).apply {
                addCategory(Intent.CATEGORY_LAUNCHER)
            }
            val resolveInfos = pm.queryIntentActivities(launcherIntent, 0)
            for (info in resolveInfos) {
                val pkg = info.activityInfo.packageName
                if (seenPackages.add(pkg)) {
                    val label = info.loadLabel(pm)?.toString() ?: pkg
                    val isSystem = (info.activityInfo.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0
                    newCache.add(
                        AppEntry(
                            label = label,
                            packageName = pkg,
                            isSystemApp = isSystem,
                            normalizedLabel = normalize(label)
                        )
                    )
                }
            }

            // Method 2: Supplement with all launchable applications
            try {
                val installedApps = pm.getInstalledApplications(0)
                for (appInfo in installedApps) {
                    val pkg = appInfo.packageName
                    if (!seenPackages.contains(pkg)) {
                        if (pm.getLaunchIntentForPackage(pkg) != null) {
                            seenPackages.add(pkg)
                            val label = pm.getApplicationLabel(appInfo).toString()
                            val isSystem = (appInfo.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0
                            newCache.add(
                                AppEntry(
                                    label = label,
                                    packageName = pkg,
                                    isSystemApp = isSystem,
                                    normalizedLabel = normalize(label)
                                )
                            )
                        }
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "getInstalledApplications failed: ${e.message}")
            }

            appCache.clear()
            appCache.addAll(newCache)
            isCacheInitialized = true
            Log.i(TAG, "Cached ${appCache.size} launchable apps")
        } catch (e: Exception) {
            Log.e(TAG, "Error refreshing app cache", e)
        }
    }

    fun resolveApp(context: Context, query: String): ResolveAppResult {
        ensureCache(context)
        val cleanQuery = query.trim()
        if (cleanQuery.isEmpty()) {
            return ResolveAppResult(false, null, null, "EMPTY_QUERY", 0.0f)
        }

        val pm = context.packageManager

        // Direct package name query (e.g. "com.whatsapp" or "com.android.chrome")
        if (cleanQuery.contains(".")) {
            // First check cache
            val foundInCache = appCache.find { it.packageName.equals(cleanQuery, ignoreCase = true) }
            if (foundInCache != null) {
                return ResolveAppResult(true, foundInCache.packageName, foundInCache.label, "DIRECT_PACKAGE", 1.0f)
            }
            // Fallback direct check via PackageManager
            try {
                if (pm.getLaunchIntentForPackage(cleanQuery) != null) {
                    val appInfo = pm.getApplicationInfo(cleanQuery, 0)
                    val label = pm.getApplicationLabel(appInfo).toString()
                    return ResolveAppResult(true, cleanQuery, label, "DIRECT_PACKAGE_SYSTEM", 1.0f)
                }
            } catch (_: Exception) {}
        }

        val normQuery = normalize(cleanQuery)

        // 1. Exact Match on Label (case-insensitive)
        val exact = appCache.find { it.label.equals(cleanQuery, ignoreCase = true) }
        if (exact != null) {
            return ResolveAppResult(true, exact.packageName, exact.label, "EXACT_NAME", 1.0f)
        }

        // 2. Normalized Match
        val normalized = appCache.find { it.normalizedLabel == normQuery }
        if (normalized != null) {
            return ResolveAppResult(true, normalized.packageName, normalized.label, "NORMALIZED_NAME", 0.98f)
        }

        // 3. Known Alias Match
        val aliasTargetPkg = aliasMap[normQuery]
        if (aliasTargetPkg != null) {
            val aliasApp = appCache.find { it.packageName.equals(aliasTargetPkg, ignoreCase = true) }
            if (aliasApp != null) {
                return ResolveAppResult(true, aliasApp.packageName, aliasApp.label, "ALIAS_MATCH", 0.98f)
            }
            // Direct launch verification if installed on device
            if (pm.getLaunchIntentForPackage(aliasTargetPkg) != null) {
                return ResolveAppResult(true, aliasTargetPkg, cleanQuery, "ALIAS_DIRECT", 0.95f)
            }
        }

        // 4. Substring / Prefix Match (e.g. "chrome" in "Google Chrome", "whatsapp" in "WhatsApp Messenger")
        val substringMatches = appCache.filter {
            it.normalizedLabel.contains(normQuery) || normQuery.contains(it.normalizedLabel)
        }
        if (substringMatches.isNotEmpty()) {
            // Prioritize shortest label (most concise match)
            val best = substringMatches.minByOrNull { it.label.length } ?: substringMatches.first()
            return ResolveAppResult(true, best.packageName, best.label, "SUBSTRING_MATCH", 0.90f)
        }

        // 5. Local Fuzzy Matching (Levenshtein similarity)
        val scored = appCache.map {
            val sim = FastUIMatcher.calculateSimilarity(normQuery, it.normalizedLabel)
            it to sim
        }.filter { it.second >= 0.65f }.sortedByDescending { it.second }

        if (scored.isNotEmpty()) {
            val best = scored.first()
            if (best.second >= 0.70f) {
                return ResolveAppResult(true, best.first.packageName, best.first.label, "FUZZY_MATCH", best.second)
            }
            val topCandidates = scored.take(4).map { it.first.label }
            return ResolveAppResult(
                resolved = false,
                packageName = best.first.packageName,
                label = best.first.label,
                matchType = "AMBIGUOUS_CANDIDATES",
                confidence = best.second,
                candidates = topCandidates
            )
        }

        // 6. Final attempt: direct search in installed applications
        try {
            val allApps = pm.getInstalledApplications(0)
            for (appInfo in allApps) {
                val label = pm.getApplicationLabel(appInfo).toString()
                if (label.equals(cleanQuery, ignoreCase = true) || normalize(label) == normQuery) {
                    if (pm.getLaunchIntentForPackage(appInfo.packageName) != null) {
                        return ResolveAppResult(true, appInfo.packageName, label, "PM_FALLBACK", 0.90f)
                    }
                }
            }
        } catch (_: Exception) {}

        return ResolveAppResult(false, null, null, "NOT_FOUND", 0.0f)
    }

    fun getAllCachedAppsJson(): String {
        val array = JSONArray()
        for (app in appCache) {
            array.put(JSONObject().apply {
                put("label", app.label)
                put("packageName", app.packageName)
                put("isSystemApp", app.isSystemApp)
            })
        }
        return array.toString()
    }

    private fun normalize(str: String): String {
        return str.lowercase(Locale.ROOT)
            .replace(Regex("[^a-z0-9]"), "")
            .trim()
    }
}
