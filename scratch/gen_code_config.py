# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_file(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Created: {rel_path} ({len(content)} bytes)")

# 1. package.json
write_file("package.json", """{
  "name": "local-private-ai-voice-agent",
  "version": "1.0.0",
  "description": "Local-first, offline-default private AI voice assistant for Android with Expo SDK 58",
  "main": "index.js",
  "scripts": {
    "start": "expo start",
    "android": "expo run:android",
    "build:dev": "eas build --profile development --platform android",
    "build:preview": "eas build --profile preview --platform android",
    "build:prod": "eas build --profile production --platform android",
    "lint": "eslint . --ext .js,.jsx,.ts,.tsx",
    "test": "jest"
  },
  "dependencies": {
    "expo": "^58.0.5",
    "expo-constants": "~17.0.0",
    "expo-dev-client": "~5.0.0",
    "expo-haptics": "~14.0.0",
    "expo-status-bar": "~2.0.0",
    "lucide-react-native": "^0.395.0",
    "react": "18.3.1",
    "react-native": "0.76.0",
    "react-native-safe-area-context": "4.12.0",
    "react-native-screens": "~4.0.0",
    "react-native-svg": "15.8.0",
    "zod": "^3.23.8",
    "zustand": "^4.5.2"
  },
  "devDependencies": {
    "@babel/core": "^7.20.0",
    "@expo/config-plugins": "~9.0.0",
    "@types/react": "~18.3.12",
    "typescript": "^5.3.3"
  },
  "private": true
}
""")

# 2. app.json
write_file("app.json", """{
  "expo": {
    "name": "Local Private AI Voice Agent",
    "slug": "local-private-ai-agent",
    "version": "1.0.0",
    "orientation": "portrait",
    "icon": "./assets/icon.png",
    "userInterfaceStyle": "dark",
    "newArchEnabled": true,
    "splash": {
      "image": "./assets/splash.png",
      "resizeMode": "contain",
      "backgroundColor": "#0D0E12"
    },
    "android": {
      "package": "com.localagent",
      "adaptiveIcon": {
        "foregroundImage": "./assets/adaptive-icon.png",
        "backgroundColor": "#0D0E12"
      },
      "permissions": [
        "android.permission.RECORD_AUDIO",
        "android.permission.FOREGROUND_SERVICE",
        "android.permission.FOREGROUND_SERVICE_MICROPHONE",
        "android.permission.WAKE_LOCK",
        "android.permission.SCHEDULE_EXACT_ALARM",
        "android.permission.READ_CALENDAR",
        "android.permission.WRITE_CALENDAR"
      ]
    },
    "plugins": [
      "expo-dev-client",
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
""")

# 3. eas.json
write_file("eas.json", """{
  "cli": {
    "version": ">= 12.0.0"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "android": {
        "gradleCommand": ":app:assembleDebug"
      }
    },
    "preview": {
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    },
    "production": {
      "android": {
        "buildType": "app-bundle"
      }
    }
  },
  "submit": {
    "production": {}
  }
}
""")

# 4. tsconfig.json
write_file("tsconfig.json", """{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    }
  }
}
""")

# 5. babel.config.js
write_file("babel.config.js", """module.exports = function(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
""")

# 6. metro.config.js
write_file("metro.config.js", """const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Add gguf and onnx to asset extensions
config.resolver.assetExts.push('gguf', 'onnx', 'bin', 'wav');

module.exports = config;
""")

# 7. index.js
write_file("index.js", """import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
""")

# 8. plugins/withVoiceAgentService.js
write_file("plugins/withVoiceAgentService.js", """const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withVoiceAgentService(config) {
  return withAndroidManifest(config, async (config) => {
    const manifest = config.modResults.manifest;
    const application = manifest.application[0];
    
    application.service = application.service || [];
    
    // Register persistent VoiceForegroundService
    const serviceName = 'expo.modules.voiceservice.VoiceForegroundService';
    const exists = application.service.some(s => s.$['android:name'] === serviceName);
    
    if (!exists) {
      application.service.push({
        $: {
          'android:name': serviceName,
          'android:foregroundServiceType': 'microphone',
          'android:exported': 'false',
        },
      });
    }

    return config;
  });
};
""")

# 9. plugins/withLlamaCpp.js
write_file("plugins/withLlamaCpp.js", """const { withAppBuildGradle } = require('@expo/config-plugins');

module.exports = function withLlamaCpp(config) {
  return withAppBuildGradle(config, (config) => {
    const buildGradle = config.modResults.contents;
    
    // Ensure ndk filters include arm64-v8a
    if (!buildGradle.includes('abiFilters "arm64-v8a"')) {
      const ndkBlock = `
        ndk {
            abiFilters "arm64-v8a"
        }
      `;
      config.modResults.contents = buildGradle.replace(
        /defaultConfig\\s*\\{/,
        `defaultConfig {\\n${ndkBlock}`
      );
    }
    
    return config;
  });
};
""")

print("Project configs generated.")
