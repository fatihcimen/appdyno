package dev.appdyno.agent

import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import java.util.concurrent.Callable
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class CWindow(
    /** The platform's window id (-1: not known): a new activity or dialog is a new window. */
    val id: Int,
    val type: Int,
    val pkg: String?,
    val layer: Int,
    val bounds: Rect,
    val active: Boolean,
    val focused: Boolean,
    /** Fills the display at rest, on a release with getBoundsInWindow: `bounds` is that place. */
    val fills: Boolean = false,
    /** Drawn smaller than it is, on its way (`Slide.scaled`): its places are not those at rest. */
    val scaled: Boolean = false,
    /** Its root's box on the screen, and in the window (API 34; empty before): at rest, a window that fills has them alike. */
    val rootScreen: Rect = Rect(),
    val rootWindow: Rect = Rect(),
    /** The box of its region as the platform told it, on its way too: what lies wholly out of it comes as not shown. */
    val region: Rect = bounds,
) {
    /** How far from its resting place it is: as reported, then as the walk finds it (a node's place on the screen against its place in the window). */
    var offsetX = 0
    var offsetY = 0
    val sliding: Boolean get() = offsetX != 0 || offsetY != 0
}

private const val TYPE_IME = 2
private const val TYPE_SYSTEM = 3
private const val TYPE_OVERLAY = 4
private const val SYSTEM_UI = "com.android.systemui"

class Capture(
    val windows: List<CWindow>,
    val nodes: List<CNode>,
    val truncated: Boolean,
    val elapsedMs: Long,
    private val display: DisplayInfo,
    /** Visible nodes of a sliding window whose resting place could not be worked out. */
    val unplaced: Int = 0,
    private val tagged: List<Pair<Int, AccessibilityNodeInfo>> = emptyList(),
    /** Nodes a limit is known to have left out; `truncated` with none of them: some could not be read. */
    val left: Int = 0,
) {
    /**
     * Compose test tags by node, for nodes with no resource id: not layout, and each is a call to the app, so
     * only an answer asks for them, within TAGS_MS.
     */
    val tags: Map<Int, String> by lazy {
        val end = SystemClock.uptimeMillis() + TreeCapture.TAGS_MS
        val out = HashMap<Int, String>()
        for ((i, n) in tagged) {
            if (SystemClock.uptimeMillis() > end) break
            try {
                if (n.refreshWithExtraData(TreeCapture.TEST_TAG, Bundle())) n.extras.getCharSequence(TreeCapture.TEST_TAG)?.let { out[i] = it.toString() }
            } catch (_: RuntimeException) {
                // a node gone meanwhile has no tag to give
            }
        }
        out
    }

    /** The digest of the app's and the system dialogs' windows (status bar, keyboard and overlays left out). */
    val hash: String by lazy { LayoutHash.of(appNodes) }

    private fun appWindow(w: CWindow) = w.type != TYPE_IME && w.type != TYPE_OVERLAY &&
        !(w.type == TYPE_SYSTEM && (w.pkg == SYSTEM_UI || w.bounds.let { Slide.strip(it.left, it.top, it.right, it.bottom, display) }))

    /** A node of the app's or a system dialog's window (not the status bar, the keyboard, an overlay). */
    fun inApp(n: CNode) = appWindow(windows[n.window])

    /** Nothing read of a screen's window: between two screens, a dark screen, an app that does not answer. */
    val noApp: Boolean by lazy { nodes.none { n -> windows[n.window].let { Slide.hasScreen(it.type, it.bounds.left, it.bounds.top, it.bounds.right, it.bounds.bottom, display) } } }

    /** Some window on it is still on its way to the place the answer gives. */
    val sliding: Boolean get() = windows.any { it.sliding }

    /** In a transition the places in this read may not be those at rest: another shape of window, or virtual nodes. */
    val restUnknown: Boolean get() = unplaced > 0 || windows.any { it.type == AccessibilityWindowInfo.TYPE_APPLICATION && !it.fills }

    /** A point on a window that is not the app's (a key of the keyboard, the status bar). */
    fun onOtherWindow(x: Int, y: Int) = windows.any { !appWindow(it) && it.bounds.contains(x, y) }

    /** The nodes of the app's and the system dialogs' windows. */
    val appNodes: List<CNode> by lazy { nodes.filter(::inApp) }

    fun sameLayout(other: Capture) = LayoutHash.same(appNodes, other.appNodes)

    /** Those nodes with each one's parent among them: a window's nodes are all the app's or none is. */
    val layout: Layout by lazy {
        val at = IntArray(nodes.size) { -1 }
        var next = 0
        for ((i, n) in nodes.withIndex()) if (inApp(n)) at[i] = next++
        val parents = IntArray(next)
        for ((i, n) in nodes.withIndex()) if (at[i] >= 0) parents[at[i]] = if (n.parent >= 0) at[n.parent] else -1
        Layout(appNodes, parents)
    }

    /**
     * The screen is not done: no app window, an indeterminate progress bar shows (a spinner, a loading bar), or an
     * app window sticks out of the display and its nodes' resting places are not known (a window sliding in
     * or out: its reported place stays at a midway point until the animation ends).
     */
    val busy: Boolean by lazy {
        noApp || unplaced > 0 || nodes.any { it.flags and Flags.VISIBLE != 0 && it.indeterminate } || windows.any(::outside)
    }

    private fun outside(w: CWindow) = w.type == AccessibilityWindowInfo.TYPE_APPLICATION && Slide.outside(w.bounds.left, w.bounds.top, w.bounds.right, w.bounds.bottom, display)

    /**
     * The windows whose places may not be those the screen comes to rest at, by id and where they are: drawn smaller than
     * they are (an app coming to the front grows from the launcher, a dialog grows in; an app the system scales to fit
     * stays so), sticking out of the display, sliding with nodes that have no place in them, or filling the display with
     * no slide found in its nodes while its root stands elsewhere than its place (`Slide.short`).
     */
    val restless: List<String> by lazy {
        val keyboard = windows.any { it.type == TYPE_IME }
        windows.filter {
            (it.scaled && appWindow(it)) || outside(it) || (unplaced > 0 && it.sliding) ||
                (it.fills && !it.sliding && Slide.short(it.rootScreen, it.rootWindow, keyboard))
        }.map { "${it.id} ${it.bounds.left},${it.bounds.top},${it.bounds.right},${it.bounds.bottom} ${it.offsetX},${it.offsetY}" }
    }
}

/** Windows in a transition (pure, unit tested). */
object Slide {
    /** A band along an edge of the display: the status bar, a gesture handle, the handle of a maker's edge panel. */
    fun strip(left: Int, top: Int, right: Int, bottom: Int, d: DisplayInfo) = (bottom - top < d.height / 8 && (top == 0 || bottom == d.height)) ||
        (right - left < d.width / 8 && (left == 0 || right == d.width))

    /**
     * A window that is a screen: an application's, or a system one (a shade, a keyguard, a dialog such as "not
     * responding") that is not a strip. Between two screens only the strips are there, for 100 to 500 ms.
     */
    fun hasScreen(type: Int, left: Int, top: Int, right: Int, bottom: Int, d: DisplayInfo) = type == AccessibilityWindowInfo.TYPE_APPLICATION ||
        (type == AccessibilityWindowInfo.TYPE_SYSTEM && !strip(left, top, right, bottom, d))

    /**
     * A box on the screen wholly out of its window's region: the platform says it does not show, whatever the app says. The
     * region is not always cut to the display: a Xiaomi's, a whole width beside it, held every node, each with the app's word.
     */
    fun cutOff(left: Int, top: Int, right: Int, bottom: Int, region: Rect) = right <= region.left || bottom <= region.top || left >= region.right || top >= region.bottom

    /**
     * Whether node `i`, at its resting place `dx`, `dy` from where it is now and said not to show, will: the slide cut it
     * off, and what holds it shows. What the app keeps invisible holds nothing that shows, a drawer faded out for one.
     */
    fun showsAtRest(nodes: List<CNode>, i: Int, dx: Int, dy: Int, region: Rect): Boolean {
        val n = nodes[i]
        val held = n.parent < 0 || nodes[n.parent].flags and Flags.VISIBLE != 0
        return held && n.flags and Flags.VISIBLE == 0 && cutOff(n.left + dx, n.top + dy, n.right + dx, n.bottom + dy, region)
    }

    fun outside(left: Int, top: Int, right: Int, bottom: Int, d: DisplayInfo) = left < 0 || top < 0 || right > d.width || bottom > d.height

    /**
     * A window drawn smaller than it is, as a transition grows it: its root on the screen, against its size in the window
     * (API 34; empty before), shrunk alike both ways. A slide or a pan cuts one side off, and a pixel is the matrix's rounding.
     */
    fun scaled(screenW: Int, screenH: Int, windowW: Int, windowH: Int): Boolean {
        if (windowW <= 0 || windowH <= 0 || screenW <= 0 || screenH <= 0) return false
        val x = screenW.toDouble() / windowW
        val y = screenH.toDouble() / windowH
        return x < 0.99 && y < 0.99 && kotlin.math.abs(x - y) < 0.02
    }

    /**
     * A root standing elsewhere on the screen than in its window, which fills the display: at rest the two are one, and
     * a transition's last frame can leave them a pixel apart with no node off its place to show the slide, as a back's
     * left the root of the window coming in at (0,0,1079,2400) of 1080 on an emulator drawing in software. A keyboard's
     * pan moves a window up at rest, so with one up only a difference across counts.
     */
    fun short(screen: Rect, window: Rect, keyboard: Boolean) = screen.left != window.left || screen.right != window.right ||
        (!keyboard && (screen.top != window.top || screen.bottom != window.bottom))

    /**
     * An application window of the display's size: it slides at most, and comes to rest filling the display, where a place in the window is the place on the screen. Not known
     * for any other shape, nor without `getBoundsInWindow` (API 34).
     */
    fun fills(type: Int, width: Int, height: Int, d: DisplayInfo, sdk: Int = Build.VERSION.SDK_INT) = sdk >= 34 && type == AccessibilityWindowInfo.TYPE_APPLICATION &&
        kotlin.math.abs(width - d.width) <= 2 && kotlin.math.abs(height - d.height) <= 2
}

/**
 * Reads every interactive window's tree. Each node read that misses the client cache is a call the app
 * answers on its UI thread; a busy app interrupts the default prefetch after almost every node, so the
 * walk asks for uninterruptible breadth-first prefetch (one call returns a node and its next descendants)
 * and reads the children of a tree level in parallel (a read of an app that would not go quiet yields to it
 * instead), those of what shows first (`walk`). The cache is cleared first: an in-place screen swap does not always invalidate it.
 */
class TreeCapture(private val automation: Automation) {

    private val pool: ExecutorService = Executors.newFixedThreadPool(PARALLEL) { r ->
        Thread(r, "appdyno-tree").apply { isDaemon = true }
    }

    /**
     * `yielding`: the app did not go quiet before this read (starting, animating): the prefetch then yields to
     * its own work, as one that never yields can hold a starting app's UI thread against its input (ANRs at
     * app start in the A/B). Slower on a busy app; a quiet app is read uninterrupted.
     */
    fun capture(
        maxDepth: Int = 128,
        maxNodes: Int = 5_000,
        budgetMs: Long = 8_000,
        yielding: Boolean = false,
        /** Each framework node with its index, while the walk still holds it (a11y.read's). */
        onNode: ((Int, AccessibilityNodeInfo) -> Unit)? = null,
    ): Capture {
        val start = SystemClock.uptimeMillis()
        val ua = automation.ua
        val display = Platform.display()
        automation.clearCache()
        val prefetch = when {
            // no call takes the flags below 33
            Build.VERSION.SDK_INT < 33 -> 0

            yielding -> AccessibilityNodeInfo.FLAG_PREFETCH_DESCENDANTS_BREADTH_FIRST

            else -> AccessibilityNodeInfo.FLAG_PREFETCH_DESCENDANTS_BREADTH_FIRST or AccessibilityNodeInfo.FLAG_PREFETCH_UNINTERRUPTIBLE
        }
        val windows = mutableListOf<CWindow>()
        val roots = mutableListOf<Pair<AccessibilityNodeInfo, Int>>()
        val list: List<AccessibilityWindowInfo> = try {
            ua.windows.sortedBy { it.layer }
        } catch (_: Throwable) {
            emptyList()
        }
        for (w in list) {
            val root = (if (Build.VERSION.SDK_INT >= 33) w.getRoot(prefetch) else w.root) ?: continue
            val b = Rect().also { w.getBoundsInScreen(it) }
            // by its root's place in it: the window's own bounds are its touchable region, some other shape at times
            val inIt = Rect().also { if (Build.VERSION.SDK_INT >= 34) root.getBoundsInWindow(it) }
            val fills = Slide.fills(w.type, inIt.width(), inIt.height(), display)
            val onScreen = Rect().also { root.getBoundsInScreen(it) }
            val scaled = Slide.scaled(onScreen.width(), onScreen.height(), inIt.width(), inIt.height())
            val window = CWindow(w.id, w.type, root.packageName?.toString(), w.layer, if (fills) Rect(0, 0, display.width, display.height) else b, w.isActive, w.isFocused, fills, scaled, onScreen, inIt, b)
            if (fills) {
                window.offsetX = b.left
                window.offsetY = b.top
            }
            windows += window
            roots += root to windows.size - 1
        }
        if (roots.isEmpty()) {
            val root = ua.rootInActiveWindow
                ?: throw noWindow(Platform.display().on)
            val b = Rect().also { root.getBoundsInScreen(it) }
            windows += CWindow(-1, AccessibilityWindowInfo.TYPE_APPLICATION, root.packageName?.toString(), 0, b, true, true)
            roots += root to 0
        }

        // all the walk's own: a lane given up goes on with its capture beside the next lane's
        val failedReads = AtomicInteger()
        val inWindow = ArrayList<Rect?>()
        val tagged = ArrayList<Pair<Int, AccessibilityNodeInfo>>()
        val nodes = ArrayList<CNode>(512)
        val left = walk(
            roots.map { (n, w) -> Held(n, -1, w) },
            WalkLimits(maxDepth, maxNodes) { SystemClock.uptimeMillis() - start > budgetMs },
            { it.node.childCount },
            { item ->
                val n = item.node
                item.index = nodes.size
                onNode?.invoke(item.index, n)
                // a local field of the node, no call to the app: one read tells a test tag and Compose's own nodes
                val extra = n.availableExtraData
                if (n.viewIdResourceName == null && TEST_TAG in extra) tagged += item.index to n
                val copied = copy(n, item.parent, item.window, windows[item.window], inWindow).also { it.flags = it.flags or composeFlag(extra) }
                nodes += copied
                copied.flags and Flags.VISIBLE != 0
            },
            { children(it, prefetch, failedReads) },
        )
        val unplaced = toRest(windows, nodes, inWindow)
        // a node with no place in a sliding window is where it is now, and its view where it comes to rest
        Hosted.cut(nodes) { !windows[nodes[it].window].sliding || inWindow[it]?.let { p -> p != Rect() } ?: true }
        return Capture(windows, nodes, left > 0 || failedReads.get() > 0, SystemClock.uptimeMillis() - start, display, unplaced, tagged, left)
    }

    /** A node the walk holds, its parent's index and its window's; `index`: its own, once it is taken. */
    private class Held(val node: AccessibilityNodeInfo, val parent: Int, val window: Int) {
        var index = -1
    }

    private fun children(level: List<Held>, prefetch: Int, failedReads: AtomicInteger): List<Held> {
        val wanted = level.flatMap { item -> (0 until item.node.childCount).map { item to it } }
        // a node the app cannot give (a web view rebuilding its virtual tree) is left out, not fatal, and counted: a web
        // view whose tree is not up yet comes as null, and a page that stood on the screen was read as an empty frame
        val read: (Pair<Held, Int>) -> AccessibilityNodeInfo? = { (of, child) ->
            val got = try {
                if (Build.VERSION.SDK_INT >= 33) of.node.getChild(child, prefetch) else of.node.getChild(child)
            } catch (_: RuntimeException) {
                null
            }
            if (got == null) failedReads.incrementAndGet()
            got
        }
        val got: List<AccessibilityNodeInfo?> = if (wanted.size <= PARALLEL) {
            wanted.map(read)
        } else {
            pool.invokeAll(wanted.map { Callable { read(it) } }).map { it.get() }
        }
        return got.mapIndexedNotNull { i, child -> child?.let { Held(it, wanted[i].first.index, wanted[i].first.window) } }
    }

    /**
     * Sliding windows' nodes, from where they are now to where they come to rest: the place in the window (`inWindow`,
     * by index; null: their window does not fill the display), and the visibility the rest will give. How many visible
     * nodes have no such place (virtual ones: Compose, a web view).
     */
    private fun toRest(windows: List<CWindow>, nodes: List<CNode>, inWindow: List<Rect?>): Int {
        // a keyboard panning the window moves it up with no transition running
        if (windows.any { it.type == TYPE_IME }) for (w in windows) if (w.offsetX == 0) w.offsetY = 0
        if (windows.none { it.sliding }) return 0
        var unplaced = 0
        for ((i, n) in nodes.withIndex()) {
            val w = windows[n.window]
            if (!w.sliding) continue
            val p = inWindow[i]!!
            val visible = n.flags and Flags.VISIBLE != 0
            if (p.left == 0 && p.top == 0 && p.right == 0 && p.bottom == 0) {
                if (visible && n.right > n.left && n.bottom > n.top) unplaced++
                continue
            }
            // clipped away it comes with its edges crossed: empty, as the walk sends it (the screen's matrix uncrosses them)
            n.left = p.left
            n.top = p.top
            n.right = maxOf(p.right, p.left)
            n.bottom = maxOf(p.bottom, p.top)
            val empty = n.right == n.left || n.bottom == n.top
            n.flags = when {
                // under a window above (the status bar's background) it will not be visible
                visible && windows.drop(n.window + 1).any { it.bounds.contains(n.left, n.top, n.right, n.bottom) } -> n.flags and Flags.VISIBLE.inv()

                !empty && Slide.showsAtRest(nodes, i, w.offsetX, w.offsetY, w.region) -> n.flags or Flags.VISIBLE

                else -> n.flags
            }
        }
        return unplaced
    }

    private fun copy(n: AccessibilityNodeInfo, parent: Int, windowIndex: Int, w: CWindow, inWindow: MutableList<Rect?>): CNode {
        // a node below or beside the screen comes back with its far edge clipped to the screen, before its
        // near one (top 2453, bottom 2400): it is sent as empty there, never with a negative size
        val r = Rect().also { n.getBoundsInScreen(it) }
        var f = 0
        if (n.isVisibleToUser) f = f or Flags.VISIBLE
        if (Build.VERSION.SDK_INT >= 34 && w.fills) {
            val p = Rect().also { n.getBoundsInWindow(it) }
            inWindow += p
            // one node whole on the display says how far the window is from its place (its matrix may round a pixel);
            // the slide can end during a walk, its later nodes at rest: any node still off its place counts
            if (!p.isEmpty && kotlin.math.abs(r.width() - p.width()) <= 2 && kotlin.math.abs(r.height() - p.height()) <= 2 && (r.left != p.left || r.top != p.top)) {
                w.offsetX = r.left - p.left
                w.offsetY = r.top - p.top
            }
        } else {
            inWindow += null
        }
        if (n.isClickable) f = f or Flags.CLICKABLE
        if (n.isLongClickable) f = f or Flags.LONG_CLICKABLE
        if (n.isFocusable) f = f or Flags.FOCUSABLE
        if (n.isFocused) f = f or Flags.FOCUSED
        if (n.isEnabled) f = f or Flags.ENABLED
        // from API 36 in three states, a box checked in part among them; the boolean stays for the Androids before it
        @Suppress("DEPRECATION")
        val checked = if (Build.VERSION.SDK_INT >= 36) n.checked == AccessibilityNodeInfo.CHECKED_STATE_TRUE else n.isChecked
        if (checked) f = f or Flags.CHECKED
        if (n.isCheckable) f = f or Flags.CHECKABLE
        if (n.isSelected) f = f or Flags.SELECTED
        if (n.isEditable) f = f or Flags.EDITABLE
        if (n.isScrollable) f = f or Flags.SCROLLABLE
        if (n.isPassword) f = f or Flags.PASSWORD
        // local fields of the node, no call to the app: what a screen reader reads as one unit, or skips
        if (!n.isImportantForAccessibility) f = f or Flags.NOT_IMPORTANT
        if (Build.VERSION.SDK_INT >= 28 && n.isScreenReaderFocusable) f = f or Flags.SCREEN_READER_FOCUSABLE
        if (Build.VERSION.SDK_INT >= 28 && n.isHeading) f = f or Flags.HEADING
        val hint = n.hintText?.toString()
        // a field showing its hint reports the hint as its text: it has no text of its own
        val text = if (n.isShowingHintText) null else n.text?.toString()
        val cls = n.className?.toString() ?: ""
        return CNode(
            parent, windowIndex, cls, n.viewIdResourceName, text,
            n.contentDescription?.toString(), hint, r.left, r.top, maxOf(r.right, r.left), maxOf(r.bottom, r.top), f,
            indeterminate = spinning(cls, n.rangeInfo?.type),
            z = n.drawingOrder,
        )
    }

    companion object {
        const val PARALLEL = 8
        const val TEST_TAG = "androidx.compose.ui.semantics.testTag"
        const val TAGS_MS = 500L
    }
}
