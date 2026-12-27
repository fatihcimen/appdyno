package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Test

class KeyboardTest {
    private var clock = 0L
    private var backAt: Long? = null

    /** Whether it was told, by an app that asks for the keyboard until `closes`; Back's time is in `backAt`. */
    private fun hide(asked: () -> Boolean?) = Keyboard.hide(asked, { clock += it }) { backAt = clock }

    @Test
    fun `is closed by Back where the app goes on asking for it`() {
        assertEquals(true, hide { true })
        assertEquals(200L, backAt)
    }

    @Test
    fun `takes no key once the app has closed it, as Back would leave its screen`() {
        assertEquals(true, hide { false })
        assertEquals(null, backAt)
    }

    @Test
    fun `takes none where the app closes it just after a read that its own work had to wait for`() {
        for (closes in listOf(1L, 30L, 190L)) {
            clock = 0
            assertEquals(true, hide { clock < closes })
            assertEquals(null, backAt)
        }
    }

    @Test
    fun `is left to the host where this Android does not say`() {
        assertEquals(false, hide { null })
        assertEquals(null, backAt)
    }
}
