package dev.appdyno.agent

import android.graphics.Rect
import android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION
import android.view.accessibility.AccessibilityWindowInfo.TYPE_INPUT_METHOD
import android.view.accessibility.AccessibilityWindowInfo.TYPE_SYSTEM
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SlideTest {
    private val d = DisplayInfo(1080, 2400, 420, 0)

    @Test
    fun onlyAProgressBarWithNoRangeKeepsTheScreenBusy() {
        val screen = Rect().apply {
            right = 1080
            bottom = 2400
        }
        val app = CWindow(1, TYPE_APPLICATION, "app", 0, screen, true, true)
        fun bar(indeterminate: Boolean) = Capture(
            listOf(app),
            listOf(CNode(-1, 0, "android.widget.ProgressBar", null, null, null, null, 40, 400, 1040, 440, Flags.VISIBLE, indeterminate)),
            false,
            0,
            d,
        )
        assertTrue(bar(indeterminate = true).busy)
        // a step bar, an order's progress: it stands still
        assertFalse(bar(indeterminate = false).busy)
    }

    @Test
    fun aSpinnerIsOneWithNoRangeOrFromAndroid16OneOfTheIndeterminateType() {
        assertTrue(spinning("android.widget.ProgressBar", null))
        // RangeInfo.RANGE_TYPE_INDETERMINATE: an Android 16 phone's spinner, which a check for no range took for a still bar
        assertTrue(spinning("android.widget.ProgressBar", 3))
        assertFalse(spinning("android.widget.ProgressBar", 0))
        assertFalse(spinning("android.widget.SeekBar", null))
    }

    @Test
    fun theStatusBarIsNoScreen() {
        assertFalse(Slide.hasScreen(TYPE_SYSTEM, 0, 0, 1080, 128, d))
        assertFalse(Slide.hasScreen(TYPE_SYSTEM, 0, 2355, 1080, 2400, d)) // a gesture handle
        assertFalse(Slide.hasScreen(TYPE_SYSTEM, 1038, 458, 1080, 800, d)) // the edge panel handle of a Samsung SM-A525F
        assertTrue(Slide.hasScreen(TYPE_SYSTEM, 100, 1000, 980, 1300, d)) // a small system dialog
        assertTrue(Slide.hasScreen(TYPE_SYSTEM, 0, 0, 1080, 2400, d)) // a shade, a keyguard
        assertTrue(Slide.hasScreen(TYPE_APPLICATION, 0, 0, 1080, 128, d))
        assertFalse(Slide.hasScreen(TYPE_INPUT_METHOD, 0, 1500, 1080, 2400, d))
    }

    @Test
    fun aWindowOfTheDisplaysSizeFillsItAtRest() {
        // midway the matrix rounds it to 1079 wide (-107,0,972,2400)
        assertTrue(Slide.fills(TYPE_APPLICATION, 1079, 2400, d, 34))
        assertTrue(Slide.fills(TYPE_APPLICATION, 1080, 2400, d, 36))
        assertFalse(Slide.fills(TYPE_APPLICATION, 1080, 2400, d, 33))
        assertFalse(Slide.fills(TYPE_APPLICATION, 900, 1200, d, 34)) // a dialog activity, a split screen
        assertFalse(Slide.fills(TYPE_SYSTEM, 1080, 2400, d, 34))
    }

    @Test
    fun aWindowDrawnSmallerAlikeBothWaysIsScaled() {
        // a Flutter app's window growing as it came to the front, its root at (57,128,1023,2272) of 1080 x 2400
        assertTrue(Slide.scaled(966, 2144, 1080, 2400))
        // a dialog growing in, 876 x 1510 of 1024 x 1765
        assertTrue(Slide.scaled(876, 1510, 1024, 1765))
        assertFalse(Slide.scaled(1024, 1765, 1024, 1765))
        // the matrix's rounding midway through a slide
        assertFalse(Slide.scaled(1079, 2400, 1080, 2400))
        // a slide or a keyboard's pan cuts one side off
        assertFalse(Slide.scaled(1080, 1800, 1080, 2400))
        assertFalse(Slide.scaled(700, 2400, 1080, 2400))
        // no size in the window before API 34
        assertFalse(Slide.scaled(966, 2144, 0, 0))
    }

    private fun rect(l: Int, t: Int, r: Int, b: Int) = Rect().apply {
        left = l
        top = t
        right = r
        bottom = b
    }

    private val bar = CWindow(166, TYPE_SYSTEM, "com.android.systemui", 1, rect(0, 0, 1080, 74), false, false)

    private fun shown(vararg windows: CWindow) = Capture(
        listOf(*windows),
        windows.indices.map { CNode(-1, it, "android.widget.FrameLayout", null, null, null, null, 0, 0, 10, 10, Flags.VISIBLE) },
        false,
        0,
        d,
    )

    @Test
    fun aScreenWhoseWindowGrowsOrSticksOutIsNotAtRest() {
        // a sign-in sheet over an app, read as it came in from past the right edge (its "Turn on" at x 1869), grew, and stood
        val past = CWindow(204, TYPE_APPLICATION, "sheet", 0, rect(1231, 477, 2107, 1987), true, true, scaled = true)
        val growing = CWindow(204, TYPE_APPLICATION, "sheet", 0, rect(97, 477, 973, 1987), true, true, scaled = true)
        val still = CWindow(204, TYPE_APPLICATION, "sheet", 0, rect(28, 354, 1052, 2119), true, true)
        assertEquals(listOf("204 1231,477,2107,1987 0,0"), shown(past, bar).restless)
        // by where it is: one that grew on is another
        assertEquals(listOf("204 97,477,973,1987 0,0"), shown(growing, bar).restless)
        assertEquals(emptyList<String>(), shown(still, bar).restless)
        // the status bar's is not the screen's place
        assertEquals(emptyList<String>(), shown(still, CWindow(166, TYPE_SYSTEM, "com.android.systemui", 1, rect(0, 0, 1080, 74), false, false, scaled = true)).restless)
    }

    @Test
    fun aWindowWhoseRootStandsElsewhereThanItsPlaceIsNotAtRest() {
        fun app(screen: Rect, offsetX: Int = 0) = CWindow(
            9, TYPE_APPLICATION, "app", 0, rect(0, 0, 1080, 2400), true, true,
            fills = true, rootScreen = screen, rootWindow = rect(0, 0, 1080, 2400),
        ).apply { this.offsetX = offsetX }
        // the last frame of a back's slide on a hosted emulator: the root of the window coming in a pixel short, and no
        // node off its place to show the slide
        assertEquals(listOf("9 0,0,1080,2400 0,0"), shown(app(rect(0, 0, 1079, 2400)), bar).restless)
        assertEquals(emptyList<String>(), shown(app(rect(0, 0, 1080, 2400)), bar).restless)
        // midway, as 160 answers of 240 on that emulator were given: the walk found the slide, and its places are those at rest
        assertEquals(emptyList<String>(), shown(app(rect(-78, 0, 1001, 2400), offsetX = -78), bar).restless)
        // a keyboard's pan moves the window up at rest; with no keyboard up, that is a transition's
        val panned = app(rect(0, -640, 1080, 1760))
        val keyboard = CWindow(31, TYPE_INPUT_METHOD, "ime", 2, rect(0, 1500, 1080, 2400), false, false)
        assertEquals(emptyList<String>(), shown(panned, keyboard, bar).restless)
        assertEquals(listOf("9 0,0,1080,2400 0,0"), shown(panned, bar).restless)
        assertTrue(Slide.short(rect(1, 0, 1081, 2400), rect(0, 0, 1080, 2400), keyboard = true))
        assertFalse(Slide.short(rect(0, 0, 1080, 2400), rect(0, 0, 1080, 2400), keyboard = false))
    }

    private fun box(l: Int, t: Int, r: Int, b: Int) = Rect().apply {
        left = l
        top = t
        right = r
        bottom = b
    }

    @Test
    fun aNodeIsCutOffOnlyWhenWhollyPastTheRegionTheSystemTellsOfItsWindow() {
        // the window 107 px left of its place, its region cut to the display: its first 107 px are past it
        val left = box(0, 0, 973, 2400)
        assertTrue(Slide.cutOff(-107, 0, -7, 50, left))
        assertFalse(Slide.cutOff(-107, 0, 93, 50, left))
        assertFalse(Slide.cutOff(193, 0, 293, 50, left))
        // coming in from the right, 80 px short of its place
        val right = box(80, 0, 1080, 2400)
        assertTrue(Slide.cutOff(1080, 0, 1160, 50, right))
        assertFalse(Slide.cutOff(980, 0, 1160, 50, right))
        // a whole width beside the display, as a phone's first read of a screen has it, and the region with it: what does
        // not show there is what the app does not show
        assertFalse(Slide.cutOff(768, 144, 1175, 193, box(720, 0, 1440, 1600)))
    }

    @Test
    fun whatASlideCutOffShowsAtRestUnlessWhatHoldsItDoesNot() {
        val right = box(188, 0, 1080, 2400)
        fun node(parent: Int, l: Int, r: Int, shows: Boolean) = CNode(parent, 0, "", null, null, null, null, l, 100, r, 200, if (shows) Flags.VISIBLE else 0)
        val nodes = listOf(
            node(-1, 0, 1080, shows = true),
            // a drawer at the far edge, faded out, and its row; a list and its row's last button
            node(0, 500, 1080, shows = false),
            node(1, 900, 1080, shows = false),
            node(0, 0, 1080, shows = true),
            node(3, 900, 1080, shows = false),
        )
        assertEquals(listOf(4), nodes.indices.filter { Slide.showsAtRest(nodes, it, 188, 0, right) })
    }
}
