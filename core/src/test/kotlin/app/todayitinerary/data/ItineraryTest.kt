package app.todayitinerary.data

import app.todayitinerary.sync.LocalItinerarySync
import app.todayitinerary.sync.SyncStatus
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files
import kotlin.io.deleteRecursively

class ItineraryTest {
    @Test
    fun newDocumentMatchesDesktopShape() {
        val doc = ItineraryDocument.createNew()
        assertEquals(1, doc.version())
        assertEquals("light", doc.theme())
        assertFalse(doc.isDark())
        assertFalse(doc.pinned())
        assertFalse(doc.floating())
        assertEquals("right", doc.edge())
        assertEquals(100, doc.transparency())
        assertTrue(doc.tasks("2026-12-10").isEmpty())

        val json = JSONObject(doc.toJson(pretty = false))
        assertEquals(1, json.getInt("version"))
        assertTrue(json.getJSONObject("days").length() == 0)
    }

    @Test
    fun transparencyStaysAnIntAndDoesNotTouchOtherDesktopFields() {
        val doc = ItineraryDocument.parse(SAMPLE)
        assertEquals(80, doc.transparency())
        doc.setTransparency(40)
        assertEquals(40, doc.transparency())
        assertTrue(doc.pinned())
        assertEquals("left", doc.edge())
        doc.setTransparency(180)
        assertEquals(100, JSONObject(doc.toJson(false)).getInt("transparency"))
        doc.setTransparency(-3)
        assertEquals(0, doc.transparency())
        assertEquals("keep-me", JSONObject(doc.toJson(false)).getString("extraFlag"))
    }

    @Test
    fun roundTripKeepsDesktopFieldsAndUnknownKeys() {
        val doc = ItineraryDocument.parse(SAMPLE)
        assertTrue(doc.isDark())
        assertTrue(doc.pinned())
        assertFalse(doc.floating())
        assertEquals("left", doc.edge())
        assertEquals(80, doc.transparency())

        val tasks = doc.tasks("2026-12-10")
        assertEquals(listOf("a1", "b2"), tasks.map { it.id })
        assertEquals("写周报", tasks[0].title)
        assertEquals("带上数据", tasks[0].note)
        assertEquals("09:30", tasks[0].time)
        assertFalse(tasks[0].done)
        assertEquals("2026-12-10T08:00:00+08:00", tasks[0].createdAt)
        assertNull(tasks[1].time)
        assertTrue(tasks[1].done)

        assertTrue(doc.toggle("2026-12-10", "a1"))
        assertTrue(doc.tasks("2026-12-10").first { it.id == "a1" }.done)
        assertEquals("2026-12-10T08:00:00+08:00", doc.tasks("2026-12-10").first { it.id == "a1" }.createdAt)
        assertTrue(doc.toggle("2026-12-10", "a1"))
        assertFalse(doc.tasks("2026-12-10").first { it.id == "a1" }.done)

        val raw = JSONObject(doc.toJson(pretty = true))
        assertEquals("keep-me", raw.getString("extraFlag"))
        assertEquals(
            "blue",
            raw.getJSONObject("days").getJSONArray("2026-12-10").getJSONObject(0).getString("color"),
        )
        assertTrue(raw.getJSONObject("days").getJSONArray("2026-12-10").getJSONObject(1).isNull("time"))
        assertEquals("left", raw.getString("edge"))
        assertEquals(80, raw.getInt("transparency"))
    }

    @Test
    fun addUpdateDeleteAndValidation() {
        val doc = ItineraryDocument.parse(SAMPLE)
        val added = doc.addTask("2026-12-11", "  给妈妈打电话  ", note = "晚上", time = "20:00")
        assertEquals("给妈妈打电话", added.title)
        assertEquals("20:00", added.time)
        assertFalse(added.done)
        assertEquals("a1", doc.tasks("2026-12-10").first().id)

        assertTrue(doc.updateTask("2026-12-11", added.id, "改期", "", null))
        val updated = doc.tasks("2026-12-11").single()
        assertEquals("改期", updated.title)
        assertEquals("", updated.note)
        assertNull(updated.time)
        assertEquals(added.createdAt, updated.createdAt)

        val kept = JSONObject(doc.toJson(false))
        assertEquals("keep-me", kept.getString("extraFlag"))

        assertTrue(doc.delete("2026-12-10", "b2"))
        assertEquals(listOf("a1"), doc.tasks("2026-12-10").map { it.id })
        assertTrue(doc.delete("2026-12-10", "a1"))
        assertTrue(doc.tasks("2026-12-10").isEmpty())
        assertFalse(JSONObject(doc.toJson(false)).getJSONObject("days").has("2026-12-10"))
        assertTrue(doc.pinned())

        assertThrowsMessage("请填写事项") { doc.addTask("2026-12-10", "   ") }
        assertThrowsMessage("事项最多 80 个字") { doc.addTask("2026-12-10", "项".repeat(81)) }
        assertEquals(80, run {
            val ok = doc.addTask("2026-12-10", "项".repeat(80))
            ok.title.length
        })
        assertThrowsMessage("时间请写成 09:30，或留空") { doc.addTask("2026-12-10", "买菜", time = "9:30") }
        val before = doc.tasks("2026-12-11").single().title
        assertThrowsMessage("时间请写成 09:30，或留空") {
            doc.updateTask("2026-12-11", doc.tasks("2026-12-11").single().id, before, "", "25:00")
        }
        assertEquals(before, doc.tasks("2026-12-11").single().title)
    }

    @Test
    fun importFillsMissingTaskFieldsWithoutCuttingLongTitles() {
        val longTitle = "事".repeat(120)
        val doc = ItineraryDocument.parse(
            """{"days":{"2026-12-10":[{"id":"x","title":"$longTitle","time":"09:30:00"}]}}""",
        )
        val task = doc.tasks("2026-12-10").single()
        assertEquals("x", task.id)
        assertEquals(120, task.title.length)
        assertEquals("", task.note)
        assertEquals("09:30:00", task.time)
        assertFalse(task.done)
        assertTrue(task.createdAt.contains("T"))
        assertEquals("light", doc.theme())
        assertEquals("right", doc.edge())
        assertEquals(100, doc.transparency())
        assertFalse(doc.floating())
    }

    @Test
    fun rejectFilesThatAreNotItineraries() {
        assertThrowsFormat("文件是空的") { ItineraryDocument.parse("  ") }
        assertThrowsFormat("无法识别这份行程文件") { ItineraryDocument.parse("{") }
        assertThrowsFormat("文件里没有 days，不像行程表") { ItineraryDocument.parse("{}") }
        assertThrowsFormat("days 必须是按日期分组的对象") { ItineraryDocument.parse("""{"days":[]}""") }
        assertThrowsFormat("日期 2026-12-10 的行程必须是列表") {
            ItineraryDocument.parse("""{"days":{"2026-12-10":{}}}""")
        }
    }

    @Test
    fun syncPortExportsImportsAndStaysOffline() {
        var current = ItineraryDocument.createNew()
        var replacements = 0
        val sync = LocalItinerarySync(
            load = { current },
            replace = {
                replacements += 1
                current = it
            },
        )
        assertTrue(sync.syncWithComputer() is SyncStatus.NotEnabled)
        assertEquals(0, replacements)

        val exported = sync.exportItineraryJson()
        assertTrue(exported.contains("\"days\""))
        assertTrue(exported.contains("\"pinned\""))

        sync.importItineraryJson(SAMPLE)
        assertEquals(1, replacements)
        assertEquals("a1", current.tasks("2026-12-10").first().id)
        assertTrue(current.pinned())

        try {
            sync.importItineraryJson("{")
            throw AssertionError("坏文件不应该导入成功")
        } catch (e: ItineraryFormatException) {
            assertEquals("无法识别这份行程文件", e.message)
        }
        assertEquals(1, replacements)
        assertEquals("a1", current.tasks("2026-12-10").first().id)
    }

    @Test
    fun repositoryPersistsAndRecovers() {
        val dir = Files.createTempDirectory("itinerary").toFile()
        try {
            val file = File(dir, ItineraryDocument.FILE_NAME)
            val repo = ItineraryRepository(file)
            repo.mutate { it.addTask("2026-12-10", "写周报", time = "09:30") }
            assertTrue(file.isFile)
            assertFalse(File(dir, "itinerary.json.tmp").exists())

            var heard = 0
            repo.addListener { heard += 1 }
            repo.mutate { it.toggle("2026-12-10", it.tasks("2026-12-10").single().id) }
            assertEquals(1, heard)
            assertTrue(repo.snapshot().tasks("2026-12-10").single().done)

            val reloaded = ItineraryRepository(file)
            val task = reloaded.snapshot().tasks("2026-12-10").single()
            assertEquals("写周报", task.title)
            assertTrue(task.done)
            assertEquals("09:30", task.time)
            assertEquals("right", reloaded.snapshot().edge())

            file.writeText("not-json", Charsets.UTF_8)
            val recovered = ItineraryRepository(file)
            assertTrue(recovered.snapshot().tasks("2026-12-10").isEmpty())
            assertTrue(File(dir, "itinerary.broken.json").readText().contains("not-json"))
            assertTrue(file.readText().contains("\"days\""))
        } finally {
            dir.deleteRecursively()
        }
    }

    private fun assertThrowsMessage(message: String, block: () -> Unit) {
        try {
            block()
            throw AssertionError("应该失败：$message")
        } catch (e: IllegalArgumentException) {
            assertEquals(message, e.message)
        }
    }

    private fun assertThrowsFormat(message: String, block: () -> Unit) {
        try {
            block()
            throw AssertionError("应该失败：$message")
        } catch (e: ItineraryFormatException) {
            assertEquals(message, e.message)
        }
    }

    private companion object {
        val SAMPLE = """
            {
              "version": 1,
              "theme": "dark",
              "days": {
                "2026-12-10": [
                  {
                    "id": "a1",
                    "title": "写周报",
                    "note": "带上数据",
                    "time": "09:30",
                    "done": false,
                    "createdAt": "2026-12-10T08:00:00+08:00",
                    "color": "blue"
                  },
                  {
                    "id": "b2",
                    "title": "买牛奶",
                    "note": "",
                    "time": null,
                    "done": true,
                    "createdAt": "2026-12-10T08:05:00+08:00"
                  }
                ]
              },
              "pinned": true,
              "floating": false,
              "edge": "left",
              "transparency": 80,
              "extraFlag": "keep-me"
            }
        """.trimIndent()
    }
}
