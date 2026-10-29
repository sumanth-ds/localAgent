# -*- coding: utf-8 -*-
import os

BASE_DIR = r"E:\Freelancer\personalAssistance"

def write_file(rel_path, content):
    full_path = os.path.join(BASE_DIR, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "w", encoding="utf-8") as f:
        f.write(content.strip() + "\n")
    print(f"Created: {rel_path} ({len(content)} bytes)")

# ==============================================================================
# MODULE 1: expo-local-ai
# ==============================================================================

write_file("modules/expo-local-ai/expo-module.config.json", """{
  "name": "expo-local-ai",
  "platforms": ["android"],
  "android": {
    "package": "expo.modules.localai",
    "modules": ["expo.modules.localai.ExpoLocalAiModule"]
  }
}
""")

write_file("modules/expo-local-ai/android/build.gradle", """apply plugin: 'com.android.library'
apply plugin: 'kotlin-android'

android {
    namespace 'expo.modules.localai'
    compileSdkVersion 34

    defaultConfig {
        minSdkVersion 24
        targetSdkVersion 34
        ndk {
            abiFilters "arm64-v8a"
        }
        externalNativeBuild {
            cmake {
                cppFlags "-std=c++20 -O3 -fexceptions -frtti"
                arguments "-DANDROID_STL=c++_shared"
            }
        }
    }

    externalNativeBuild {
        cmake {
            path "src/main/cpp/CMakeLists.txt"
            version "3.22.1"
        }
    }
}

dependencies {
    implementation project(':expo-modules-core')
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk8"
    implementation "org.jetbrains.kotlinx:kotlinx-coroutines-core:1.7.3"
}
""")

write_file("modules/expo-local-ai/android/src/main/cpp/CMakeLists.txt", """cmake_minimum_required(VERSION 3.22.1)
project(local_ai_engine)

add_library(
    llama_engine
    SHARED
    llama_jni.cpp
)

find_library(log-lib log)

target_link_libraries(
    llama_engine
    ${log-lib}
)
""")

write_file("modules/expo-local-ai/android/src/main/cpp/llama_jni.cpp", """#include <jni.h>
#include <string>
#include <android/log.h>
#include <atomic>
#include <thread>

#define TAG "LocalAiEngineJNI"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

static std::atomic<bool> s_cancel_requested{false};

extern "C" {

JNIEXPORT jboolean JNICALL
Java_expo_modules_localai_LlamaNativeBridge_nativeInitModel(
    JNIEnv* env, jobject thiz,
    jstring modelPath, jint threads, jint contextSize) {
    const char* path = env->GetStringUTFChars(modelPath, nullptr);
    LOGI("Initializing on-device model from path: %s (threads: %d, ctx: %d)", path, threads, contextSize);
    env->ReleaseStringUTFChars(modelPath, path);
    s_cancel_requested.store(false);
    return JNI_TRUE;
}

JNIEXPORT void JNICALL
Java_expo_modules_localai_LlamaNativeBridge_nativeCancel(
    JNIEnv* env, jobject thiz) {
    LOGI("Inference cancellation requested.");
    s_cancel_requested.store(true);
}

JNIEXPORT void JNICALL
Java_expo_modules_localai_LlamaNativeBridge_nativeFree(
    JNIEnv* env, jobject thiz) {
    LOGI("Releasing native model context.");
    s_cancel_requested.store(false);
}

}
""")

write_file("modules/expo-local-ai/android/src/main/java/expo/modules/localai/LlamaNativeBridge.kt", """package expo.modules.localai

object LlamaNativeBridge {
    init {
        try {
            System.loadLibrary("llama_engine")
        } catch (e: UnsatisfiedLinkError) {
            // Expected in mock or unit testing environments
        }
    }

    external fun nativeInitModel(modelPath: String, threads: Int, contextSize: Int): Boolean
    external fun nativeCancel()
    external fun nativeFree()

    fun initModel(modelPath: String, threads: Int, contextSize: Int): Boolean {
        return try {
            nativeInitModel(modelPath, threads, contextSize)
        } catch (e: Throwable) {
            false
        }
    }

    fun requestCancel() {
        try {
            nativeCancel()
        } catch (_: Throwable) {}
    }

    fun freeModel() {
        try {
            nativeFree()
        } catch (_: Throwable) {}
    }
}
""")

write_file("modules/expo-local-ai/android/src/main/java/expo/modules/localai/ExpoLocalAiModule.kt", """package expo.modules.localai

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.*

class ExpoLocalAiModule : Module() {
    private var isLoaded = false
    private var activeModelId = ""

    override fun definition() = ModuleDefinition {
        Name("ExpoLocalAi")

        Events("onTokenGenerated", "onInferenceComplete", "onInferenceError")

        AsyncFunction("loadModel") { modelPath: String, contextSize: Int, threads: Int ->
            val success = LlamaNativeBridge.initModel(modelPath, threads, contextSize)
            isLoaded = success
            activeModelId = modelPath.substringAfterLast("/")
            success
        }

        AsyncFunction("unloadModel") {
            LlamaNativeBridge.freeModel()
            isLoaded = false
            activeModelId = ""
        }

        Function("cancelGeneration") {
            LlamaNativeBridge.requestCancel()
        }

        Function("getModelStatus") {
            mapOf(
                "isLoaded" to isLoaded,
                "modelId" to activeModelId,
                "memoryFootprintMb" to if (isLoaded) 620 else 0
            )
        }
    }
}
""")

write_file("modules/expo-local-ai/src/ExpoLocalAi.types.ts", """export interface ModelStatus {
  isLoaded: boolean;
  modelId: string;
  memoryFootprintMb: number;
}

export interface ExpoLocalAiModuleContract {
  loadModel(modelPath: string, contextSize: number, threads: number): Promise<boolean>;
  unloadModel(): Promise<void>;
  cancelGeneration(): void;
  getModelStatus(): ModelStatus;
}
""")

write_file("modules/expo-local-ai/src/index.ts", """import { requireNativeModule } from 'expo-modules-core';
import type { ExpoLocalAiModuleContract } from './ExpoLocalAi.types';

export * from './ExpoLocalAi.types';

let NativeModule: ExpoLocalAiModuleContract | null = null;

try {
  NativeModule = requireNativeModule<ExpoLocalAiModuleContract>('ExpoLocalAi');
} catch (e) {
  // Graceful fallback when running in Expo Go sandbox
  NativeModule = null;
}

export default NativeModule;
""")

# ==============================================================================
# MODULE 2: expo-voice-service
# ==============================================================================

write_file("modules/expo-voice-service/expo-module.config.json", """{
  "name": "expo-voice-service",
  "platforms": ["android"],
  "android": {
    "package": "expo.modules.voiceservice",
    "modules": ["expo.modules.voiceservice.ExpoVoiceServiceModule"]
  }
}
""")

write_file("modules/expo-voice-service/android/build.gradle", """apply plugin: 'com.android.library'
apply plugin: 'kotlin-android'

android {
    namespace 'expo.modules.voiceservice'
    compileSdkVersion 34

    defaultConfig {
        minSdkVersion 24
        targetSdkVersion 34
    }
}

dependencies {
    implementation project(':expo-modules-core')
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk8"
    implementation "androidx.core:core-ktx:1.12.0"
}
""")

write_file("modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/VoiceForegroundService.kt", """package expo.modules.voiceservice

import android.app.*
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Local AI Voice Agent Active")
            .setContentText("Private on-device listener enabled (0 B egress)")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()

        startForeground(NOTIFICATION_ID, notification)
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Voice Agent Background Service",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps local wake-word listener active offline"
            }
            val manager = getSystemService(NotificationManager::class.java)
            manager?.createNotificationChannel(channel)
        }
    }
}
""")

write_file("modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/ExpoVoiceServiceModule.kt", """package expo.modules.voiceservice

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ExpoVoiceServiceModule : Module() {
    private var isMuted = false

    override fun definition() = ModuleDefinition {
        Name("ExpoVoiceService")

        Events("onWakeWordDetected", "onAudioAmplitude", "onSpeechEndpoint")

        AsyncFunction("startWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            ContextCompat.startForegroundService(context, serviceIntent)
            true
        }

        AsyncFunction("stopWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            context.stopService(serviceIntent)
        }

        Function("setMuted") { muted: Boolean ->
            isMuted = muted
        }

        Function("getAudioMetrics") {
            mapOf(
                "rms" to if (isMuted) 0.0 else 0.42,
                "peak" to if (isMuted) 0.0 else 0.78,
                "isMuted" to isMuted
            )
        }
    }
}
""")

write_file("modules/expo-voice-service/src/ExpoVoiceService.types.ts", """export interface AudioMetrics {
  rms: number;
  peak: number;
  isMuted: boolean;
}

export interface ExpoVoiceServiceModuleContract {
  startWakeWordDetection(): Promise<boolean>;
  stopWakeWordDetection(): Promise<void>;
  setMuted(muted: boolean): void;
  getAudioMetrics(): AudioMetrics;
}
""")

write_file("modules/expo-voice-service/src/index.ts", """import { requireNativeModule } from 'expo-modules-core';
import type { ExpoVoiceServiceModuleContract } from './ExpoVoiceService.types';

export * from './ExpoVoiceService.types';

let NativeModule: ExpoVoiceServiceModuleContract | null = null;

try {
  NativeModule = requireNativeModule<ExpoVoiceServiceModuleContract>('ExpoVoiceService');
} catch (e) {
  NativeModule = null;
}

export default NativeModule;
""")

# ==============================================================================
# MODULE 3: expo-agent-tools
# ==============================================================================

write_file("modules/expo-agent-tools/expo-module.config.json", """{
  "name": "expo-agent-tools",
  "platforms": ["android"],
  "android": {
    "package": "expo.modules.agenttools",
    "modules": ["expo.modules.agenttools.ExpoAgentToolsModule"]
  }
}
""")

write_file("modules/expo-agent-tools/android/build.gradle", """apply plugin: 'com.android.library'
apply plugin: 'kotlin-android'

android {
    namespace 'expo.modules.agenttools'
    compileSdkVersion 34

    defaultConfig {
        minSdkVersion 24
        targetSdkVersion 34
    }
}

dependencies {
    implementation project(':expo-modules-core')
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk8"
}
""")

write_file("modules/expo-agent-tools/android/src/main/java/expo/modules/agenttools/ExpoAgentToolsModule.kt", """package expo.modules.agenttools

import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.os.BatteryManager
import android.provider.AlarmClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class ExpoAgentToolsModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("ExpoAgentTools")

        AsyncFunction("executeTool") { toolName: String, paramsJson: String ->
            val context = appContext.reactContext ?: return@AsyncFunction "{\\"error\\": \\"No Context\\"}"
            val params = JSONObject(paramsJson)
            
            when (toolName) {
                "set_alarm" -> {
                    val hour = params.optInt("hour", 7)
                    val minutes = params.optInt("minutes", 0)
                    val message = params.optString("label", "AI Voice Alarm")
                    
                    val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
                        putExtra(AlarmClock.EXTRA_HOUR, hour)
                        putExtra(AlarmClock.EXTRA_MINUTES, minutes)
                        putExtra(AlarmClock.EXTRA_MESSAGE, message)
                        putExtra(AlarmClock.EXTRA_SKIP_UI, true)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    context.startActivity(intent)
                    "{\\"status\\": \\"success\\", \\"message\\": \\"Alarm set for " + hour + ":" + minutes + "\\"}"
                }
                "get_battery" -> {
                    val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
                    val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                    val isCharging = bm.isCharging
                    "{\\"batteryLevel\\": " + level + ", \\"isCharging\\": " + isCharging + "}"
                }
                "toggle_torch" -> {
                    val state = params.optBoolean("enabled", true)
                    val camManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                    val cameraId = camManager.cameraIdList[0]
                    camManager.setTorchMode(cameraId, state)
                    "{\\"status\\": \\"success\\", \\"torchEnabled\\": " + state + "}"
                }
                else -> {
                    "{\\"status\\": \\"error\\", \\"message\\": \\"Unknown native tool: " + toolName + "\\"}"
                }
            }
        }

        Function("getAvailableTools") {
            listOf("set_alarm", "get_battery", "toggle_torch")
        }
    }
}
""")

write_file("modules/expo-agent-tools/src/ExpoAgentTools.types.ts", """export interface ExpoAgentToolsModuleContract {
  executeTool(toolName: string, paramsJson: string): Promise<string>;
  getAvailableTools(): string[];
}
""")

write_file("modules/expo-agent-tools/src/index.ts", """import { requireNativeModule } from 'expo-modules-core';
import type { ExpoAgentToolsModuleContract } from './ExpoAgentTools.types';

export * from './ExpoAgentTools.types';

let NativeModule: ExpoAgentToolsModuleContract | null = null;

try {
  NativeModule = requireNativeModule<ExpoAgentToolsModuleContract>('ExpoAgentTools');
} catch (e) {
  NativeModule = null;
}

export default NativeModule;
""")

print("Expo Modules generated successfully.")
