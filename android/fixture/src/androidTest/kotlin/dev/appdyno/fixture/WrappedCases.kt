package dev.appdyno.fixture

import android.app.Activity
import android.app.UiAutomation
import android.content.Intent
import android.os.SystemClock
import android.test.InstrumentationTestCase
import android.util.Log
import android.view.InputDevice
import android.view.MotionEvent

/**
 * Three cases of a runner that is not appdyno, for `appdyno measure` to wrap with `am instrument -r`
 * (device-tests/measure-wrap.test.ts). They run in the app's process, so what they log is the app's. The names sort
 * in the order they run: the crash is last, as it ends the process and the run with it.
 */
// the platform's own runner and its JUnit 3 cases, deprecated for androidx.test, which this build does not fetch
@Suppress("DEPRECATION")
class WrappedCases : InstrumentationTestCase() {
    private fun open(screen: Class<out Activity>): Activity = instrumentation.startActivitySync(
        Intent(instrumentation.targetContext, screen).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
    )

    /**
     * The list swiped up five times, as `measure_performance` scroll's round swipes it, by this test's own UiAutomation:
     * one a device lent to appdyno's agent would refuse it.
     */
    fun test1Scroll() {
        val list = open(ListActivity::class.java).window.decorView
        val ui = instrumentation.uiAutomation
        repeat(SWIPES) {
            swipe(ui, list.width / 2f, list.height * 0.75f, list.height * 0.25f)
            SystemClock.sleep(PAUSE_MS)
        }
        instrumentation.waitForIdleSync()
    }

    /** A second between two marks in the app's log, which `--marks log` reads on the device's own clock. */
    fun test2Second() {
        Log.i(TAG, "APPDYNO_MARK fixture.second begin")
        SystemClock.sleep(SECOND_MS)
        Log.i(TAG, "APPDYNO_MARK fixture.second end")
    }

    /** A crash on purpose, on the app's main thread, as the fixture's Crash button makes one. */
    fun test3Crash() {
        open(CrashActivity::class.java)
        instrumentation.runOnMainSync(CRASH)
    }

    private fun swipe(ui: UiAutomation, x: Float, from: Float, to: Float) {
        val down = SystemClock.uptimeMillis()
        val send = { action: Int, y: Float ->
            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
            event.source = InputDevice.SOURCE_TOUCHSCREEN
            check(ui.injectInputEvent(event, true))
            event.recycle()
        }
        send(MotionEvent.ACTION_DOWN, from)
        for (i in 1..MOVES) {
            SystemClock.sleep(MOVE_MS)
            send(MotionEvent.ACTION_MOVE, from + (to - from) * i / MOVES)
        }
        send(MotionEvent.ACTION_UP, to)
    }

    private companion object {
        const val TAG = "WrappedCases"
        const val SWIPES = 5
        const val PAUSE_MS = 800L
        const val SECOND_MS = 1_000L
        const val MOVES = 10
        const val MOVE_MS = 30L

        // not a lambda in a case: JUnit 3 would take its method, named for the case, for a case of its own
        val CRASH = Runnable { throw IllegalStateException("fixture crash, wrapped") }
    }
}
