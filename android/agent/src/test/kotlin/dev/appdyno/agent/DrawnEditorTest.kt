package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DrawnEditorTest {
    /** Looks every 40 ms: the field with the focus at each time, and the editor the app draws there. */
    private fun firstFound(old: String?, field: (Long) -> String?, drawn: (Long) -> String?): Pair<Long, String?> {
        val steady = FocusWait.Steady<String> { if (it.startsWith("field")) FocusWait.SILENT_MS else FocusWait.DRAWN_MS }
        var at = 0L
        while (at <= 3_000) {
            FocusWait.look(field(at), { it != old }, { drawn(at) }, steady, at)?.let { return at to it }
            at += 40
        }
        return at to null
    }

    @Test
    fun anEditorTheAppDrawsIsTakenOnceItHeldTheFocusHalfASecond() {
        // Saber's page: no field has the focus, the keyboard is up, its page has it
        assertEquals(520L to "page", firstFound(null, { null }, { "page" }))
    }

    @Test
    fun aFieldThatTakesTheFocusMeanwhileIsTheField() {
        // a tapped field (Saber's title) tells its focus 200 ms after the tap
        assertEquals(200L to "title", firstFound(null, { if (it >= 200) "title" else null }, { "page" }))
    }

    @Test
    fun neverWhileTheFieldTypedBeforeHasTheFocus() {
        // Chrome names the field typed before for a second: the editor is not taken meanwhile, and its hold starts after
        assertEquals(1_520L to "page", firstFound("name", { if (it < 1_000) "name" else null }, { "page" }))
    }

    @Test
    fun aFieldAtThePointThatSaysItHasNoFocusIsTakenOnceTheKeyboardHasStoodASecond() {
        // a search field with a tap of its own: the tap's focus, which it has not, is all the tree tells
        assertEquals(1_000L to "field", firstFound(null, { null }, { "field" }))
        // one that is only late is taken as it tells its focus
        assertEquals(720L to "field", firstFound(null, { if (it >= 700) "field" else null }, { "field" }))
    }

    @Test
    fun theFocusOfAKeyboardsOwnButtonIsNotTheApps() {
        // after a key such as Enter a button of the keyboard has it, and the app's window its own all the while
        val keyboards = { f: String -> f.startsWith("key") }
        assertEquals("page", FocusWait.inApp("key menu", keyboards) { "page" })
        assertNull(FocusWait.inApp("key menu", keyboards) { null })
        assertEquals("field", FocusWait.inApp("field", keyboards) { "page" })
        assertNull(FocusWait.inApp(null, keyboards) { "page" })
    }

    @Test
    fun aFlickerStartsTheHoldAgain() {
        assertEquals(960L to "page", firstFound(null, { null }, { if (it == 400L) null else "page" }))
        assertNull(firstFound(null, { null }, { null }).second)
    }
}
