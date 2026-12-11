package app.todayitinerary

import android.app.Application
import android.util.Log
import app.todayitinerary.data.ItineraryDocument
import app.todayitinerary.data.ItineraryRepository
import app.todayitinerary.widget.DayChangeScheduler
import app.todayitinerary.widget.WidgetUpdater
import java.io.File

class TodayApp : Application() {
    lateinit var repository: ItineraryRepository
        private set

    override fun onCreate() {
        super.onCreate()
        repository = ItineraryRepository(File(filesDir, ItineraryDocument.FILE_NAME))
        repository.addListener {
            try {
                WidgetUpdater.refresh(this)
            } catch (error: Throwable) {
                Log.e(TAG, "刷新小部件失败", error)
            }
        }
        DayChangeScheduler.ensure(this)
    }

    private companion object {
        const val TAG = "TodayItinerary"
    }
}
