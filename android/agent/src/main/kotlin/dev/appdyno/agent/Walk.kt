package dev.appdyno.agent

import java.util.TreeMap

/** The limits of a walk: how deep it goes, how many nodes it takes, and whether its time is over. */
class WalkLimits(val maxDepth: Int, val maxNodes: Int, val late: () -> Boolean = { false })

/** Nodes whose children are still to be read, by their depth: the least deep first. */
private class Waiting<T> {
    private val byDepth = TreeMap<Int, MutableList<T>>()

    fun add(depth: Int, n: T) {
        byDepth.getOrPut(depth) { mutableListOf() } += n
    }

    fun next(): Pair<Int, List<T>>? = byDepth.pollFirstEntry()?.let { it.key to it.value }
}

/**
 * Walks trees level by level (pure, unit tested), what shows before what does not: a long page in a web view has
 * thousands of nodes past the screen, and level by level a walk spent its nodes on those with words on the screen still
 * unread below them. What does not show is walked all the same, as a page's dialog may hang under a box of no height.
 * `take` keeps a node and says whether it shows; `children` reads those of the nodes given, in their order. Whether a
 * limit left a part unread.
 */
fun <T> walk(roots: List<T>, limits: WalkLimits, holds: (T) -> Boolean, take: (T) -> Boolean, children: (List<T>) -> List<T>): Boolean {
    val shown = Waiting<T>()
    val hidden = Waiting<T>()
    var level = roots
    var depth = 0
    var taken = 0
    var cut = false
    while (true) {
        for (n in level) {
            if (taken++ >= limits.maxNodes) return true
            val waiting = if (take(n)) shown else hidden
            if (holds(n)) waiting.add(depth, n)
        }
        val (at, next) = shown.next() ?: hidden.next() ?: return cut
        if (limits.late()) return true
        depth = at + 1
        // what is less deep elsewhere is still read
        cut = cut || depth >= limits.maxDepth
        level = if (depth >= limits.maxDepth) emptyList() else children(next)
    }
}
