package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WalkTest {
    private class N(val name: String, val shows: Boolean, vararg val kids: N)

    private fun shown(name: String, vararg kids: N) = N(name, true, *kids)

    private fun hidden(name: String, vararg kids: N) = N(name, false, *kids)

    /** How often the last walk asked for children: each is a wait for the app, which answers those of one ask side by side. */
    private var asks = 0

    /** How many nodes the last walk said it left out, at least. */
    private var left = 0

    /** The names a walk of `root` took, in their order, and whether it was cut. */
    private fun walked(root: N, maxNodes: Int = 5_000, maxDepth: Int = 128, late: () -> Boolean = { false }): Pair<List<String>, Boolean> {
        val names = mutableListOf<String>()
        asks = 0
        left = walk(
            listOf(root),
            WalkLimits(maxDepth, maxNodes, late),
            { it.kids.size },
            {
                names += it.name
                it.shows
            },
            { level ->
                asks++
                level.flatMap { it.kids.toList() }
            },
        )
        return names to (left > 0)
    }

    /** A long article: `sections` past the screen, each of a paragraph with links, and the one on it, a caption's link deepest. */
    private fun article(sections: Int): N {
        val past = Array(sections) { i -> hidden("s$i", hidden("p$i", hidden("a$i"), hidden("b$i"))) }
        return shown("page", *past, shown("section", shown("figure", shown("caption", shown("link")))))
    }

    @Test
    fun `what shows is read before the limit is spent on what does not`() {
        val (names, cut) = walked(article(100), maxNodes = 150)
        assertTrue(cut)
        assertEquals(150, names.size)
        assertEquals(listOf("section", "figure", "caption", "link"), names.filter { it in setOf("section", "figure", "caption", "link") })
    }

    @Test
    fun `a tree within the limits is read whole, the shown in their order`() {
        val (names, cut) = walked(article(3))
        assertFalse(cut)
        assertEquals(1 + 3 * 4 + 4, names.toSet().size)
        assertEquals(names.size, names.toSet().size)
        assertEquals(listOf("page", "s0", "s1", "s2", "section"), names.take(5))
    }

    @Test
    fun `a tree far from the limit is asked for once a level, what shows and what does not together`() {
        val (names, cut) = walked(article(3))
        assertFalse(cut)
        assertEquals(4, asks)
        assertEquals(listOf("page", "s0", "s1", "s2", "section", "p0", "p1", "p2", "figure"), names.take(9))
    }

    /** Sections few enough for half the limit, whose paragraphs are not. */
    @Test
    fun `a level that would take more than half the limit is not read with what shows`() {
        val past = Array(20) { i -> hidden("s$i", *Array(20) { k -> hidden("p$i.$k") }) }
        val (names, cut) = walked(shown("page", *past, shown("section", shown("figure", shown("caption")))), maxNodes = 300)
        assertTrue(cut)
        assertTrue(names.containsAll(listOf("figure", "caption")))
    }

    /** A page's dialog may hang under a box of no height, which does not show, and a fixed bar under a header scrolled away. */
    @Test
    fun `what shows under what does not is read, and what it holds before the rest`() {
        val portal = hidden("portal", hidden("wrapper", shown("dialog", shown("title"), shown("button", shown("word")))))
        val past = Array(60) { i -> hidden("s$i", hidden("p$i", hidden("a$i", hidden("b$i")))) }
        val (names, cut) = walked(shown("page", portal, *past), maxNodes = 190)
        assertTrue(cut)
        assertTrue(names.containsAll(listOf("dialog", "title", "button", "word")))
    }

    @Test
    fun `the depth limit leaves out what is deeper, shown or not, and says so`() {
        val (names, cut) = walked(shown("page", hidden("s", hidden("p")), shown("section", shown("deep"))), maxDepth = 2)
        assertEquals(listOf("page", "s", "section"), names)
        assertTrue(cut)
        assertFalse(walked(shown("page", shown("leaf")), maxDepth = 2).second)
    }

    /** Of a page of 409 nodes: what a walk saw and did not take, and never more than there is. */
    @Test
    fun `a cut walk says how many it knows it left out, whichever limit cut it`() {
        val whole = 1 + 100 * 4 + 4
        val (taken, _) = walked(article(100), maxNodes = 150)
        assertTrue("$left of ${whole - taken.size}", left in 1..whole - taken.size)
        // six in one row: three are taken, and each of the others holds one
        walked(shown("page", *Array(6) { i -> hidden("s$i", hidden("p$i")) }), maxNodes = 4)
        assertEquals(3 + 6, left)
        walked(shown("page", hidden("s", hidden("p")), shown("section", shown("deep"), shown("other"))), maxDepth = 2)
        assertEquals(3, left)
        var asked = 0
        walked(article(3), late = { ++asked > 1 })
        assertEquals(4, left)
        walked(article(3))
        assertEquals(0, left)
    }

    @Test
    fun `a walk whose time is over keeps what it read and says it was cut`() {
        var asked = 0
        val (names, cut) = walked(article(3), late = { ++asked > 1 })
        assertTrue(cut)
        assertEquals(listOf("page", "s0", "s1", "s2", "section"), names.take(5))
    }
}
