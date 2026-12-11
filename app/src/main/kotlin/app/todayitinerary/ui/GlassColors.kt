package app.todayitinerary.ui

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable

/** 取自 Liquid Glass 的浅色 / 深色色板。深色背景用浅字，浅色背景用深字。 */
internal object GlassColors {
    val textLight = 0xFF1D1D1F.toInt()
    val textDark = 0xFFF5F5F7.toInt()
    val mutedLight = 0xFF6E6E75.toInt()
    val mutedDark = 0xFF8D8D95.toInt()
    val surfaceLight = 0xFFDEDFE2.toInt()
    val surfaceDark = 0xFF17181C.toInt()
    val accent = 0xFF3291FF.toInt()
    val danger = 0xFFC4554D.toInt()

    fun text(dark: Boolean): Int = if (dark) textDark else textLight

    fun muted(dark: Boolean): Int = if (dark) mutedDark else mutedLight

    fun surface(dark: Boolean): Int = if (dark) surfaceDark else surfaceLight
}

/**
 * transparency 100 仍是偏透的玻璃，不是实心。数值越低越透。
 * 边缘高光不跟着变淡，用来保住清晰度和立体感。
 */
internal object GlassLook {
    fun fillAlpha(transparency: Int): Int {
        val t = transparency.coerceIn(0, 100) / 100f
        return (46 + t * 96).toInt()
    }

    fun washAlpha(transparency: Int): Int {
        val t = transparency.coerceIn(0, 100) / 100f
        return (16 + t * 40).toInt()
    }

    fun fillColor(dark: Boolean, transparency: Int): Int {
        val alpha = fillAlpha(transparency)
        return if (dark) {
            Color.argb(alpha, 0x12, 0x36, 0x6C)
        } else {
            Color.argb(alpha, 0xF5, 0xF8, 0xFD)
        }
    }

    fun strokeColor(dark: Boolean): Int {
        return if (dark) 0xE0FFFFFF.toInt() else 0xF5FFFFFF.toInt()
    }

    fun panel(context: Context, dark: Boolean, transparency: Int): GradientDrawable {
        val density = context.resources.displayMetrics.density
        return GradientDrawable().apply {
            cornerRadius = 28f * density
            setColor(fillColor(dark, transparency))
            setStroke((1.7f * density).toInt().coerceAtLeast(2), strokeColor(dark))
        }
    }
}
