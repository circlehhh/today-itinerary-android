package app.todayitinerary.ui

import android.content.Context
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.AttributeSet
import android.view.View

/**
 * 页面底尽量让桌面壁纸透出来，只铺很淡的一层色和几团柔光。
 * 这不是网页 Liquid Glass 的实时折射。
 */
class GlassBackdropView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val orb = Paint(Paint.ANTI_ALIAS_FLAG)
    private var dark = false
    private var transparency = 100

    init {
        setWillNotDraw(false)
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        setLayerType(LAYER_TYPE_SOFTWARE, null)
        val radius = 72f * resources.displayMetrics.density
        orb.maskFilter = BlurMaskFilter(radius, BlurMaskFilter.Blur.NORMAL)
    }

    fun setLook(dark: Boolean, transparency: Int) {
        if (this.dark == dark && this.transparency == transparency) return
        this.dark = dark
        this.transparency = transparency
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val width = width.toFloat()
        val height = height.toFloat()
        val wash = GlassLook.washAlpha(transparency)
        fill.color = if (dark) Color.argb(wash, 0x08, 0x1C, 0x44) else Color.argb(wash, 0xFF, 0xFF, 0xFF)
        canvas.drawRect(0f, 0f, width, height, fill)

        orb.color = if (dark) Color.argb(0x44, 0x32, 0x91, 0xFF) else Color.argb(0x55, 0x32, 0x91, 0xFF)
        canvas.drawCircle(width * 0.9f, height * 0.06f, width * 0.42f, orb)

        orb.color = if (dark) Color.argb(0x33, 0x4A, 0x4E, 0x5A) else Color.argb(0x66, 0xFF, 0xFF, 0xFF)
        canvas.drawCircle(width * 0.02f, height * 0.2f, width * 0.5f, orb)

        orb.color = if (dark) Color.argb(0x40, 0x02, 0x45, 0x8F) else Color.argb(0x33, 0xC6, 0xC5, 0xC9)
        canvas.drawCircle(width * 0.48f, height * 0.96f, width * 0.58f, orb)
    }
}
