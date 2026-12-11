package app.todayitinerary.data

import app.todayitinerary.sync.ItinerarySyncPort
import app.todayitinerary.sync.LocalItinerarySync
import java.io.File

/**
 * 手机上的 itinerary.json。界面和小部件都通过它改数据，改完通知监听者刷新。
 */
class ItineraryRepository(private val file: File) {
    private val lock = Any()
    private var document: ItineraryDocument
    private val listeners = LinkedHashSet<() -> Unit>()

    val sync: ItinerarySyncPort = LocalItinerarySync(
        load = { snapshot() },
        replace = { incoming ->
            synchronized(lock) {
                document = incoming
                write(document)
            }
            dispatch()
        },
    )

    init {
        document = readOrCreate()
    }

    fun snapshot(): ItineraryDocument = synchronized(lock) { document.copy() }

    fun mutate(block: (ItineraryDocument) -> Unit) {
        synchronized(lock) {
            block(document)
            write(document)
        }
        dispatch()
    }

    fun addListener(listener: () -> Unit) {
        synchronized(lock) { listeners.add(listener) }
    }

    fun removeListener(listener: () -> Unit) {
        synchronized(lock) { listeners.remove(listener) }
    }

    private fun readOrCreate(): ItineraryDocument {
        if (!file.isFile) {
            return ItineraryDocument.createNew().also { write(it) }
        }
        return try {
            ItineraryDocument.parse(file.readText(Charsets.UTF_8))
        } catch (_: ItineraryFormatException) {
            val broken = File(file.parentFile, "itinerary.broken.json")
            runCatching { file.copyTo(broken, overwrite = true) }
            ItineraryDocument.createNew().also { write(it) }
        }
    }

    private fun write(doc: ItineraryDocument) {
        val parent = file.parentFile ?: file.absoluteFile.parentFile
        if (parent != null && !parent.exists()) parent.mkdirs()
        val tmp = File(parent, file.name + ".tmp")
        tmp.writeText(doc.toJson(pretty = true), Charsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText(tmp.readText(Charsets.UTF_8), Charsets.UTF_8)
            tmp.delete()
        }
    }

    private fun dispatch() {
        val current = synchronized(lock) { listeners.toList() }
        for (listener in current) {
            listener()
        }
    }
}
