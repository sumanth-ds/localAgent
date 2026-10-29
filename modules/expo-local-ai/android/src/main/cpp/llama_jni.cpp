#include <jni.h>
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
