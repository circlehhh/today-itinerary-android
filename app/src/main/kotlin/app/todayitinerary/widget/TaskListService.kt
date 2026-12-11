package app.todayitinerary.widget

import android.content.Intent
import android.net.Uri
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import app.todayitinerary.R
import app.todayitinerary.TodayApp
import app.todayitinerary.data.Task
import app.todayitinerary.ui.GlassColors
import java.time.LocalDate

/**
 * 列表走 RemoteViewsService。这是桌面宿主从很早就能绑定的做法。
 * 每一行的对勾用填充 Intent，模板在 WidgetUpdater 里，必须保持可变。
 */
class TaskListService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
        return TaskListFactory(applicationContext)
    }
}

private class TaskListFactory(
    private val context: android.content.Context,
) : RemoteViewsService.RemoteViewsFactory {
    private val repository = (context.applicationContext as TodayApp).repository
    private var tasks: List<Task> = emptyList()
    private var day: String = LocalDate.now().toString()
    private var dark: Boolean = false

    override fun onCreate() {
        reload()
    }

    override fun onDataSetChanged() {
        reload()
    }

    override fun onDestroy() {
        tasks = emptyList()
    }

    override fun getCount(): Int = tasks.size

    override fun getViewAt(position: Int): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_task_item)
        val task = tasks.getOrNull(position) ?: return views
        val text = GlassColors.text(dark)
        val muted = GlassColors.muted(dark)
        views.setImageViewResource(
            R.id.check,
            if (task.done) R.drawable.ic_check_on else R.drawable.ic_check_off,
        )
        views.setContentDescription(
            R.id.check,
            context.getString(if (task.done) R.string.mark_undone else R.string.mark_done),
        )
        val title: CharSequence = if (task.done && task.title.isNotEmpty()) {
            SpannableString(task.title).apply {
                setSpan(StrikethroughSpan(), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        } else {
            task.title
        }
        views.setTextViewText(R.id.title, title)
        views.setTextColor(R.id.title, if (task.done) muted else text)
        val meta = listOfNotNull(
            task.time?.takeIf { it.isNotBlank() },
            task.note.replace('\n', ' ').trim().takeIf { it.isNotEmpty() },
        ).joinToString("  ")
        if (meta.isEmpty()) {
            views.setViewVisibility(R.id.meta, View.GONE)
        } else {
            views.setViewVisibility(R.id.meta, View.VISIBLE)
            views.setTextViewText(R.id.meta, meta)
            views.setTextColor(R.id.meta, muted)
        }
        val fill = Intent().apply {
            putExtra(TaskToggleReceiver.EXTRA_TASK_ID, task.id)
            putExtra(TaskToggleReceiver.EXTRA_DAY, day)
            data = Uri.parse("todayitinerary://toggle/${Uri.encode(day)}/${Uri.encode(task.id)}")
        }
        views.setOnClickFillInIntent(R.id.check, fill)
        return views
    }

    override fun getLoadingView(): RemoteViews? = null

    override fun getViewTypeCount(): Int = 1

    override fun getItemId(position: Int): Long {
        return tasks.getOrNull(position)?.id?.hashCode()?.toLong() ?: position.toLong()
    }

    override fun hasStableIds(): Boolean = true

    private fun reload() {
        val snapshot = repository.snapshot()
        dark = snapshot.isDark()
        day = LocalDate.now().toString()
        tasks = snapshot.tasks(day)
    }
}
