package dev.appdyno.agent

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class KeyAskTest {
    private var time = 0L
    private val ask = KeyAsk { time }

    @Test
    fun aStillScreensKeyframeNeverComesOfThisEncoder() {
        ask.came(isKey = true)
        time = 5_000
        ask.asked()
        time += KeyAsk.NO_FRAME_MS - 1
        assertFalse(ask.needsNewEncoder())
        time += 1
        assertTrue(ask.needsNewEncoder())
    }

    @Test
    fun aScreenThatMovesGivesItWithItsNextFrame() {
        ask.came(isKey = true)
        ask.asked()
        // a slow encoder: frames made before the ask still come out, and the key is on its way behind them
        repeat(5) {
            time += KeyAsk.NO_FRAME_MS - 1
            ask.came(isKey = false)
            assertFalse(ask.needsNewEncoder())
        }
        ask.came(isKey = true)
        time += 60_000
        assertFalse(ask.needsNewEncoder())
    }

    @Test
    fun aFrameOnItsWayAsTheScreenComesToRestIsNoAnswer() {
        ask.came(isKey = true)
        ask.asked()
        time += 10
        ask.came(isKey = false)
        time += KeyAsk.NO_FRAME_MS
        assertTrue(ask.needsNewEncoder())
    }

    @Test
    fun anEncoderThatHasGivenNothingYetIsLeftToStart() {
        // its first frame is a key one; another encoder would start as slowly, and a screen that is off gives none
        ask.asked()
        time += 60_000
        assertFalse(ask.needsNewEncoder())
    }

    @Test
    fun nothingAskedIsNothingOwed() {
        ask.came(isKey = true)
        time += 60_000
        assertFalse(ask.needsNewEncoder())
    }
}
