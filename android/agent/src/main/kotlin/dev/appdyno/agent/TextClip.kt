package dev.appdyno.agent

import android.graphics.Rect
import android.graphics.RectF
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo
import kotlin.math.abs

/**
 * Text a screen does not show whole, from the platform's character locations of a text node (one call to
 * the app per node). A character is hidden when it has no visible place (cut by its frame, a line past the
 * last one shown), no width, or the very place of an earlier character on its line (an ellipsis replaced
 * it: the characters after it collapse onto one point). Spaces and format characters never count.
 */
object TextClip {
    /** At most this many characters of a text are located. */
    const val MAX_CHARS = 500

    /**
     * Hidden characters of `text`, given each located character's [left, top, right, bottom] (null: not shown). None where
     * every character stands at one place: that is the text's own box given for each, as a web view gives it, and no
     * place of a character is known; and of a row that is only `shifted` in its `frame`.
     */
    fun hidden(text: CharSequence, boxes: List<FloatArray?>, frame: FloatArray? = null): Int {
        var n = 0
        var missing = 0
        val shown = ArrayList<FloatArray>()
        val places = HashSet<Long>()
        for (i in boxes.indices) {
            if (i >= text.length) break
            val c = text[i]
            if (Character.isWhitespace(c) || Character.getType(c) == Character.FORMAT.toInt()) continue
            val b = boxes[i]
            if (b == null || b[2] - b[0] < 0.5f) {
                n++
                if (b == null) missing++
                continue
            }
            shown += b
            val place = (Math.round(b[0]).toLong() shl 32) or (Math.round(b[1]).toLong() and 0xffffffffL)
            if (!places.add(place)) n++
        }
        val oneBox = shown.size > 1 && places.size == 1 && n == shown.size - 1
        val whole = oneBox || (frame != null && n > 0 && n == missing && shifted(missing, shown, frame))
        return if (whole) 0 else n
    }

    /**
     * Whether a row whose end is missing at its frame's right edge is only placed wrongly. Compose places the characters
     * of a centred text from the free room of the wider row it was laid out in, and leaves out those that so run out of
     * the frame. They fit in the room it left before them, and a row that is cut leaves none.
     */
    private fun shifted(missing: Int, shown: List<FloatArray>, frame: FloatArray): Boolean {
        if (shown.isEmpty() || shown.any { it[1] != shown[0][1] }) return false
        val left = shown.minOf { it[0] }
        val right = shown.maxOf { it[2] }
        return abs(right - frame[2]) < 1f && missing * (right - left) / shown.size <= left - frame[0]
    }

    /** Characters located and hidden of one node; null where the app gives no character locations. */
    fun of(n: AccessibilityNodeInfo): Pair<Int, Int>? {
        val text = n.text ?: return null
        val key = AccessibilityNodeInfo.EXTRA_DATA_TEXT_CHARACTER_LOCATION_KEY
        if (text.isEmpty() || !n.availableExtraData.contains(key)) return null
        val len = minOf(text.length, MAX_CHARS)
        val args = Bundle().apply {
            putInt(AccessibilityNodeInfo.EXTRA_DATA_TEXT_CHARACTER_LOCATION_ARG_START_INDEX, 0)
            putInt(AccessibilityNodeInfo.EXTRA_DATA_TEXT_CHARACTER_LOCATION_ARG_LENGTH, len)
        }
        val boxes = try {
            if (!n.refreshWithExtraData(key, args)) return null
            @Suppress("DEPRECATION")
            n.extras.getParcelableArray(key) ?: return null
        } catch (_: RuntimeException) {
            return null
        }
        val frame = Rect().also(n::getBoundsInScreen)
        return len to hidden(
            text,
            boxes.map { r -> (r as RectF?)?.let { floatArrayOf(it.left, it.top, it.right, it.bottom) } },
            floatArrayOf(frame.left.toFloat(), frame.top.toFloat(), frame.right.toFloat(), frame.bottom.toFloat()),
        )
    }
}
