package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Test

class PathsTest {
    @Test
    fun lineIsSampledEveryStepAndEndsOnTheTarget() {
        val s = Paths.line(0f, 0f, 100f, 200f, 100)
        assertEquals(11, s.size)
        assertEquals(0L, s.first().t)
        assertEquals(100L, s.last().t)
        assertEquals(50f, s[5].x, 0.01f)
        assertEquals(100f, s[5].y, 0.01f)
        assertEquals(200f, s.last().y, 0.01f)
    }

    @Test
    fun multiSegmentPathFollowsEachSegment() {
        val s = Paths.resample(listOf(Sample(0, 0f, 0f), Sample(20, 20f, 0f), Sample(40, 20f, 20f)))
        assertEquals(listOf(0f, 10f, 20f, 20f, 20f), s.map { it.x })
        assertEquals(listOf(0f, 0f, 0f, 10f, 20f), s.map { it.y })
    }

    /** The moments a finger's moves are made at, and when the last is taken, where the app takes `ms` over each. */
    private fun moves(end: Long, ms: Long): Pair<List<Long>, Long> {
        val made = mutableListOf<Long>()
        var now = 0L
        while ((made.lastOrNull() ?: 0L) < end) {
            made += Paths.next(made.lastOrNull() ?: 0L, now, end)
            now = maxOf(now, made.last()) + ms
        }
        return made to now
    }

    @Test
    fun aSwipeTakesTheTimeItIsGivenHoweverLongTheAppTakesOverEachMove() {
        assertEquals((10L..300L step 10).toList(), moves(300, 1).first)
        // an app takes a move with its next frame, 17 ms at 60 a second: 30 moves one after the other took 505 ms, and
        // a gallery's page did not turn at that speed
        val (made, ended) = moves(300, 17)
        assertEquals(300L, made.last())
        // the last move begins a frame late at most, and is one frame itself
        assertEquals(true, ended < 300 + 2 * 17)
        // as a finger's, each move is where the finger is by then, and none is made twice
        assertEquals(made.distinct().sorted(), made)
    }

    @Test
    fun aHoldUpOfTheAppEndsTheSwipeWhereItWasToEnd() {
        assertEquals(listOf(10L, 300L), moves(300, 400).first)
        // an end between two steps has a move of its own
        assertEquals(listOf(10L, 20L, 25L), moves(25, 1).first)
    }

    @Test
    fun singlePointStays() {
        assertEquals(1, Paths.resample(listOf(Sample(0, 5f, 5f))).size)
    }
}
