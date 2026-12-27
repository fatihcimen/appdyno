package dev.appdyno.agent

/** The screen's turns since the automation connected, and what of them goes back as it is let go. */
class Turns {
    /** The last turn of the screen was one its host wrote down. */
    @Volatile
    private var kept = false

    /** The rotation before the first turn no host wrote down, which goes back when the automation is let go. */
    private var before: List<String>? = null

    /** The rotation a host found and wrote down as it turned the screen after that, and puts back itself. */
    private var hostFound: List<String>? = null

    /**
     * Puts [before] back if this process ends before the automation is let go, as a killed agent lets go of nothing: a
     * phone's is killed at its session's end, sooner than the release after the last host leaves.
     */
    private var watcher: Process? = null

    private fun rotation() = ROTATION.map { sh("settings", "get", "system", it).trim() }

    /** Before a turn: `kept`, its host wrote the lock down and puts it back itself. */
    @Synchronized
    fun turning(kept: Boolean) {
        this.kept = kept
        val first = before
        if (kept) {
            if (first == null || (hostFound != null && !saidBack())) return
            // what the turn before it found is not that host's to know: it goes back once the host put its own back
            val found = rotation()
            hostFound = found
            // what was put back before this turn is not this turn put back
            sh("setprop", SettingsScript.PUT_BACK, "")
            watch(SettingsScript.undoTurnOver(ROTATION.zip(found), ROTATION.zip(first)))
        } else if (first == null || hostFound != null) {
            val was = first ?: rotation()
            before = was
            hostFound = null
            watch(SettingsScript.undoTurn(ROTATION.zip(was)))
        }
    }

    private fun watch(back: String) {
        watcher?.destroy()
        watcher = ProcessBuilder("sh", "-c", SettingsScript.watch(android.os.Process.myPid(), back)).start()
    }

    /** What puts the rotation right: how the connection is to leave it, and, once it is let go, the words for the rest, if any. */
    class Going(val leaves: Int, val then: () -> String?)

    /**
     * Asked before the automation is let go. A turn a host wrote down stays, and that host puts it back; any other goes
     * back to how it was before, as a person's turn in a window does, also where a host turned the screen after it and
     * has put its own back. With no turn at all it stays as it stands now, not as it was found.
     */
    @Synchronized
    fun lettingGo(): Going {
        val stood = ROTATION.zip(rotation())
        val stays = kept && !hostPutBack()
        val undone = if (stays) null else before?.let { ROTATION.zip(it) }
        before = null
        hostFound = null
        watcher?.destroy()
        watcher = null
        return Going(SettingsScript.leaves(undone ?: stood)) {
            when {
                undone != null -> SettingsScript.undoTurn(undone)
                stays -> SettingsScript.restoreTurn(stood)
                else -> SettingsScript.keepTurn(stood, ROTATION.zip(rotation()))
            }
        }
    }

    /** The host that turned the screen last has put back what it found. */
    private fun hostPutBack(): Boolean {
        val back = hostFound?.let { SettingsScript.putBack(ROTATION.zip(it)) } ?: return false
        return sh("sh", "-c", "if $back; then echo back; fi").trim() == "back"
    }

    /** That host has said so: its next turn is one of its own, over what stands then. */
    private fun saidBack() = hostFound?.let { SettingsScript.said(ROTATION.zip(it)) } == sh("getprop", SettingsScript.PUT_BACK).trim()

    private companion object {
        /** A turn of the screen, the user rotation before the lock, which turns the screen to it. */
        val ROTATION = listOf("user_rotation", "accelerometer_rotation")
    }
}
