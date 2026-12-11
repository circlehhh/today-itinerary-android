package app.todayitinerary.sync

import app.todayitinerary.data.ItineraryDocument

/**
 * 电脑版与手机版之间的同步入口。本期预留，没有开通。
 *
 * 两边约定同一份 itinerary.json：
 * version、theme、days，以及事项的 id / title / note / time / done / createdAt。
 * 电脑窗口字段 pinned、floating、edge、transparency 原样保留，手机不展示。
 *
 * [exportItineraryJson] 和 [importItineraryJson] 只处理这份本地 JSON。
 * [syncWithComputer] 固定表示未开通：不访问网络，不登录账号，不读写网盘。
 */
interface ItinerarySyncPort {
    fun exportItineraryJson(): String

    fun importItineraryJson(json: String)

    fun syncWithComputer(): SyncStatus
}

sealed class SyncStatus {
    /** 本期不联网。调用方应把这解释成「同步（未开通）」，不要重试。 */
    data object NotEnabled : SyncStatus()
}

class LocalItinerarySync(
    private val load: () -> ItineraryDocument,
    private val replace: (ItineraryDocument) -> Unit,
) : ItinerarySyncPort {
    override fun exportItineraryJson(): String = load().toJson(pretty = true)

    override fun importItineraryJson(json: String) {
        replace(ItineraryDocument.parse(json))
    }

    override fun syncWithComputer(): SyncStatus = SyncStatus.NotEnabled
}
