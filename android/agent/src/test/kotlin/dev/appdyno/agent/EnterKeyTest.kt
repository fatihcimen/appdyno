package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

/** When Enter goes after a text: a keyboard still coming up takes the key for itself, and the app never sees it. */
class EnterKeyTest {
    private var clock = 0L
    private val pressed = ArrayList<Long>()

    private fun press(upAt: Long, cancelledAt: Long = Long.MAX_VALUE) = EnterKey.press(
        keyboardUp = { clock >= upAt },
        cancelled = { clock >= cancelledAt },
        now = { clock },
        sleep = { clock += it },
        press = { pressed.add(clock) },
    )

    @Test
    fun `goes at once where the keyboard is up`() {
        press(upAt = 0)
        assertEquals(listOf(0L), pressed)
    }

    @Test
    fun `waits for a keyboard that is coming up, and goes once`() {
        press(upAt = 200)
        assertEquals(1, pressed.size)
        assertEquals(true, pressed.single() in 200L..240L)
    }

    @Test
    fun `goes all the same where no keyboard comes, as with a hardware one`() {
        press(upAt = Long.MAX_VALUE)
        assertEquals(1, pressed.size)
        assertEquals(true, pressed.single() in EnterKey.KEYBOARD_MS..EnterKey.KEYBOARD_MS + 40)
    }

    @Test
    fun `is never pressed for a host that no longer waits`() {
        val e = assertThrows(AgentFailure::class.java) { press(upAt = Long.MAX_VALUE, cancelledAt = 100) }
        assertEquals("CANCELLED", e.code)
        assertEquals(emptyList<Long>(), pressed)
    }
}
