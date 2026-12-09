# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# PDFBox references this optional JPEG2000 decoder; PDFs using that filter will
# return a readable extraction error when the decoder is unavailable.
-dontwarn com.gemalto.jp2.JP2Decoder

# Add any project specific keep options here:
-keep class com.k2fsa.sherpa.onnx.** { *; }
-keep class com.sherpaonnx.** { *; }
-keep class ai.onnxruntime.** { *; }

# AndroidX WorkManager & Startup
-keep class androidx.work.** { *; }
-keep class androidx.startup.** { *; }
-keep class * extends androidx.work.Worker { *; }
-keep class * extends androidx.work.ListenableWorker { *; }
-dontwarn androidx.work.**

# Expo Modules & React Native
-keep class expo.modules.** { *; }
-keep class expo.modules.apkupdater.** { *; }
-keepclassmembers class expo.modules.apkupdater.** { *; }
-keep class com.facebook.react.** { *; }

# Strip verbose and debug logging in production release builds to prevent credential and PII leaks
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
}

# Preserve Biometric and Security managers
-keep class androidx.biometric.** { *; }
-keep class expo.modules.agenttools.BiometricSecurityManager { *; }
-keep class expo.modules.agenttools.security.** { *; }

# Preserve LiteRT-LM JNI and native callback interfaces
-keep class com.google.ai.edge.litertlm.** { *; }
-keepclassmembers class com.google.ai.edge.litertlm.** { *; }
-dontwarn com.google.ai.edge.litertlm.**
-keep class kotlinx.coroutines.channels.** { *; }
-keepclassmembers class kotlinx.coroutines.channels.** { *; }

