package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class ClipPasteTest {
    private val seen = mutableListOf<String>()

    private fun step(name: String) {
        seen += name
    }

    private fun around(was: String?, paste: () -> Boolean = { true }, set: () -> Unit = {}) = ClipPaste.around(
        {
            step("save")
            was
        },
        {
            step("set")
            set()
        },
        {
            step("paste")
            paste()
        },
    ) { step("restore $it") }

    @Test
    fun savesSetsPastesThenPutsBackWhatWasThere() {
        assertTrue(around("the person's own"))
        assertEquals(listOf("save", "set", "paste", "restore the person's own"), seen)
    }

    @Test
    fun clearsWhereNothingWasThere() {
        assertFalse(around(null, paste = { false }))
        assertEquals(listOf("save", "set", "paste", "restore null"), seen)
    }

    @Test
    fun putsBackAfterAPasteOrASetThatFailed() {
        assertThrows(IllegalStateException::class.java) { around("was", paste = { throw IllegalStateException("gone") }) }
        assertEquals(listOf("save", "set", "paste", "restore was"), seen)
        seen.clear()
        assertThrows(IllegalStateException::class.java) { around("was", set = { throw IllegalStateException("refused") }) }
        assertEquals(listOf("save", "set", "restore was"), seen)
    }

    @Test
    fun writesNothingWhereWhatWasThereCannotBeRead() {
        val pasted = ClipPaste.around<String>(
            { throw SecurityException("not the shell's") },
            { step("set") },
            {
                step("paste")
                true
            },
        ) { step("restore") }
        assertFalse(pasted)
        assertEquals(emptyList<String>(), seen)
    }
}
