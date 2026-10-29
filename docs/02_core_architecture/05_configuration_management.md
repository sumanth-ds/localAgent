# Configuration Management Architecture

**Document ID:** DOC-ARCH-005  
**Version:** 1.0.0  
**Status:** Approved / Engineering Baseline  
**Date:** 2026-10-29  
**Author:** Platform Systems Engineer  
**Classification:** Configuration Specification  
**Framework:** Expo SDK 58 (`app.json` + Runtime Config)  

---

## Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-10-29 | Platform Architecture Group | Hierarchical config schema, Expo app.json plugins, and runtime thermal overrides. |

---

## 1. Expo Config Plugins Integration (`app.json`)

Expo SDK 58 leverages `app.json` config plugins to configure native Android manifests without manual `android/` directory hacking:

```json
{
  "expo": {
    "name": "LocalPrivateAIAgent",
    "slug": "local-private-ai-agent",
    "version": "1.0.0",
    "sdkVersion": "58.0.0",
    "platforms": ["android"],
    "plugins": [
      [
        "./plugins/withVoiceAgentService",
        {
          "foregroundServiceType": "microphone",
          "enableWakeLock": true
        }
      ],
      [
        "./plugins/withLlamaCpp",
        {
          "enableVulkan": true,
          "enableOpenCL": true
        }
      ]
    ]
  }
}
```

---

## 2. 4-Tier Precedence Hierarchy

$$\text{Resolved Config} = \text{Static Defaults} \triangleleft \text{Hardware Profile} \triangleleft \text{User Preferences} \triangleleft \text{Thermal Overrides}$$
