package dev.appdyno.agent

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveFingerTest {
    private val window = Any()
    private val other = Any()
    private val finger = LiveFinger()

    @Test
    fun aFingerDownGoesWithItsConnectionOnce() {
        finger.phase(0, window)
        finger.phase(1, window)
        assertTrue(finger.leftBy(window))
        assertFalse(finger.leftBy(window))
    }

    @Test
    fun oneLiftedIsNotLeft() {
        finger.phase(0, window)
        finger.phase(2, window)
        assertFalse(finger.leftBy(window))
    }

    @Test
    fun theEndOfAnotherConnectionLeavesItDown() {
        finger.phase(0, window)
        assertFalse(finger.leftBy(other))
        assertTrue(finger.leftBy(window))
    }

    @Test
    fun theNewestDownIsTheOneThatStands() {
        finger.phase(0, window)
        finger.phase(0, other)
        assertFalse(finger.leftBy(window))
        assertTrue(finger.leftBy(other))
    }
}
