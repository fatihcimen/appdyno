package dev.appdyno.agent

/**
 * Which connection a person's finger is down for. A window closed, paused or cut off during a drag sends no finger-up,
 * and the app under it saw a long press that never ended: the finger goes with the connection that put it down.
 */
class LiveFinger {
    private var owner: Any? = null

    /** A touch's phase, before it is sent: 0 puts the finger down for `connection`, 2 lifts it, whoever put it down. */
    @Synchronized
    fun phase(p: Int, connection: Any) {
        when (p) {
            0 -> owner = connection
            2 -> owner = null
        }
    }

    /** `connection` has ended: whether it left a finger down, said once. */
    @Synchronized
    fun leftBy(connection: Any): Boolean {
        if (owner !== connection) return false
        owner = null
        return true
    }
}
