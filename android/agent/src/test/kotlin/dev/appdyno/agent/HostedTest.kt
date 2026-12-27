package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Test

class HostedTest {
    private fun view(parent: Int, box: List<Int>, shows: Boolean = true, flags: Int = 0) = CNode(parent, 0, "", null, null, null, null, box[0], box[1], box[2], box[3], (if (shows) Flags.VISIBLE else 0) or flags)
    private fun compose(parent: Int, box: List<Int>, shows: Boolean = true) = view(parent, box, shows, Flags.COMPOSE)
    private fun CNode.told() = listOf(left, top, right, bottom) to (flags and Flags.VISIBLE != 0)

    /** A shop's results on a Xiaomi of 720 x 1600: a list from 294 on, its first row's view cut off by it, its tile not. */
    @Test
    fun aTileIsNoLargerThanWhatItsListShowsOfTheViewThatHoldsIt() {
        val nodes = listOf(
            view(-1, listOf(0, 0, 720, 1600)),
            view(0, listOf(16, 294, 352, 363)),
            compose(1, listOf(16, -361, 352, 363)),
            // the tile's picture, wholly above the list, and its price, in what is left
            compose(2, listOf(16, -361, 352, 143)),
            compose(2, listOf(32, 320, 140, 346)),
        )
        Hosted.cut(nodes) { true }
        assertEquals(listOf(16, 294, 352, 363) to true, nodes[2].told())
        assertEquals(listOf(16, 294, 352, 294) to false, nodes[3].told())
        assertEquals(listOf(32, 320, 140, 346) to true, nodes[4].told())
    }

    @Test
    fun whatStandsInAViewThatDoesNotShowDoesNotShow() {
        // a tile laid out under the bar of pages, its view of no height there
        val nodes = listOf(view(-1, listOf(0, 0, 720, 1600)), view(0, listOf(16, 1859, 352, 1859), shows = false), compose(1, listOf(16, 1500, 352, 1547)))
        Hosted.cut(nodes) { true }
        assertEquals(false, nodes[2].told().second)
    }

    @Test
    fun aViewOfNoSizeThatShowsCutsNothing() {
        // a pager that lets its pages stand out of it: the platform says that they show, and gives them no box
        val nodes = listOf(view(-1, listOf(0, 0, 720, 1600)), view(0, listOf(700, 100, 700, 400)), compose(1, listOf(700, 100, 1300, 400)))
        Hosted.cut(nodes) { true }
        assertEquals(listOf(700, 100, 1300, 400) to true, nodes[2].told())
    }

    @Test
    fun aViewInsideComposeIsItsOwnAndHoldsWhatStandsInIt() {
        val nodes = listOf(
            view(-1, listOf(0, 0, 720, 1600)),
            compose(0, listOf(0, 0, 720, 1600)),
            view(1, listOf(0, 200, 720, 300)),
            compose(2, listOf(0, 150, 720, 300)),
        )
        Hosted.cut(nodes) { true }
        assertEquals(listOf(0, 200, 720, 300), nodes[3].told().first)
    }

    /** A hotel's page on a phone of 720 x 1600: a list of Compose's from 186 on, and a view in it scrolled up behind the title. */
    @Test
    fun aViewInAListOfComposeIsNoLargerThanWhatTheListShowsOfIt() {
        val list = compose(0, listOf(0, 186, 720, 1408)).also { it.flags = it.flags or Flags.SCROLLABLE }
        val nodes = listOf(
            view(-1, listOf(0, 0, 720, 1600)),
            list,
            // what holds the view in Compose, the view, and in it Compose again with a row that shows nowhere
            compose(1, listOf(0, 186, 720, 208)),
            view(2, listOf(0, 0, 720, 208)),
            view(3, listOf(0, 0, 720, 208)),
            compose(4, listOf(32, 76, 688, 172)),
            view(3, listOf(0, 180, 720, 204)),
        )
        Hosted.cut(nodes) { true }
        assertEquals(listOf(0, 186, 720, 208) to true, nodes[3].told())
        assertEquals(listOf(0, 186, 720, 208) to true, nodes[4].told())
        assertEquals(false, nodes[5].told().second)
        assertEquals(listOf(0, 186, 720, 204) to true, nodes[6].told())
    }

    @Test
    fun aViewInARowThatScrollsSidewaysIsCutToTheListAroundTheRowToo() {
        val nodes = listOf(
            view(-1, listOf(0, 0, 720, 1600)),
            compose(0, listOf(0, 186, 720, 1408)).also { it.flags = it.flags or Flags.SCROLLABLE },
            // Compose tells the row whole, half of it behind the title
            compose(1, listOf(0, 100, 720, 300)).also { it.flags = it.flags or Flags.SCROLLABLE },
            view(2, listOf(20, 100, 320, 300)),
            view(2, listOf(340, 100, 640, 180)),
        )
        Hosted.cut(nodes) { true }
        assertEquals(listOf(20, 186, 320, 300) to true, nodes[3].told())
        assertEquals(false, nodes[4].told().second)
    }

    @Test
    fun aViewInComposeThatScrollsNothingKeepsItsBox() {
        // Compose lets what it holds stand out of a box of its own, as a badge on a corner
        val nodes = listOf(view(-1, listOf(0, 0, 720, 1600)), compose(0, listOf(100, 100, 200, 200)), view(1, listOf(180, 80, 220, 120)))
        Hosted.cut(nodes) { true }
        assertEquals(listOf(180, 80, 220, 120) to true, nodes[2].told())
    }

    @Test
    fun oneWhosePlaceIsNotThatOfItsViewIsLeftAsItIs() {
        // a window on its way: its views are told where they come to rest, and what has no such place where it is now
        val nodes = listOf(view(-1, listOf(0, 0, 720, 1600)), view(0, listOf(0, 100, 720, 200)), compose(1, listOf(360, 100, 1080, 200)))
        Hosted.cut(nodes) { false }
        assertEquals(listOf(360, 100, 1080, 200) to true, nodes[2].told())
    }
}
