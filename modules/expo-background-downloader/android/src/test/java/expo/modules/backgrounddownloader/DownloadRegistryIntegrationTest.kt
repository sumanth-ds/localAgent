package expo.modules.backgrounddownloader

import android.content.Context
import android.content.SharedPreferences
import android.net.Uri
import io.mockk.Runs
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.mockkObject
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

@DisplayName("DownloadRegistry HTTP transfer integration")
class DownloadRegistryIntegrationTest {

    private val payload = ByteArray(4_096) { index -> (index % 251).toByte() }

    private lateinit var server: TestHttpServer
    private lateinit var root: Path
    private lateinit var context: Context

    @BeforeEach
    fun setUp() {
        root = Files.createTempDirectory("kvoice-download-test")

        mockkObject(DownloadNotifier)
        every { DownloadNotifier.update(any(), any()) } just Runs

        val uri = mockk<Uri>(relaxed = true)
        every { uri.toString() } returns "file://download"
        mockkStatic(Uri::class)
        every { Uri.fromFile(any()) } returns uri

        val prefs = mockk<SharedPreferences>(relaxed = true)
        val ctx = mockk<Context>(relaxed = true)
        every { ctx.applicationContext } returns ctx
        every { ctx.getSharedPreferences(any(), any()) } returns prefs
        context = ctx

        server = TestHttpServer(
            mapOf(
                "/plain" to { TestHttpServer.Response(200, payload) },
                "/resume" to { request ->
                    if (request.rangeStart > 0L) {
                        TestHttpServer.Response(
                            status = 206,
                            body = payload.copyOfRange(request.rangeStart.toInt(), payload.size),
                            contentRange = "bytes ${request.rangeStart}-${payload.size - 1}/${payload.size}"
                        )
                    } else {
                        TestHttpServer.Response(200, payload)
                    }
                },
                "/ignore-range" to { TestHttpServer.Response(200, payload) },
                "/error" to { TestHttpServer.Response(500, ByteArray(0)) },
                "/chunked" to { TestHttpServer.Response(200, payload, chunked = true) }
            )
        )
    }

    @AfterEach
    fun tearDown() {
        server.close()
        unmockkAll()
        root.toFile().deleteRecursively()
    }

    private fun newJob(path: String): DownloadJob = DownloadJob(
        id = UUID.randomUUID().toString(),
        url = "${server.baseUrl}$path",
        fileName = "model.bin",
        relativeDirectory = "models",
        destinationPath = root.resolve("model-${UUID.randomUUID()}.bin").toString(),
        title = "Model",
        description = "Integration test transfer",
        expectedBytes = payload.size.toLong(),
        status = DownloadStatus.DOWNLOADING
    )

    @Test
    fun `downloads the payload and moves the part file into place`() {
        val job = newJob("/plain")

        DownloadRegistry.runWorker(context, job)

        assertEquals(DownloadStatus.COMPLETED, job.status)
        assertEquals(payload.size.toLong(), job.bytesDownloaded)
        assertEquals(payload.size.toLong(), job.totalBytes)
        assertEquals(0L, job.speedBytesPerSecond)
        assertEquals("file://download", job.localUri)
        assertNull(job.error)
        assertTrue(java.io.File(job.destinationPath).exists())
        assertFalse(java.io.File(job.partialPath).exists())
        assertTrue(Files.readAllBytes(Path.of(job.destinationPath)).contentEquals(payload))
    }

    @Test
    fun `resumes from an existing part file using a range request`() {
        val job = newJob("/resume")
        val alreadyDownloaded = 1_024
        Files.write(Path.of(job.partialPath), payload.copyOfRange(0, alreadyDownloaded))

        DownloadRegistry.runWorker(context, job)

        assertEquals(DownloadStatus.COMPLETED, job.status)
        assertEquals(payload.size.toLong(), job.bytesDownloaded)
        assertEquals(payload.size.toLong(), job.totalBytes)
        assertTrue(Files.readAllBytes(Path.of(job.destinationPath)).contentEquals(payload))
    }

    @Test
    fun `origin that ignores range restarts the transfer without duplicating bytes`() {
        val job = newJob("/ignore-range")
        Files.write(Path.of(job.partialPath), payload.copyOfRange(0, 1_024))

        DownloadRegistry.runWorker(context, job)

        assertEquals(DownloadStatus.COMPLETED, job.status)
        val stored = Files.readAllBytes(Path.of(job.destinationPath))
        assertTrue(stored.contentEquals(payload), "stored file must equal a single payload copy")
    }

    @Test
    fun `http error marks the job as failed and keeps the message`() {
        val job = newJob("/error")

        DownloadRegistry.runWorker(context, job)

        assertEquals(DownloadStatus.FAILED, job.status)
        assertTrue(job.error!!.contains("HTTP 500"), job.error)
        assertEquals(0L, job.speedBytesPerSecond)
        assertFalse(java.io.File(job.destinationPath).exists())
    }

    @Test
    fun `cancellation requeues the job without publishing a partial file`() {
        val job = newJob("/plain")

        DownloadRegistry.runWorker(context, job, isCancelled = { true })

        assertEquals(DownloadStatus.QUEUED, job.status)
        assertEquals(0L, job.speedBytesPerSecond)
        assertFalse(java.io.File(job.destinationPath).exists())
    }

    @Test
    fun `chunked response without content length completes and records written bytes`() {
        val job = newJob("/chunked").apply { totalBytes = 0L }

        DownloadRegistry.runWorker(context, job)

        assertEquals(DownloadStatus.COMPLETED, job.status)
        assertEquals(payload.size.toLong(), job.bytesDownloaded)
        assertEquals(payload.size.toLong(), job.totalBytes)
        assertTrue(Files.readAllBytes(Path.of(job.destinationPath)).contentEquals(payload))
    }
}
