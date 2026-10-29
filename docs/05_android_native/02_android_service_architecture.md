# Android Service Architecture Specification

**Document ID:** DOC-NAT-002  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Android Platform Engineering Group  
**Classification:** Core Service Specification  
**Framework:** Expo SDK 58 | Expo Config Plugin (`withVoiceAgentService`)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Android Platform Group | Foreground service lifecycle, sticky notification design, and Expo Config Plugin injection. |

---

## 1. Foreground Service Implementation

```kotlin
class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001
        const val ACTION_STOP_LISTENING = "com.localagent.action.STOP_LISTENING"
        const val ACTION_MUTE_MIC = "com.localagent.action.MUTE_MIC"
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = buildPersistentNotification()
        startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
        return START_STICKY
    }
}
```

---

## 2. Expo Config Plugin Manifest Injection (`plugins/withVoiceAgentService.js`)

```javascript
const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withVoiceAgentService(config) {
  return withAndroidManifest(config, async (config) => {
    const mainApplication = config.modResults.manifest.application[0];
    mainApplication.service = mainApplication.service || [];
    mainApplication.service.push({
      $: {
        'android:name': 'com.localagent.voice.VoiceForegroundService',
        'android:foregroundServiceType': 'microphone',
        'android:exported': 'false',
      },
    });
    return config;
  });
};
```
