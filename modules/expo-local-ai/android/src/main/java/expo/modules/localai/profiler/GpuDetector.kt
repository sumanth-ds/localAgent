package expo.modules.localai.profiler

import android.content.Context
import android.content.pm.PackageManager
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES20

data class GpuCapabilities(
    val vendor: String,
    val renderer: String,
    val supportedApis: Set<String>,
    val supportedExtensions: Set<String>
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "vendor" to vendor,
        "renderer" to renderer,
        "supportedApis" to supportedApis.sorted(),
        "supportedExtensions" to supportedExtensions.sorted()
    )
}

object GpuDetector {
    fun detect(context: Context): GpuCapabilities {
        val apis = mutableSetOf<String>()
        val pm = context.packageManager
        if (pm.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL)) {
            apis.add("Vulkan")
        }

        var vendor = "unknown"
        var renderer = "unknown"
        val extensions = mutableSetOf<String>()

        var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
        var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
        var surface: EGLSurface = EGL14.EGL_NO_SURFACE

        try {
            display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            if (display != EGL14.EGL_NO_DISPLAY) {
                val version = IntArray(2)
                if (EGL14.eglInitialize(display, version, 0, version, 1)) {
                    apis.add("EGL")
                    val configAttribs = intArrayOf(
                        EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                        EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT,
                        EGL14.EGL_NONE
                    )
                    val configs = arrayOfNulls<EGLConfig>(1)
                    val numConfigs = IntArray(1)
                    if (EGL14.eglChooseConfig(display, configAttribs, 0, configs, 0, 1, numConfigs, 0) && numConfigs[0] > 0) {
                        val ctxAttribs = intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE)
                        eglContext = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT, ctxAttribs, 0)
                        val surfAttribs = intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE)
                        surface = EGL14.eglCreatePbufferSurface(display, configs[0], surfAttribs, 0)
                        if (eglContext != EGL14.EGL_NO_CONTEXT && surface != EGL14.EGL_NO_SURFACE) {
                            if (EGL14.eglMakeCurrent(display, surface, surface, eglContext)) {
                                apis.add("OpenGL ES 2.0+")
                                vendor = GLES20.glGetString(GLES20.GL_VENDOR)?.takeIf { it.isNotBlank() } ?: "unknown"
                                renderer = GLES20.glGetString(GLES20.GL_RENDERER)?.takeIf { it.isNotBlank() } ?: "unknown"
                                val extRaw = GLES20.glGetString(GLES20.GL_EXTENSIONS).orEmpty()
                                if (extRaw.isNotBlank()) {
                                    extRaw.split(Regex("\\s+"))
                                        .filter { it.isNotBlank() }
                                        .take(64)
                                        .forEach { extensions.add(it) }
                                }
                            }
                        }
                    }
                }
            }
        } catch (_: Throwable) {
            // Preserve "unknown" when EGL/GLES probing is unavailable (e.g., headless JVM tests)
        } finally {
            try {
                if (display != EGL14.EGL_NO_DISPLAY) {
                    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
                    if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, surface)
                    if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, eglContext)
                    EGL14.eglTerminate(display)
                }
            } catch (_: Throwable) {
            }
        }

        return GpuCapabilities(
            vendor = vendor,
            renderer = renderer,
            supportedApis = apis,
            supportedExtensions = extensions
        )
    }
}
