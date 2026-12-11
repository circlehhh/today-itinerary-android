package app.todayitinerary.data

import org.json.JSONArray
import org.json.JSONObject
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * 与电脑版「今日行程表」本地文件 itinerary.json 对齐的文档。
 *
 * 手机读写的任务字段：id、title、note、time、done、createdAt，按 days 的
 * YYYY-MM-DD 分组。电脑窗口字段 pinned、floating、edge 原样保留。
 * transparency 仍是 0 到 100 的整数，手机用来调节玻璃透明度。未知字段会留着。
 */
class ItineraryDocument private constructor(
    private val root: JSONObject,
) {
    init {
        normalizeInPlace()
    }

    fun version(): Int = root.optInt("version", 1)

    fun theme(): String = if (root.isNull("theme")) THEME_LIGHT else root.optString("theme", THEME_LIGHT)

    fun isDark(): Boolean = theme() == THEME_DARK

    fun setTheme(theme: String) {
        require(theme == THEME_LIGHT || theme == THEME_DARK) { "主题只能是 light 或 dark" }
        root.put("theme", theme)
    }

    fun pinned(): Boolean = root.optBoolean("pinned", false)

    fun floating(): Boolean = root.optBoolean("floating", false)

    fun edge(): String = if (root.isNull("edge")) "right" else root.optString("edge", "right")

    fun transparency(): Int = if (root.has("transparency") && !root.isNull("transparency")) {
        root.optInt("transparency", 100).coerceIn(0, 100)
    } else {
        100
    }

    /** 写入和电脑版相同的 transparency 整数，不改字段名。 */
    fun setTransparency(value: Int) {
        root.put("transparency", value.coerceIn(0, 100))
    }

    fun tasks(day: String): List<Task> {
        val array = dayArrayOrNull(day) ?: return emptyList()
        val tasks = ArrayList<Task>(array.length())
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            tasks.add(taskFrom(item))
        }
        return tasks
    }

    fun addTask(day: String, title: String, note: String = "", time: String? = null): Task {
        requireDay(day)
        val cleanTitle = normalizeTitle(title)
        val cleanNote = normalizeNote(note)
        val cleanTime = normalizeTime(time)
        val item = JSONObject()
        item.put("id", UUID.randomUUID().toString())
        item.put("title", cleanTitle)
        item.put("note", cleanNote)
        item.put("time", cleanTime ?: JSONObject.NULL)
        item.put("done", false)
        item.put("createdAt", nowIso())
        dayArrayOrCreate(day).put(item)
        return taskFrom(item)
    }

    /** 改标题、备注、时间。完成状态和 createdAt 不动，额外字段也留着。 */
    fun updateTask(day: String, id: String, title: String, note: String, time: String?): Boolean {
        val item = find(day, id) ?: return false
        val cleanTitle = normalizeTitle(title)
        val cleanNote = normalizeNote(note)
        val cleanTime = normalizeTime(time)
        item.put("title", cleanTitle)
        item.put("note", cleanNote)
        item.put("time", cleanTime ?: JSONObject.NULL)
        return true
    }

    fun toggle(day: String, id: String): Boolean {
        val item = find(day, id) ?: return false
        item.put("done", !item.optBoolean("done", false))
        return true
    }

    fun delete(day: String, id: String): Boolean {
        val days = root.optJSONObject("days") ?: return false
        if (!days.has(day) || days.isNull(day)) return false
        val array = days.optJSONArray(day) ?: return false
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            if (item.optString("id") == id) {
                array.remove(index)
                if (array.length() == 0) days.remove(day)
                return true
            }
        }
        return false
    }

    fun toJson(pretty: Boolean = true): String = if (pretty) root.toString(2) else root.toString()

    fun copy(): ItineraryDocument = parse(toJson(pretty = false))

    private fun normalizeInPlace() {
        if (!root.has("version") || root.isNull("version")) root.put("version", 1)
        if (!root.has("theme") || root.isNull("theme")) root.put("theme", THEME_LIGHT)
        if (!root.has("pinned")) root.put("pinned", false)
        if (!root.has("floating")) root.put("floating", false)
        if (!root.has("edge") || root.isNull("edge")) root.put("edge", "right")
        if (!root.has("transparency") || root.isNull("transparency")) root.put("transparency", 100)
        val days = root.optJSONObject("days")
            ?: throw ItineraryFormatException("days 必须是按日期分组的对象")
        for (day in days.stringKeys()) {
            val value = if (days.isNull(day)) null else days.get(day)
            if (value !is JSONArray) {
                throw ItineraryFormatException("日期 $day 的行程必须是列表")
            }
            for (index in 0 until value.length()) {
                val item = value.optJSONObject(index)
                    ?: throw ItineraryFormatException("日期 $day 里有无法识别的事项")
                normalizeTask(item)
            }
        }
    }

    private fun normalizeTask(item: JSONObject) {
        if (!item.has("id") || item.isNull("id") || item.optString("id").isBlank()) {
            item.put("id", UUID.randomUUID().toString())
        }
        if (!item.has("title") || item.isNull("title")) item.put("title", "")
        if (!item.has("note") || item.isNull("note")) item.put("note", "")
        if (!item.has("done") || item.isNull("done")) item.put("done", false)
        if (!item.has("time")) item.put("time", JSONObject.NULL)
        if (!item.has("createdAt") || item.isNull("createdAt") || item.optString("createdAt").isBlank()) {
            item.put("createdAt", nowIso())
        }
    }

    private fun dayArrayOrNull(day: String): JSONArray? {
        val days = root.optJSONObject("days") ?: return null
        if (!days.has(day) || days.isNull(day)) return null
        return days.optJSONArray(day)
    }

    private fun dayArrayOrCreate(day: String): JSONArray {
        val days = root.getJSONObject("days")
        val existing = if (days.has(day) && !days.isNull(day)) days.get(day) else null
        if (existing is JSONArray) return existing
        if (existing != null) throw ItineraryFormatException("日期 $day 的行程必须是列表")
        val created = JSONArray()
        days.put(day, created)
        return created
    }

    private fun find(day: String, id: String): JSONObject? {
        val array = dayArrayOrNull(day) ?: return null
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            if (item.optString("id") == id) return item
        }
        return null
    }

    private fun taskFrom(item: JSONObject): Task {
        return Task(
            id = item.optString("id"),
            title = item.optString("title"),
            note = if (item.isNull("note")) "" else item.optString("note"),
            time = readTime(item),
            done = item.optBoolean("done", false),
            createdAt = item.optString("createdAt"),
        )
    }

    companion object {
        const val FILE_NAME = "itinerary.json"
        const val THEME_LIGHT = "light"
        const val THEME_DARK = "dark"
        const val MAX_TITLE_CHARS = 80
        const val MAX_NOTE_CHARS = 500

        private val DAY = Regex("""\d{4}-\d{2}-\d{2}""")
        private val TIME = Regex("""([01]\d|2[0-3]):[0-5]\d""")

        fun createNew(): ItineraryDocument {
            val root = JSONObject()
            root.put("version", 1)
            root.put("theme", THEME_LIGHT)
            root.put("days", JSONObject())
            root.put("pinned", false)
            root.put("floating", false)
            root.put("edge", "right")
            root.put("transparency", 100)
            return ItineraryDocument(root)
        }

        fun parse(text: String): ItineraryDocument {
            val cleaned = text.trim().removePrefix("\uFEFF")
            if (cleaned.isEmpty()) throw ItineraryFormatException("文件是空的")
            val root = try {
                JSONObject(cleaned)
            } catch (_: Exception) {
                throw ItineraryFormatException("无法识别这份行程文件")
            }
            if (!root.has("days") || root.isNull("days")) {
                throw ItineraryFormatException("文件里没有 days，不像行程表")
            }
            if (root.optJSONObject("days") == null) {
                throw ItineraryFormatException("days 必须是按日期分组的对象")
            }
            return ItineraryDocument(root)
        }

        fun normalizeTitle(raw: String): String {
            val title = raw.replace('\n', ' ').replace('\r', ' ').trim()
            if (title.isEmpty()) throw IllegalArgumentException("请填写事项")
            if (title.length > MAX_TITLE_CHARS) {
                throw IllegalArgumentException("事项最多 $MAX_TITLE_CHARS 个字")
            }
            return title
        }

        fun normalizeNote(raw: String): String {
            val note = raw.trim()
            if (note.length > MAX_NOTE_CHARS) {
                throw IllegalArgumentException("备注最多 $MAX_NOTE_CHARS 个字")
            }
            return note
        }

        fun normalizeTime(time: String?): String? {
            if (time == null) return null
            val value = time.trim()
            if (value.isEmpty()) return null
            if (!TIME.matches(value)) throw IllegalArgumentException("时间请写成 09:30，或留空")
            return value
        }

        private fun requireDay(day: String) {
            if (!DAY.matches(day)) throw IllegalArgumentException("日期不正确")
        }

        private fun readTime(item: JSONObject): String? {
            if (!item.has("time") || item.isNull("time")) return null
            val value = item.optString("time").trim()
            return value.ifEmpty { null }
        }

        private fun nowIso(): String {
            return OffsetDateTime.now()
                .truncatedTo(ChronoUnit.SECONDS)
                .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
        }
    }
}

data class Task(
    val id: String,
    val title: String,
    val note: String,
    val time: String?,
    val done: Boolean,
    val createdAt: String,
)

class ItineraryFormatException(message: String) : Exception(message)

private fun JSONObject.stringKeys(): List<String> {
    val names = ArrayList<String>()
    val iterator = keys()
    while (iterator.hasNext()) {
        names.add(iterator.next().toString())
    }
    return names
}
