package dev.appdyno.agent

/**
 * What Compose draws, against the view that holds it (pure, unit tested). The platform gives a view the box that is seen
 * of it, cut off by the lists around it. Compose gives its own nodes their whole boxes in that view: a tile scrolled half
 * out of a list lay over the bar above it, whose words were taken for covered, and a touch at its middle was the bar's.
 */
object Hosted {
    /**
     * Cuts each node of Compose's to the nearest view around it, both as the platform tells them, a parent before what it
     * holds. What is left with no size, or stands in a view that does not show, does not show. A view that shows and has
     * no size cuts nothing: one that stands out of a pager which lets it, whose box the platform cuts to the pager's.
     * `placed`: whether a node's place and its view's are of one moment, by its index.
     */
    fun cut(nodes: List<CNode>, placed: (Int) -> Boolean) {
        val hosts = IntArray(nodes.size) { -1 }
        for ((i, n) in nodes.withIndex()) {
            if (n.flags and Flags.COMPOSE == 0 || n.parent < 0) continue
            val above = nodes[n.parent]
            hosts[i] = if (above.flags and Flags.COMPOSE != 0) hosts[n.parent] else n.parent
            if (hosts[i] < 0 || !placed(i)) continue
            val host = nodes[hosts[i]]
            val hidden = host.flags and Flags.VISIBLE == 0
            if (!hidden && (host.left == host.right || host.top == host.bottom)) continue
            n.left = n.left.coerceIn(host.left, host.right)
            n.top = n.top.coerceIn(host.top, host.bottom)
            n.right = n.right.coerceIn(n.left, host.right)
            n.bottom = n.bottom.coerceIn(n.top, host.bottom)
            if (hidden || n.left == n.right || n.top == n.bottom) n.flags = n.flags and Flags.VISIBLE.inv()
        }
    }
}
