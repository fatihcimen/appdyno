package dev.appdyno.agent

import android.view.KeyEvent
import android.view.accessibility.AccessibilityWindowInfo
import org.json.JSONObject

/** A window as the lock screen's check reads it: its id, its kind, whether it has the focus, and whose it is. */
data class LockWindow(val id: Int, val type: Int, val focused: Boolean, val pkg: String?)

/** What the lock screen's credential shows, by the system UI's own views. */
enum class LockEntry { KEYS, PATTERN, WAIT, NONE }

/** The lock screen's check, of what was read (pure, unit tested). */
object LockScreen {
    const val SYSTEM_UI = "com.android.systemui"

    /** The views of the system UI's credential entries, by their ids. */
    private const val ID = "$SYSTEM_UI:id/"
    val KEYS = setOf("${ID}pinEntry", "${ID}passwordEntry")
    val PATTERN = setOf("${ID}lockPatternView")

    /**
     * Why these windows, top first, are no lock screen to type on; null where they are one: the window with the focus is
     * the system UI's, as no app's can be, and over it are only windows of the system's kind and the keyboard. Which
     * of the system's kind may be there (a launcher draws API 37's navigation bar) the host reads by their window types.
     */
    fun refusal(windows: List<LockWindow>): String? {
        val at = windows.indexOfFirst { it.focused }
        if (at < 0) return "no window has the focus"
        val front = windows[at]
        if (front.type != AccessibilityWindowInfo.TYPE_SYSTEM || front.pkg != SYSTEM_UI) {
            return "the window in front is not the lock screen's"
        }
        val system = setOf(AccessibilityWindowInfo.TYPE_SYSTEM, AccessibilityWindowInfo.TYPE_INPUT_METHOD)
        if (windows.take(at).any { it.pkg != SYSTEM_UI && it.type !in system }) {
            return "another window is over the lock screen"
        }
        return null
    }

    /** What the entry is, by the ids of the views shown and whether the one that takes keys takes them now. */
    fun entryOf(ids: Set<String>, takesKeys: Boolean): LockEntry = when {
        ids.any { it in PATTERN } -> LockEntry.PATTERN
        ids.none { it in KEYS } -> LockEntry.NONE
        takesKeys -> LockEntry.KEYS
        else -> LockEntry.WAIT
    }

    /** The refusal an entry that cannot take the passcode is, in words of its own; null for one that can. */
    fun refusalOf(entry: LockEntry): AgentFailure? = when (entry) {
        LockEntry.KEYS -> null
        LockEntry.PATTERN -> AgentFailure("DEVICE_LOCKED", "its lock is a pattern, which a saved passcode cannot type")
        LockEntry.WAIT -> AgentFailure("DEVICE_LOCKED", "its lock screen says to wait before another try")
        LockEntry.NONE -> AgentFailure("DEVICE_LOCKED", "the lock screen shows no PIN or password entry")
    }
}

/**
 * The saved passcode on the keyguard's own credential entry (`passcode.type`), of which nothing is logged, kept or said:
 * the check of `LockScreen` first, then the keys one by one by the path every key goes, mapped whole before the first
 * goes; the windows are asked again after the last, and Enter goes only where they are as they were.
 */
class Passcode(private val automation: Automation, private val input: Input) {
    fun type(p: JSONObject): Reply {
        val (windows, entry) = look()
        // a pattern and a wait are refused at the check too; an entry not up yet is not, as dismissing brings it up
        if (entry != LockEntry.NONE) LockScreen.refusalOf(entry)?.let { throw it }
        val keys = OneValue.keys(p) ?: return Reply(JSONObject().put("entry", entry == LockEntry.KEYS))
        LockScreen.refusalOf(entry)?.let { throw it }
        if (!input.typeKeys(keys)) throw AgentFailure("DEVICE_LOCKED", "a character of the passcode has no key")
        // gone, as a lock screen that confirms by itself is, or changed: no Enter, and the host asks the keyguard
        if (runCatching { look().first }.getOrNull() != windows) return Reply(JSONObject().put("confirmed", false))
        input.key(KeyEvent.KEYCODE_ENTER)
        return Reply(JSONObject().put("confirmed", true))
    }

    /** The windows, top first, and what the lock screen's entry shows; a refusal where they are no lock screen. */
    private fun look(): Pair<List<LockWindow>, LockEntry> {
        val shown = automation.ua.windows.sortedByDescending { it.layer }
        val windows = shown.map { LockWindow(it.id, it.type, it.isFocused, it.root?.packageName?.toString()) }
        LockScreen.refusal(windows)?.let { throw AgentFailure("DEVICE_LOCKED", it) }
        val root = shown.first { it.isFocused }.root ?: return windows to LockEntry.NONE
        val found = (LockScreen.KEYS + LockScreen.PATTERN).flatMap { id ->
            root.findAccessibilityNodeInfosByViewId(id).map { id to it }
        }
        val takes = found.any { (id, n) -> id in LockScreen.KEYS && n.isEnabled && n.isVisibleToUser }
        return windows to LockScreen.entryOf(found.filter { (_, n) -> n.isVisibleToUser }.map { it.first }.toSet(), takes)
    }
}
