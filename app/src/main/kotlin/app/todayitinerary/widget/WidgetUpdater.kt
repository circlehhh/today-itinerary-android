package app.todayitinerary.widget

import android.app.Activity
import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.util.TypedValue
import android.widget.RemoteViews
import android.widget.Toast
import app.todayitinerary.R
import app.todayitinerary.TodayApp
import app.todayitinerary.ui.GlassColors
import app.todayitinerary.ui.GlassLook
import app.todayitinerary.ui.MainActivity
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * 方形、长方形小部件共用同一份今日数据。
 * 背景只做半透明磨砂、圆角和顶部高光，不做网页那种实时折射。
 */
object WidgetUpdater {
    fun refresh(context: Context) {
        val app = context.applicationContext
        val manager = AppWidgetManager.getInstance(app)
        update(app, manager, SquareWidgetProvider::class.java, WidgetStyle.SQUARE)
        update(app, manager, RectWidgetProvider::class.java, WidgetStyle.RECT)
    }

    /**
     * 请求系统把小部件放到桌面。红米若没开「桌面快捷方式」，这次请求会被丢掉，返回值仍可能是 true。
     * 返回 false 表示这个桌面明确不支持从应用里固定。
     */
    fun requestPin(activity: Activity, provider: Class<out AppWidgetProvider>, label: String): Boolean {
        val manager = AppWidgetManager.getInstance(activity)
        if (!manager.isRequestPinAppWidgetSupported) return false
        val callback = PendingIntent.getBroadcast(
            activity,
            if (provider == SquareWidgetProvider::class.java) 31 else 32,
            Intent(activity, WidgetPinnedReceiver::class.java).apply {
                action = WidgetPinnedReceiver.ACTION
                putExtra(WidgetPinnedReceiver.EXTRA_LABEL, label)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return try {
            manager.requestPinAppWidget(ComponentName(activity, provider), null, callback)
        } catch (_: IllegalStateException) {
            false
        }
    }

    @Suppress("DEPRECATION")
    private fun update(
        context: Context,
        manager: AppWidgetManager,
        provider: Class<out AppWidgetProvider>,
        style: WidgetStyle,
    ) {
        val ids = manager.getAppWidgetIds(ComponentName(context, provider))
        if (ids.isEmpty()) return
        for (id in ids) {
            manager.updateAppWidget(id, build(context, id, style))
            manager.notifyAppWidgetViewDataChanged(id, android.R.id.list)
        }
    }

    @Suppress("DEPRECATION")
    private fun build(context: Context, appWidgetId: Int, style: WidgetStyle): RemoteViews {
        val snapshot = (context.applicationContext as TodayApp).repository.snapshot()
        val dark = snapshot.isDark()
        val today = LocalDate.now()
        val compact = style == WidgetStyle.SQUARE
        val views = RemoteViews(context.packageName, R.layout.widget_board)
        views.setImageViewResource(
            R.id.glass_fill,
            if (dark) R.drawable.bg_widget_fill_dark else R.drawable.bg_widget_fill_light,
        )
        views.setInt(R.id.glass_fill, "setImageAlpha", GlassLook.fillAlpha(snapshot.transparency()))
        val text = GlassColors.text(dark)
        val muted = if (dark) 0xFFC5CEDD.toInt() else GlassColors.muted(false)
        views.setTextViewText(R.id.date_text, "${today.monthValue}月${today.dayOfMonth}日")
        views.setTextViewText(R.id.week_text, today.format(DateTimeFormatter.ofPattern("EEEE", Locale.CHINA)))
        views.setTextColor(R.id.date_text, text)
        views.setTextColor(R.id.week_text, muted)
        views.setTextViewTextSize(R.id.date_text, TypedValue.COMPLEX_UNIT_SP, if (compact) 13f else 15f)
        val open = openApp(context, null)
        views.setOnClickPendingIntent(R.id.date_text, open)
        views.setOnClickPendingIntent(R.id.week_text, open)
        views.setTextColor(R.id.empty, muted)
        views.setOnClickPendingIntent(R.id.empty, open)
        fillCalendar(context, views, today, dark, compact)

        // 用桌面从 Android 3 就支持的 RemoteViewsService，不用 API 31 的 RemoteCollectionItems。
        // 红米桌面是自己的宿主，新集合协议它不一定会画。
        val service = Intent(context, TaskListService::class.java).apply {
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
            data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
        }
        views.setRemoteAdapter(android.R.id.list, service)
        views.setEmptyView(android.R.id.list, R.id.empty)
        val toggle = Intent(context, TaskToggleReceiver::class.java).apply {
            action = TaskToggleReceiver.ACTION_TOGGLE
        }
        val template = PendingIntent.getBroadcast(
            context,
            1,
            toggle,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
        )
        views.setPendingIntentTemplate(android.R.id.list, template)
        return views
    }

    private fun fillCalendar(
        context: Context,
        views: RemoteViews,
        today: LocalDate,
        dark: Boolean,
        compact: Boolean,
    ) {
        val month = java.time.YearMonth.from(today)
        val text = GlassColors.text(dark)
        val muted = if (dark) 0xFFC5CEDD.toInt() else GlassColors.muted(false)
        val size = if (compact) 10f else 11f
        views.setTextViewText(R.id.cal_title, "${month.year}年${month.monthValue}月")
        views.setTextColor(R.id.cal_title, muted)
        val headers = arrayOf("日", "一", "二", "三", "四", "五", "六")
        for (index in headers.indices) {
            views.setTextViewText(HEADS[index], headers[index])
            views.setTextColor(HEADS[index], muted)
            views.setTextViewTextSize(HEADS[index], TypedValue.COMPLEX_UNIT_SP, size)
        }
        val lead = month.atDay(1).dayOfWeek.value % 7
        val ring = if (dark) R.drawable.bg_today_ring_dark else R.drawable.bg_today_ring_light
        for (slot in CELLS.indices) {
            val dayNumber = slot - lead + 1
            val id = CELLS[slot]
            if (dayNumber !in 1..month.lengthOfMonth()) {
                views.setTextViewText(id, "")
                views.setInt(id, "setBackgroundResource", android.R.color.transparent)
                continue
            }
            val date = month.atDay(dayNumber)
            views.setTextViewText(id, dayNumber.toString())
            views.setTextColor(id, text)
            views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, size)
            views.setInt(id, "setBackgroundResource", if (date == today) ring else android.R.color.transparent)
            views.setOnClickPendingIntent(id, openApp(context, date))
        }
    }

    private fun openApp(context: Context, day: LocalDate?): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (day == null) {
                putExtra(MainActivity.EXTRA_SHOW_TODAY, true)
            } else {
                putExtra(MainActivity.EXTRA_OPEN_DAY, day.toString())
                data = Uri.parse("todayitinerary://open/$day")
            }
        }
        val request = day?.toEpochDay()?.toInt() ?: 7
        return PendingIntent.getActivity(
            context,
            request,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}

private val HEADS = intArrayOf(
    R.id.h_0, R.id.h_1, R.id.h_2, R.id.h_3, R.id.h_4, R.id.h_5, R.id.h_6,
)

private val CELLS = intArrayOf(
    R.id.c_0, R.id.c_1, R.id.c_2, R.id.c_3, R.id.c_4, R.id.c_5, R.id.c_6,
    R.id.c_7, R.id.c_8, R.id.c_9, R.id.c_10, R.id.c_11, R.id.c_12, R.id.c_13,
    R.id.c_14, R.id.c_15, R.id.c_16, R.id.c_17, R.id.c_18, R.id.c_19, R.id.c_20,
    R.id.c_21, R.id.c_22, R.id.c_23, R.id.c_24, R.id.c_25, R.id.c_26, R.id.c_27,
    R.id.c_28, R.id.c_29, R.id.c_30, R.id.c_31, R.id.c_32, R.id.c_33, R.id.c_34,
    R.id.c_35, R.id.c_36, R.id.c_37, R.id.c_38, R.id.c_39, R.id.c_40, R.id.c_41,
)

private enum class WidgetStyle { SQUARE, RECT }

class SquareWidgetProvider : TodayWidgetProvider()

class RectWidgetProvider : TodayWidgetProvider()

abstract class TodayWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        try {
            WidgetUpdater.refresh(context)
        } catch (error: Throwable) {
            Log.e("TodayItinerary", "更新小部件失败", error)
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle,
    ) {
        WidgetUpdater.refresh(context)
    }

    override fun onEnabled(context: Context) {
        DayChangeScheduler.ensure(context)
    }
}

object DayChangeScheduler {
    private const val REQUEST = 42

    fun ensure(context: Context) {
        try {
            schedule(context)
        } catch (error: Throwable) {
            Log.e("TodayItinerary", "预约跨日刷新失败", error)
        }
    }

    private fun schedule(context: Context) {
        val app = context.applicationContext
        val alarm = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(app, DayChangeReceiver::class.java).apply {
            action = DayChangeReceiver.ACTION_ROLLOVER
        }
        val pending = PendingIntent.getBroadcast(
            app,
            REQUEST,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val zone = ZoneId.systemDefault()
        val trigger = LocalDate.now(zone).plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending)
    }
}

class DayChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        try {
            WidgetUpdater.refresh(context)
            DayChangeScheduler.ensure(context)
        } catch (error: Throwable) {
            Log.e("TodayItinerary", "跨日刷新失败", error)
        }
    }

    companion object {
        const val ACTION_ROLLOVER = "app.todayitinerary.action.DAY_ROLLOVER"
    }
}

class WidgetPinnedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != ACTION) return
        val label = intent.getStringExtra(EXTRA_LABEL) ?: "小部件"
        Toast.makeText(context, "$label 已放到桌面", Toast.LENGTH_SHORT).show()
    }

    companion object {
        const val ACTION = "app.todayitinerary.action.WIDGET_PINNED"
        const val EXTRA_LABEL = "label"
    }
}

class TaskToggleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent == null) return
        val segments = intent.data?.pathSegments
        val id = intent.getStringExtra(EXTRA_TASK_ID) ?: segments?.getOrNull(1) ?: return
        val day = intent.getStringExtra(EXTRA_DAY) ?: segments?.getOrNull(0) ?: return
        val repo = (context.applicationContext as TodayApp).repository
        repo.mutate { it.toggle(day, id) }
    }

    companion object {
        const val ACTION_TOGGLE = "app.todayitinerary.action.TOGGLE_TASK"
        const val EXTRA_TASK_ID = "task_id"
        const val EXTRA_DAY = "day"
    }
}
