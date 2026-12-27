package dev.appdyno.agent

/** The wait for a field to take the focus (pure, unit tested). */
object FocusWait {
    /**
     * `look`, every 40 ms, until it finds the field; null once `deadline` passes. A device that stalled (a starved
     * emulator, an app that did not answer for seconds) spent the wait without looking: that time does not count (A/B
     * runs 3b9df4d5, 64985b2a: a 4 s stall ended it). A cancel ends it as CANCELLED: a wait that ended so is no field
     * that would not take the focus, which the caller makes up for with another tap or keys typed blind.
     */
    fun <T : Any> until(deadline: Long, cancelled: () -> Boolean, now: () -> Long, sleep: (Long) -> Unit, look: (polls: Int) -> T?): T? {
        var polls = 0
        var end = deadline
        var last = now()
        while (!cancelled()) {
            look(polls++)?.let { return it }
            val t = now()
            if (t - last > TextInput.STALL_MS) end = minOf(end + t - last, deadline + TextInput.MAX_STALL_MS)
            last = t
            if (t >= end) return null
            sleep(40)
        }
        throw AgentFailure("CANCELLED", "the host no longer waits for it")
    }

    /**
     * The view with the input focus as the system names it over every window, or the app's `own` where that is a button of
     * the keyboard's: Enter with the keyboard up gave the focus to one, on Android 17, until the app was closed. A typing
     * then waited its five seconds for a focus that the app's window had all the while.
     */
    fun <F : Any> inApp(found: F?, keyboards: (F) -> Boolean, own: () -> F?): F? = if (found != null && keyboards(found)) own() else found

    /** How long an editor the app draws must hold the focus before it is typed into: a tapped field tells its focus later. */
    const val DRAWN_MS = 500L

    /** The same for a field that says it has no focus, as one with a tap of its own does: a slow one tells it in time. */
    const val SILENT_MS = 1_000L

    /**
     * One look of the wait: `field`, the field with the focus, where it is one `meant`; else, where no field has it,
     * `drawn`, an editor the app draws with the focus (Saber's page, Flutter's rich text) or the field at the point that
     * says it has none, once `steady` has seen it long enough. Never while a field has the focus, as the field typed before still has it after a tap in Chrome.
     */
    fun <F : Any> look(field: F?, meant: (F) -> Boolean, drawn: () -> F?, steady: Steady<F>, now: Long): F? = if (field != null) field.takeIf(meant).also { steady.of(now, null) } else steady.of(now, drawn())

    /** What a look finds, once it has found it at each look for `holdMs`. */
    class Steady<F : Any>(private val holdMs: (F) -> Long) {
        private var seen: F? = null
        private var since = 0L

        fun of(now: Long, found: F?): F? {
            if (found != seen) since = now
            seen = found
            return found?.takeIf { now - since >= holdMs(it) }
        }
    }
}

/** Which editable node a point means (pure, unit tested): boxes are left, top, right, bottom. */
object EditablePick {
    /** The most times a holder's area may be its field's and still be that field's own: a text-input layout is 2 to 3. */
    const val HOLDER_AREA = 8

    /** `control`: the element takes a touch of its own (clickable). */
    fun under(boxes: List<IntArray>, parents: List<Int>, editable: List<Boolean>, control: List<Boolean>, x: Int, y: Int): Int? {
        fun inside(i: Int) = boxes[i].let { x >= it[0] && x < it[2] && y >= it[1] && y < it[3] }
        fun area(i: Int) = boxes[i].let { (it[2] - it[0]).toLong() * (it[3] - it[1]) }
        fun under(i: Int, a: Int): Boolean {
            var p = parents[i]
            while (p >= 0) {
                if (p == a) return true
                p = parents[p]
            }
            return false
        }
        val fields = editable.indices.filter { editable[it] }
        fields.filter { inside(it) }.minByOrNull { area(it) }?.let { return it }
        // the smallest element under the point that holds fields: its only one, where that element is the field's own,
        // never a guess among several. Not past a control the point is on, which the touch meant, nor up to a screen or a
        // page that holds one field elsewhere (Saber's note, 44 times its title, whose text went into the title)
        for (c in boxes.indices.filter { inside(it) }.sortedBy { area(it) }) {
            val held = fields.filter { under(it, c) }
            if (held.isEmpty()) {
                if (control[c]) return null
                continue
            }
            return held.singleOrNull()?.takeIf { area(c) <= HOLDER_AREA * area(it) }
        }
        return null
    }
}

/** The field a typing at a tapped point goes into, through the waits of `TextInput.set` (pure, unit tested). */
object TapFocus {
    /**
     * The field with the focus, waited for (`wait`) until a third of `timeoutMs` from `start`; then the field at the point,
     * `pick`, asked for it (`focus`) and waited for until two thirds; then the point tapped again (`retap`) and waited for
     * to the end. `old`, the field that had the focus before the tap where the tap was not on it, is passed over: still
     * focused after the tap, it is a focus the app has not moved yet (Chrome tells a new one late), and the text would go
     * into the field typed before. It is meant only where `pick` names it, as a layout's helper text names its field.
     */
    fun <F : Any> field(
        old: F?,
        start: Long,
        timeoutMs: Long,
        wait: (deadline: Long, meant: (F) -> Boolean) -> F?,
        pick: () -> F?,
        focus: (F) -> Unit,
        retap: () -> Unit,
    ): F? {
        val meant = { f: F -> f != old }
        wait(start + timeoutMs / 3, meant)?.let { return it }
        val p = pick()
        if (p != null && p == old) return p
        p?.let(focus)
        wait(start + timeoutMs * 2 / 3, meant)?.let { return it }
        retap()
        return wait(start + timeoutMs, meant)
    }
}
