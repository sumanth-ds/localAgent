package expo.modules.agenttools.accessibility

import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Build
import android.util.Base64
import android.util.Log
import android.view.Display
import androidx.annotation.RequiresApi
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.ByteArrayOutputStream
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine

object UIVisionFallback {
    private const val TAG = "UIVisionFallback"
    private val recognizer by lazy {
        TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    }

    data class VisionDetectionResult(
        val found: Boolean,
        val text: String,
        val bounds: Rect?,
        val confidence: Float
    )

    suspend fun findAndClickTextViaVision(targetText: String): Boolean {
        val service = AgentAccessibilityService.instance ?: return false
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            Log.w(TAG, "takeScreenshot API requires Android 11 (API 30)+")
            return false
        }

        val screenshotBitmap = captureScreenshot(service) ?: return false
        try {
            val detection = detectTextInBitmap(screenshotBitmap, targetText)
            if (detection.found && detection.bounds != null) {
                val cx = detection.bounds.exactCenterX()
                val cy = detection.bounds.exactCenterY()
                Log.i(TAG, "Vision detected '$targetText' at ($cx, $cy). Dispatching tap.")
                return service.dispatchTap(cx, cy)
            }
        } finally {
            screenshotBitmap.recycle()
        }
        return false
    }

    /**
     * Captures a downscaled JPEG screenshot encoded as Base64 for optional on-device VLM
     * fallback when both Accessibility tree matching and ML Kit OCR fail.
     */
    suspend fun captureCompactScreenshotBase64(maxWidth: Int = 720, quality: Int = 75): String? {
        val service = AgentAccessibilityService.instance ?: return null
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null

        val rawBitmap = captureScreenshot(service) ?: return null
        var scaledBitmap: Bitmap? = null
        return try {
            val targetBitmap = if (rawBitmap.width > maxWidth && maxWidth > 0) {
                val ratio = maxWidth.toFloat() / rawBitmap.width.toFloat()
                val targetHeight = (rawBitmap.height * ratio).toInt().coerceAtLeast(1)
                scaledBitmap = Bitmap.createScaledBitmap(rawBitmap, maxWidth, targetHeight, true)
                scaledBitmap
            } else {
                rawBitmap
            }
            val out = ByteArrayOutputStream()
            targetBitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
            Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to encode compact screenshot", e)
            null
        } finally {
            if (scaledBitmap != null && scaledBitmap !== rawBitmap) {
                scaledBitmap.recycle()
            }
            rawBitmap.recycle()
        }
    }

    @RequiresApi(Build.VERSION_CODES.R)
    private suspend fun captureScreenshot(service: AgentAccessibilityService): Bitmap? =
        suspendCoroutine { cont ->
            try {
                service.takeScreenshot(
                    Display.DEFAULT_DISPLAY,
                    service.mainExecutor,
                    object : android.accessibilityservice.AccessibilityService.TakeScreenshotCallback {
                        override fun onSuccess(screenshotResult: android.accessibilityservice.AccessibilityService.ScreenshotResult) {
                            val hardwareBuffer = screenshotResult.hardwareBuffer
                            val colorSpace = screenshotResult.colorSpace
                            val bitmap = Bitmap.wrapHardwareBuffer(hardwareBuffer, colorSpace)?.copy(Bitmap.Config.ARGB_8888, false)
                            hardwareBuffer.close()
                            cont.resume(bitmap)
                        }

                        override fun onFailure(errorCode: Int) {
                            Log.e(TAG, "Screenshot failed with code $errorCode")
                            cont.resume(null)
                        }
                    }
                )
            } catch (e: Exception) {
                Log.e(TAG, "Exception during takeScreenshot", e)
                cont.resume(null)
            }
        }

    private suspend fun detectTextInBitmap(bitmap: Bitmap, targetText: String): VisionDetectionResult =
        suspendCoroutine { cont ->
            val inputImage = InputImage.fromBitmap(bitmap, 0)
            recognizer.process(inputImage)
                .addOnSuccessListener { visionText ->
                    val cleanTarget = targetText.trim().lowercase()
                    for (block in visionText.textBlocks) {
                        for (line in block.lines) {
                            val lineText = line.text.trim().lowercase()
                            if (lineText.contains(cleanTarget)) {
                                cont.resume(VisionDetectionResult(true, line.text, line.boundingBox, 0.85f))
                                return@addOnSuccessListener
                            }
                            for (element in line.elements) {
                                val elemText = element.text.trim().lowercase()
                                if (elemText == cleanTarget || elemText.contains(cleanTarget)) {
                                    cont.resume(VisionDetectionResult(true, element.text, element.boundingBox, 0.90f))
                                    return@addOnSuccessListener
                                }
                            }
                        }
                    }
                    cont.resume(VisionDetectionResult(false, "", null, 0.0f))
                }
                .addOnFailureListener { e ->
                    Log.e(TAG, "ML Kit OCR failed", e)
                    cont.resume(VisionDetectionResult(false, "", null, 0.0f))
                }
        }
}
