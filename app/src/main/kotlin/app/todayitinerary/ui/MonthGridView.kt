package app.todayitinerary.ui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import java.time.LocalDate
import java.time.YearMonth

/**
 * 周日开头的当月格子。今天用圆角描边，选中的其他日子用淡底。文字没有发光。
 */
class MonthGridView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {
    var month: YearMonth = YearMonth.now()
        set(value) {
            field = value
            invalidate()
        }
    var selected: LocalDate = LocalDate.now()
        set(value) {
            field = value
            invalidate()
        }
    var today: LocalDate = LocalDate.now()
        set(value) {
            field = value
            invalidate()
        }
    var dark: Boolean = true
        set(value) {
            field = value
            invalidate()
        }
    var onPick: ((LocalDate) -> Unit)? = null

    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val box = RectF()

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val cell = width / 7f
        val height = (cell * 0.92f * 7f).toInt().coerceAtLeast((28f * resources.displayMetrics.density * 7f).toInt())
        setMeasuredDimension(width, height)
    }

    override fun onDraw(canvas: Canvas) {
        val cellW = width / 7f
        val cellH = height / 7f
        val density = resources.displayMetrics.density
        headerPaint.textSize = cellH * 0.38f
        textPaint.textSize = cellH * 0.46f
        headerPaint.color = if (dark) 0xFFC5CEDD.toInt() else 0xFF6A6A72.toInt()
        textPaint.color = if (dark) 0xFFF4F7FB.toInt() else 0xFF1D1D1F.toInt()
        strokePaint.color = if (dark) 0xF2FFFFFF.toInt() else 0xFF1D1D1F.toInt()
        strokePaint.strokeWidth = 1.4f * density
        fillPaint.color = if (dark) 0x55FFFFFF else 0x22000000
        val headers = arrayOf("日", "一", "二", "三", "四", "五", "六")
        for (column in headers.indices) {
            canvas.drawText(headers[column], cellW * column + cellW / 2f, headerBaseline(cellH), headerPaint)
        }
        val first = month.atDay(1)
        val lead = first.dayOfWeek.value % 7
        val days = month.lengthOfMonth()
        for (index in 0 until days) {
            val slot = lead + index
            val column = slot % 7
            val row = slot / 7 + 1
            val date = month.atDay(index + 1)
            val cx = cellW * column + cellW / 2f
            val cy = cellH * row + cellH / 2f
            val radius = cellH * 0.28f
            if (date == selected && date != today) {
                box.set(cx - radius, cy - radius * 0.85f, cx + radius, cy + radius * 0.85f)
                canvas.drawRoundRect(box, radius, radius, fillPaint)
            }
            if (date == today) {
                box.set(cx - radius, cy - radius * 0.82f, cx + radius, cy + radius * 0.82f)
                canvas.drawRoundRect(box, 8f * density, 8f * density, strokePaint)
            }
            canvas.drawText((index + 1).toString(), cx, cy - (textPaint.ascent() + textPaint.descent()) / 2f, textPaint)
        }
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.action != MotionEvent.ACTION_UP) return true
        val date = dateAt(event.x, event.y) ?: return true
        onPick?.invoke(date)
        return true
    }

    private fun dateAt(x: Float, y: Float): LocalDate? {
        val cellW = width / 7f
        val cellH = height / 7f
        val column = (x / cellW).toInt()
        val row = (y / cellH).toInt()
        if (column !in 0..6 || row !in 1..6) return null
        val slot = (row - 1) * 7 + column
        val lead = month.atDay(1).dayOfWeek.value % 7
        val day = slot - lead + 1
        if (day !in 1..month.lengthOfMonth()) return null
        return month.atDay(day)
    }

    private fun headerBaseline(cellH: Float): Float {
        return cellH / 2f - (headerPaint.ascent() + headerPaint.descent()) / 2f
    }
}
