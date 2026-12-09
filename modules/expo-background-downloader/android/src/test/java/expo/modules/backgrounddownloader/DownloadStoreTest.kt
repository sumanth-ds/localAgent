package expo.modules.backgrounddownloader

import android.content.Context
import android.content.SharedPreferences
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.Runs
import io.mockk.slot
import io.mockk.verify
import org.json.JSONArray
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("DownloadStore SharedPreferences journal")
class DownloadStoreTest {

    private fun job(id: String, status: DownloadStatus = DownloadStatus.COMPLETED) = DownloadJob(
        id = id,
        url = "https://example.test/$id.bin",
        fileName = "$id.bin",
        relativeDirectory = "models",
        destinationPath = "/data/files/models/$id.bin",
        title = id,
        description = "",
        expectedBytes = 10L,
        status = status,
        bytesDownloaded = 10L,
        totalBytes = 10L
    )

    private class Fixture {
        val editor = mockk<SharedPreferences.Editor>(relaxed = true)
        val prefs = mockk<SharedPreferences>(relaxed = true)
        val context = mockk<Context>(relaxed = true)

        init {
            every { prefs.edit() } returns editor
            every { editor.putString(any(), any()) } returns editor
            every { editor.apply() } just Runs
            every { context.getSharedPreferences(any(), any()) } returns prefs
        }
    }

    @Test
    fun `load returns an empty list when nothing was persisted`() {
        val fixture = Fixture()
        every { fixture.prefs.getString("jobs", null) } returns null

        assertTrue(DownloadStore.load(fixture.context).isEmpty())
    }

    @Test
    fun `load restores every journal entry`() {
        val fixture = Fixture()
        val array = JSONArray().put(job("a").toJson()).put(job("b", DownloadStatus.PAUSED).toJson())
        every { fixture.prefs.getString("jobs", null) } returns array.toString()

        val jobs = DownloadStore.load(fixture.context)

        assertEquals(listOf("a", "b"), jobs.map { it.id })
        assertEquals(DownloadStatus.PAUSED, jobs[1].status)
    }

    @Test
    fun `load skips malformed entries but keeps valid ones`() {
        val fixture = Fixture()
        val array = JSONArray()
            .put("not-an-object")
            .put(job("valid").toJson())
            .put(org.json.JSONObject().put("url", "https://x"))
        every { fixture.prefs.getString("jobs", null) } returns array.toString()

        val jobs = DownloadStore.load(fixture.context)

        assertEquals(listOf("valid"), jobs.map { it.id })
    }

    @Test
    fun `load treats corrupt json as an empty journal`() {
        val fixture = Fixture()
        every { fixture.prefs.getString("jobs", null) } returns "{ definitely not an array"

        assertTrue(DownloadStore.load(fixture.context).isEmpty())
    }

    @Test
    fun `save serialises every job into the journal`() {
        val fixture = Fixture()

        DownloadStore.save(fixture.context, listOf(job("a"), job("b", DownloadStatus.FAILED)))

        val captured = slot<String>()
        verify { fixture.editor.putString("jobs", capture(captured)) }
        verify { fixture.editor.apply() }

        val persisted = JSONArray(captured.captured)
        assertEquals(2, persisted.length())
        assertEquals("a", persisted.getJSONObject(0).getString("id"))
        assertEquals("failed", persisted.getJSONObject(1).getString("status"))
    }

    @Test
    fun `save with an empty queue writes an empty array`() {
        val fixture = Fixture()

        DownloadStore.save(fixture.context, emptyList())

        val captured = slot<String>()
        verify { fixture.editor.putString("jobs", capture(captured)) }
        assertEquals(0, JSONArray(captured.captured).length())
    }

    @Test
    fun `context uses the private preferences file`() {
        val fixture = Fixture()
        every { fixture.prefs.getString("jobs", null) } returns null

        DownloadStore.load(fixture.context)

        verify { fixture.context.getSharedPreferences("expo_background_downloader", Context.MODE_PRIVATE) }
    }
}
