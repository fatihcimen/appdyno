package dev.appdyno.agent

/**
 * A connection the system took away as it made it, which holds nothing: an agent that had just ended another holding UI
 * automation was registered, and 9 ms later dropped with the old one's (an emulator with API 37). Never sent to a
 * host: one that stays dropped past the wait is said as AGENT_UNAVAILABLE.
 */
internal const val DROPPED = "DROPPED"

/** The first line of what `dumpsys accessibility` says, and the start of its line of the connection the system holds. */
private const val SAYS = "ACCESSIBILITY MANAGER"
private const val HOLDS = "Ui Automation["

/**
 * Whether the system took a new connection away. It `answers` while it says what it is, and `sees` while it has a
 * window. One whose end reached this process has neither. A system busy as the holder before died can take the new
 * connection away while it still starts it, and then this process hears of the end first and of the start after it: that
 * one answers, and every read of the agent said the app in front hung (10 in 160 connects just after a kill, on a busy
 * emulator). No window is what a display that is off has too, so the system is asked what it holds, in words the same
 * from Android 9 to 17; where it does not say, the connection is taken for good.
 */
internal fun takenAway(answers: Boolean, sees: Boolean, sdk: Int, dump: () -> String): Boolean = when {
    sees -> false
    !answers -> true
    sdk < 28 -> false
    else -> dump().let { SAYS in it && HOLDS !in it }
}

/** What a new connection is made again for, within the wait. */
private fun tryAgain(e: AgentFailure) = e.code == "AGENT_CONFLICT" || e.code == DROPPED

/**
 * `attempt` again while it is refused as AGENT_CONFLICT, or its connection is DROPPED, at most `waitMs`: the system
 * keeps UI automation for a holder that was killed for about 2 s after its process has gone (measured on an emulator:
 * held at 1.3 s, free at 2.3 s), and a client that only came too early must not be told that someone else holds the
 * device.
 */
internal fun <T> pastConflict(
    waitMs: Long,
    pauseMs: Long,
    clock: () -> Long,
    pause: (Long) -> Unit,
    attempt: () -> T,
): T {
    val end = clock() + waitMs
    while (true) {
        try {
            return attempt()
        } catch (e: AgentFailure) {
            if (!tryAgain(e) || clock() >= end) throw e
            pause(pauseMs)
        }
    }
}

/**
 * The connections of this process the system may hold still, let go by `letGo` (true once it holds nothing of one). A
 * connect that timed out on a loaded device was registered by the system all the same: every later open of the process
 * was refused as AGENT_CONFLICT for minutes, the device held by the very agent that asked (load 380).
 */
internal class Unreleased<C>(private val letGo: (C) -> Boolean) {
    private val kept = ArrayList<C>()

    /** `open` on a connection `made` for it, after letting go again of those kept; one whose open fails otherwise than by a conflict is let go. */
    fun <T> open(made: C, open: (C) -> T): T {
        kept.retainAll { !letGo(it) }
        try {
            return open(made)
        } catch (e: Throwable) {
            if (!(e is AgentFailure && tryAgain(e))) keep(made)
            throw e
        }
    }

    /** Lets go of one, as a connection whose open failed or that is closed, and keeps it where that failed. */
    fun keep(c: C) {
        if (!letGo(c)) kept += c
    }

    /**
     * A conflict that outlasted the wait, while one is kept, is that one: the system lets it go only with this process,
     * which says so as AGENT_UNAVAILABLE and ends, and the host's next call starts another agent.
     */
    fun told(e: AgentFailure): AgentFailure = if (e.code == "AGENT_CONFLICT" && kept.isNotEmpty()) {
        AgentFailure(
            "AGENT_UNAVAILABLE",
            "UI automation is held by this agent's own connection, which it could not let go after an open that failed: " +
                "the system lets it go when the agent ends, and the agent ends now",
            "try once more: the next call starts another agent",
            e,
        )
    } else if (e.code == DROPPED) {
        AgentFailure(
            "AGENT_UNAVAILABLE",
            "the system took UI automation away from this agent each time it connected: the agent ends now",
            "try once more: the next call starts another agent",
            e,
        )
    } else {
        e
    }
}
