package expo.modules.backgrounddownloader

import org.json.JSONObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("DownloadJob persistence model")
class DownloadJobTest {

    private fun job() = DownloadJob(
        id = "job-1",
        url = "https://example.test/model.gguf",
        fileName = "model.gguf",
        relativeDirectory = "models",
        destinationPath = "/data/app/files/models/model.gguf",
        title = "Model",
        description = "Local model",
        expectedBytes = 4_096L,
        status = DownloadStatus.DOWNLOADING,
        bytesDownloaded = 1_024L,
        totalBytes = 4_096L,
        speedBytesPerSecond = 512L,
        error = null,
        localUri = null,
        createdAt = 1_700_000_000_000L,
        updatedAt = 1_700_000_001_000L,
        isWorkManager = true,
        requiresUnmetered = true
    )

    @Test
    fun `json round trip preserves every persisted field`() {
        val original = job()

        val restored = DownloadJob.fromJson(original.toJson())

        assertTrue(restored != null)
        restored!!
        assertEquals(original.id, restored.id)
        assertEquals(original.url, restored.url)
        assertEquals(original.fileName, restored.fileName)
        assertEquals(original.relativeDirectory, restored.relativeDirectory)
        assertEquals(original.destinationPath, restored.destinationPath)
        assertEquals(original.title, restored.title)
        assertEquals(original.description, restored.description)
        assertEquals(original.expectedBytes, restored.expectedBytes)
        assertEquals(DownloadStatus.DOWNLOADING, restored.status)
        assertEquals(original.bytesDownloaded, restored.bytesDownloaded)
        assertEquals(original.totalBytes, restored.totalBytes)
        assertEquals(original.speedBytesPerSecond, restored.speedBytesPerSecond)
        assertEquals(original.createdAt, restored.createdAt)
        assertEquals(original.updatedAt, restored.updatedAt)
        assertTrue(restored.isWorkManager)
        assertTrue(restored.requiresUnmetered)
    }

    @Test
    fun `partial path appends the resume suffix`() {
        assertEquals("/data/app/files/models/model.gguf.part", job().partialPath)
    }

    @Test
    fun `missing id url or destination rejects the record`() {
        assertNull(DownloadJob.fromJson(JSONObject().put("url", "https://x").put("destinationPath", "/tmp/x")))
        assertNull(DownloadJob.fromJson(JSONObject().put("id", "a").put("destinationPath", "/tmp/x")))
        assertNull(DownloadJob.fromJson(JSONObject().put("id", "a").put("url", "https://x")))
    }

    @Test
    fun `unknown status falls back to queued`() {
        assertEquals(DownloadStatus.QUEUED, DownloadStatus.from("not-a-status"))
        assertEquals(DownloadStatus.QUEUED, DownloadStatus.from(null))
        assertEquals(DownloadStatus.CANCELLED, DownloadStatus.from("cancelled"))
    }

    @Test
    fun `nullable error and local uri survive a round trip`() {
        val failed = job().apply {
            status = DownloadStatus.FAILED
            error = "network down"
            localUri = "file:///tmp/model.gguf"
        }

        val restored = DownloadJob.fromJson(failed.toJson())!!

        assertEquals(DownloadStatus.FAILED, restored.status)
        assertEquals("network down", restored.error)
        assertEquals("file:///tmp/model.gguf", restored.localUri)
    }

    @Test
    fun `json nulls are treated as absent optional values`() {
        val json = job().toJson().apply {
            put("error", JSONObject.NULL)
            put("localUri", JSONObject.NULL)
        }

        val restored = DownloadJob.fromJson(json)!!

        assertNull(restored.error)
        assertNull(restored.localUri)
    }

    @Test
    fun `defaults are applied for sparse persisted records`() {
        val json = JSONObject()
            .put("id", "job-2")
            .put("url", "https://example.test/a.bin")
            .put("destinationPath", "/tmp/a.bin")

        val restored = DownloadJob.fromJson(json)!!

        assertEquals("Download", restored.title)
        assertEquals("", restored.description)
        assertEquals(DownloadStatus.QUEUED, restored.status)
        assertEquals(0L, restored.expectedBytes)
        assertFalse(restored.isWorkManager)
        assertFalse(restored.requiresUnmetered)
    }
}
