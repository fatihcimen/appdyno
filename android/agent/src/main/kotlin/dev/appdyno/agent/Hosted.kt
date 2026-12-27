package dev.appdyno.agent

/**
 * What Compose draws, against the view that holds it (pure, unit tested). The platform gives a view the box that is seen
 * of it, cut off by the lists around it. Compose gives its own nodes their whole boxes in that view: a tile scrolled half
 * out of a list lay over the bar above it, whose words were taken for covered, and a touch at its middle was the bar's.
 * Nor does the platform know a list of Compose's: a view in one, scrolled up behind the title, was told with all its rows.
 */
object Hosted {
    /**
     * Cuts each node of Compose's to the nearest view around it, both as the platform tells them, and each view in a list
     * of Compose's to that list and to those around it; a parent stands before what it holds. What is left with no size, or stands in a view
     * that does not show, does not show. What shows and has no size cuts nothing: a view that stands out of a pager which
     * lets it, whose box the platform cuts to the pager's. `placed`: whether a node's place is one with its view's, by index.
     */
    fun cut(nodes: List<CNode>, placed: (Int) -> Boolean) {
        val hosts = IntArray(nodes.size) { -1 }
        val lists = IntArray(nodes.size) { -1 }
        for ((i, n) in nodes.withIndex()) {
            if (n.parent < 0) continue
            val above = nodes[n.parent]
            // the nearest list of Compose's around it
            lists[i] = if (above.flags and LIST == LIST) n.parent else lists[n.parent]
            if (n.flags and Flags.COMPOSE != 0) {
                hosts[i] = if (above.flags and Flags.COMPOSE != 0) hosts[n.parent] else n.parent
                if (hosts[i] >= 0 && placed(i)) n.cutTo(nodes[hosts[i]])
                continue
            }
            var by = lists[i]
            while (by >= 0) {
                if (placed(i) && placed(by)) n.cutTo(nodes[by])
                by = lists[by]
            }
        }
    }

    private const val LIST = Flags.COMPOSE or Flags.SCROLLABLE

    private fun CNode.cutTo(by: CNode) {
        val hidden = by.flags and Flags.VISIBLE == 0
        if (!hidden && (by.left == by.right || by.top == by.bottom)) return
        left = left.coerceIn(by.left, by.right)
        top = top.coerceIn(by.top, by.bottom)
        right = right.coerceIn(left, by.right)
        bottom = bottom.coerceIn(top, by.bottom)
        if (hidden || left == right || top == bottom) flags = flags and Flags.VISIBLE.inv()
    }
}
