package dev.appdyno.agent

import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo

/** What a node's rendering info gave; each null where the app gives none. Colours as `0xAARRGGBB`. */
class RenderingInfo(val px: Float?, val unit: Int?, val text: Int?, val bg: Int?, val alpha: Float?)

/**
 * How the app draws a node, from the platform's rendering info (one call to the app per node): a text's size in px
 * and its unit (API 30), and from API 37 its text colour, its background where that is one colour, and its opacity.
 * The platform gives 0 for a colour not set or not known and -1 for an opacity not known: each is null here.
 */
object Rendering {
    /** Colours are given from API 37: below it no node but a text's says anything of note. */
    val colours: Boolean get() = Build.VERSION.SDK_INT >= 37

    fun of(n: AccessibilityNodeInfo): RenderingInfo? {
        if (Build.VERSION.SDK_INT < 30) return null
        val key = AccessibilityNodeInfo.EXTRA_DATA_RENDERING_INFO_KEY
        if (!n.availableExtraData.contains(key)) return null
        val r = try {
            if (!n.refreshWithExtraData(key, Bundle())) return null
            n.extraRenderingInfo ?: return null
        } catch (_: RuntimeException) {
            return null
        }
        val px = r.textSizeInPx.takeIf { it > 0f }
        val unit = r.textSizeUnit.takeIf { it >= 0 }
        if (Build.VERSION.SDK_INT < 37) return px?.let { RenderingInfo(it, unit, null, null, null) }
        return RenderingInfo(px, unit, r.textColor.takeIf { it != 0 }, r.backgroundColor.takeIf { it != 0 }, r.alpha.takeIf { it >= 0f })
    }
}
