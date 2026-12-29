package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class PastConflictTest {
    private var now = 0L
    private var attempts = 0

    private fun held() = AgentFailure("AGENT_CONFLICT", "held")

    private fun <T> run(attempt: () -> T): T = pastConflict(4_000, 200, { now }, { now += it }) {
        attempts++
        attempt()
    }

    @Test
    fun takesTheFirstAttemptThatIsNotRefused() {
        assertEquals("ok", run { if (now < 2_300) throw held() else "ok" })
        assertEquals(13, attempts)
    }

    @Test
    fun asksOnceWhenNothingHoldsTheDevice() {
        assertEquals("ok", run { "ok" })
        assertEquals(1, attempts)
        assertEquals(0, now)
    }

    @Test
    fun givesUpOnAHolderThatStaysWithItsRefusal() {
        val e = assertThrows(AgentFailure::class.java) { run { throw held() } }
        assertEquals("AGENT_CONFLICT", e.code)
        assertEquals(4_000, now)
    }

    @Test
    fun connectsAgainWhenTheSystemTookTheConnectionAway() {
        assertEquals("ok", run { if (attempts < 2) throw AgentFailure(DROPPED, "taken away") else "ok" })
        assertEquals(2, attempts)
        assertEquals(200, now)
    }

    @Test
    fun doesNotWaitOutAnyOtherFailure() {
        val e = assertThrows(AgentFailure::class.java) {
            run { throw AgentFailure("UNSUPPORTED", "no constructor") }
        }
        assertEquals("UNSUPPORTED", e.code)
        assertEquals(1, attempts)
    }

    /** The start of what `dumpsys accessibility` says, with and without a connection the system holds. */
    private val none = "ACCESSIBILITY MANAGER (dumpsys accessibility)\n\ncurrentUserId=0\nUser state[\n     attributes:{id=0}\n"
    private val held = "${none}Ui Automation[eventTypes=TYPE_WINDOWS_CHANGED, notificationTimeout=0]\n"

    @Test
    fun knowsAConnectionTheSystemGaveOnlyAfterItTookItAway() {
        // its end came before its start: it says what it is, and sees no window for as long as it is kept
        assertTrue(takenAway(answers = true, sees = false, sdk = 37) { none })
        // the same before a display that is off, where no connection sees a window
        assertFalse(takenAway(answers = true, sees = false, sdk = 37) { held })
        assertTrue(takenAway(answers = false, sees = false, sdk = 37) { held })
    }

    @Test
    fun asksTheSystemOnlyOfAConnectionThatSeesNoWindow() {
        assertFalse(takenAway(answers = true, sees = true, sdk = 37) { throw AssertionError("asked") })
        assertFalse(takenAway(answers = true, sees = false, sdk = 27) { throw AssertionError("asked") })
    }

    @Test
    fun takesAConnectionForGoodWhereTheSystemDoesNotSay() {
        assertFalse(takenAway(answers = true, sees = false, sdk = 37) { "" })
        assertFalse(takenAway(answers = true, sees = false, sdk = 37) { "Can't find service: accessibility" })
    }
}
