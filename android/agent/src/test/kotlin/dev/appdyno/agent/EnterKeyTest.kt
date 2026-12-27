package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

/**
 * When Enter goes after a text: a keyboard still coming up takes the key for itself, and an app that has not taken the
 * text in yet has nothing to search for.
 */
class EnterKeyTest {
    private var clock = 0L
    private val pressed = ArrayList<Long>()

    /** `movesUntil`: the screen changes at each look until then, as suggestions come in under the field. */
    private fun press(upAt: Long, movesUntil: Long = 0, cancelledAt: Long = Long.MAX_VALUE) = EnterKey.press(
        keyboardUp = { clock >= upAt },
        movedAt = { minOf(clock, movesUntil) },
        cancelled = { clock >= cancelledAt },
        now = { clock },
        sleep = { clock += it },
        press = { pressed.add(clock) },
    )

    private fun pressedAt(ms: Long) {
        assertEquals(1, pressed.size)
        assertEquals("pressed at ${pressed.single()}", true, pressed.single() in ms..ms + 40)
    }

    @Test
    fun `gives the app a moment to take the text in, with the keyboard up`() {
        press(upAt = 0)
        pressedAt(EnterKey.QUIET_MS)
    }

    @Test
    fun `goes once the screen is still, where the text brings suggestions in`() {
        press(upAt = 0, movesUntil = 400)
        pressedAt(400 + EnterKey.QUIET_MS)
    }

    @Test
    fun `waits no longer than its most for a screen that is never still`() {
        press(upAt = 0, movesUntil = Long.MAX_VALUE)
        pressedAt(EnterKey.STILL_MS)
    }

    @Test
    fun `waits for a keyboard that is coming up, and goes once`() {
        press(upAt = 600)
        pressedAt(600)
    }

    @Test
    fun `goes all the same where no keyboard comes, as with a hardware one`() {
        press(upAt = Long.MAX_VALUE)
        pressedAt(EnterKey.KEYBOARD_MS)
    }

    @Test
    fun `is never pressed for a host that no longer waits`() {
        val e = assertThrows(AgentFailure::class.java) { press(upAt = Long.MAX_VALUE, cancelledAt = 100) }
        assertEquals("CANCELLED", e.code)
        assertEquals(emptyList<Long>(), pressed)
    }
}
