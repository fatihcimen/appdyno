package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Test

class ComposeFlagTest {
    @Test
    fun aNodeIsComposeByTheKeyItLists() {
        // as Compose UI lists them on a tagged text: its id first, whatever else follows
        val keys = listOf("androidx.compose.ui.semantics.id", TreeCapture.TEST_TAG, "android.view.accessibility.extra.DATA_TEXT_CHARACTER_LOCATION_KEY")
        assertEquals(Flags.COMPOSE, composeFlag(keys))
        // a view's own node lists none, or a key of another kind
        assertEquals(0, composeFlag(emptyList()))
        assertEquals(0, composeFlag(listOf("android.view.accessibility.extra.DATA_TEXT_CHARACTER_LOCATION_KEY")))
        // one bit of its own, beside the others the wire has
        assertEquals(0, Flags.COMPOSE and (Flags.HEADING or Flags.SCREEN_READER_FOCUSABLE or Flags.NOT_IMPORTANT))
    }
}
