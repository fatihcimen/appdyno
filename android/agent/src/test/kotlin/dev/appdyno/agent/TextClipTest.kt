package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Test

class TextClipTest {
    /** One line of characters `w` wide from x 0, as the platform places them. */
    private fun line(n: Int, w: Float = 9f) = List(n) { i -> floatArrayOf(i * w, 10f, i * w + w, 30f) }

    @Test
    fun aTextShownWholeHidesNothing() {
        assertEquals(0, TextClip.hidden("Sepete ekle", line(11)))
    }

    @Test
    fun charactersWithoutAPlaceAreHidden() {
        // "Ayran 2 L" whose frame ends after the space: "2" and "L" have no visible place
        assertEquals(2, TextClip.hidden("Ayran 2 L", line(6) + listOf(null, null, null)))
    }

    @Test
    fun anEllipsizedTailCollapsesOntoOnePlace() {
        // "Kaçmaz Fırsat" shown as "Kaçmaz F…": the ellipsis takes "ı", the rest sit on one point after it
        val shown = line(8)
        val tail = listOf(floatArrayOf(72f, 10f, 81f, 30f)) + List(4) { floatArrayOf(81f, 10f, 90f, 30f) }
        assertEquals(3, TextClip.hidden("Kaçmaz Fırsat", shown + tail))
    }

    @Test
    fun zeroWidthCharactersAreHidden() {
        assertEquals(2, TextClip.hidden("abcd", line(2) + List(2) { floatArrayOf(18f, 10f, 18f, 30f) }))
    }

    @Test
    fun spacesAndFormatCharactersNeverCount() {
        assertEquals(0, TextClip.hidden("a b​c", listOf(line(1)[0], null, line(2)[1], null, line(3)[2])))
    }

    @Test
    fun theSamePlaceOnAnotherLineIsNoCollapse() {
        val two = line(3) + List(3) { i -> floatArrayOf(i * 9f, 40f, i * 9f + 9f, 60f) }
        assertEquals(0, TextClip.hidden("abcdef", two))
    }

    @Test
    fun theTextsOwnBoxForEveryCharacterTellsNoPlace() {
        // a web view's text, each character given the box of the whole text: nothing can be told cut
        val box = floatArrayOf(40f, 120f, 920f, 200f)
        assertEquals(0, TextClip.hidden("Station", List(7) { box }))
        assertEquals(0, TextClip.hidden("a or b", List(6) { box }))
        // one character missing besides is no such box: what is not shown counts
        assertEquals(2, TextClip.hidden("abc", listOf(box, box, null)))
    }

    @Test
    fun aRowPlacedPastItsFrameByItsOwnFreeRoomIsNotCut() {
        // names centred under their icons, each shown whole, as Compose places them: from the free room of the wider row
        // they were laid out in, so that their ends run out of their frames
        val name = listOf(floatArrayOf(121f, 2257f, 140f, 2291f), null, null, null)
        assertEquals(0, TextClip.hidden("Home", name, floatArrayOf(60f, 2257f, 140f, 2291f)))
        val longer = listOf(752f, 771.6f, 787.9f, 799.2f, 808.5f, 814f).zipWithNext { l, r -> floatArrayOf(l, 2257f, r, 2291f) }
        assertEquals(0, TextClip.hidden("Activity", longer + listOf(null, null, null), floatArrayOf(706f, 2257f, 814f, 2291f)))
        // a row cut at the same edge has no such room before it
        assertEquals(3, TextClip.hidden("Activity", line(5) + listOf(null, null, null), floatArrayOf(0f, 10f, 45f, 30f)))
        // nor does what is missing fit in a margin
        assertEquals(6, TextClip.hidden("Deliveries", line(4) + List(6) { null }, floatArrayOf(-12f, 10f, 36f, 30f)))
    }

    @Test
    fun onlyLocatedCharactersAreCounted() {
        assertEquals(0, TextClip.hidden("abc", line(1)))
    }
}
