package dev.appdyno.agent

import java.util.TreeMap

/** The limits of a walk: how deep it goes, how many nodes it takes, and whether its time is over. */
class WalkLimits(val maxDepth: Int, val maxNodes: Int, val late: () -> Boolean = { false })

/** Nodes whose children are still to be read, by their depth, and whether each shows. */
private class Waiting<T>(private val kids: (T) -> Int) {
    private val byDepth = TreeMap<Int, MutableList<Pair<T, Boolean>>>()

    fun add(depth: Int, n: T, shows: Boolean) {
        byDepth.getOrPut(depth) { mutableListOf() } += n to shows
    }

    /** The least deep, with their depth: all of them where their children fit in `room`, else those that show, while any does. */
    fun next(room: Int): Pair<Int, List<T>>? {
        val (least, all) = byDepth.firstEntry() ?: return null
        val fits = all.sumOf { (n, _) -> kids(n) } <= room
        val some = if (fits) null else byDepth.entries.firstOrNull { (_, held) -> held.any { it.second } }?.toPair()
        val (depth, held) = some ?: (least to all)
        val (now, later) = if (some == null) held to emptyList() else held.partition { it.second }
        if (later.isEmpty()) byDepth.remove(depth) else byDepth[depth] = later.toMutableList()
        return depth to now.map { it.first }
    }
}

/**
 * Walks trees level by level (pure, unit tested), what shows before what does not: a long page in a web view has
 * thousands of nodes past the screen, and level by level a walk spent its nodes on those with words on the screen still
 * unread below them. What does not show is walked all the same, as a page's dialog may hang under a box of no height, and
 * with what shows while the walk is far from its limit: each round of children waits for the app, whose reads of one round go
 * side by side, so more rounds of fewer take longer. `kids`: how many children a node has. `take` keeps a node and says
 * whether it shows; `children` reads those of the nodes given, in their order. Whether a limit left a part unread.
 */
fun <T> walk(roots: List<T>, limits: WalkLimits, kids: (T) -> Int, take: (T) -> Boolean, children: (List<T>) -> List<T>): Boolean {
    val waiting = Waiting(kids)
    var level = roots
    var depth = 0
    var taken = 0
    var cut = false
    while (true) {
        for (n in level) {
            if (taken++ >= limits.maxNodes) return true
            val shows = take(n)
            if (kids(n) > 0) waiting.add(depth, n, shows)
        }
        val (at, next) = waiting.next(limits.maxNodes / 2 - taken) ?: return cut
        if (limits.late()) return true
        depth = at + 1
        // what is less deep elsewhere is still read
        cut = cut || depth >= limits.maxDepth
        level = if (depth >= limits.maxDepth) emptyList() else children(next)
    }
}
