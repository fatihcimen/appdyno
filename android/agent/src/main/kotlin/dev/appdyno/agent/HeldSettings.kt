package dev.appdyno.agent

/**
 * Settings of one namespace, written down before the first change and put back as they were on request. If this
 * process dies first (killed, crashed), a separate shell process watching it puts them back.
 */
class HeldSettings(private val namespace: String, private val keys: List<String>) {
    private var saved: List<String>? = null
    private var watcher: Process? = null

    /** Writes them down, once: true when this call did. */
    @Synchronized
    fun hold(): Boolean {
        if (saved != null) return false
        val old = keys.map { sh("settings", "get", namespace, it).trim() }
        saved = old
        watcher = ProcessBuilder("sh", "-c", SettingsScript.watch(android.os.Process.myPid(), SettingsScript.restore(namespace, keys.zip(old)))).start()
        return true
    }

    /** Back as they were; nothing when they were not written down. */
    @Synchronized
    fun restore() {
        val old = saved ?: return
        saved = null
        watcher?.destroy()
        watcher = null
        sh("sh", "-c", SettingsScript.restore(namespace, keys.zip(old)))
    }
}

fun sh(vararg cmd: String): String {
    val p = ProcessBuilder(*cmd).redirectErrorStream(true).start()
    val out = p.inputStream.bufferedReader().readText()
    p.waitFor()
    return out
}

/** The shell text that puts settings back (pure, unit tested). */
object SettingsScript {
    /**
     * Where a host says what it put back of a turn, `<user_rotation> <accelerometer_rotation>`, on the device and in the
     * same command: it may have no connection to the agent then, and the agent may end before it asks. As rotation.ts.
     */
    const val PUT_BACK = "debug.appdyno.turn_back"

    /** A key that had no value (a device that never set it) is deleted, anything not a number is left alone. */
    fun restore(namespace: String, old: List<Pair<String, String>>) = old.joinToString("; ") { (k, v) ->
        when {
            v == "null" -> "settings delete $namespace $k"
            Regex("[0-9.]+").matches(v) -> "settings put $namespace $k $v"
            else -> "true"
        }
    }

    /**
     * A turn put back. A phone that answers a new user rotation with a lock of its own (a REDMI 15C with HyperOS 3.0)
     * writes it some time after ours, so auto-rotate is written again, each second for three. A lock is not: the phone's
     * own is the same, and writing it again would undo what the host puts back in those 3 s.
     */
    fun restoreTurn(old: List<Pair<String, String>>): String {
        val sensor = old.filter { (k, v) -> k == "accelerometer_rotation" && v != "0" }
        if (sensor.isEmpty()) return restore("system", old)
        return "${restore("system", old)}; for i in 1 2 3; do sleep 1; ${restore("system", sensor)}; done"
    }

    /**
     * The activity in front on the phone's own display. Each display says its own, a mirror's first and with none, and
     * nothing anchors the phone's line: a Xiaomi prints it on the end of another.
     */
    private const val FOCUSED_APP =
        "dumpsys window displays 2>/dev/null | " +
            "sed -E -e '/Display: mDisplayId=[1-9]/,/Display: mDisplayId=0|^WINDOW MANAGER/" +
            "{/Display: mDisplayId=0|^WINDOW MANAGER/!d;}' | grep -m1 mFocusedApp"

    /** Leaves in `under` whether the home screen is in front, on an Android that keeps a locked screen's rotation there. */
    private val UNDER_HOME = listOf(
        "home=\$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -n 1)",
        "under=",
        "if [ \"\$(getprop ro.build.version.sdk)\" -ge 34 ]; then " +
            "case \"\$($FOCUSED_APP)\" in *\" \${home%%/*}/\"*) under=1;; esac; fi",
    ).joinToString("; ")

    /**
     * A turn undone, so that it holds. The home screen stands upright whatever the lock says: as it comes in front,
     * Android 14 and later keep the lock's rotation, and write it over any put since once an app opens. A locked screen's
     * goes back from a page of Settings opened for most of a second, in a task of its own that is out of Recents and gone
     * once left, with auto-rotate on meanwhile: the system writes what it kept only over a locked screen. The page is
     * waited for, 5 s at most, as the system writes it once the page is in front, which may be after a put that did not
     * wait. It is opened twice, as the system now and then misses that the home screen was left, and looks again at each
     * page. The home screen comes back only where that page is still in front: an app that opened meanwhile, a person's
     * or the next session's, was sent behind it, and its start, waited for, never ended.
     */
    fun undoTurn(old: List<Pair<String, String>>): String {
        if (old.none { (k, v) -> k == "accelerometer_rotation" && v == "0" }) return restoreTurn(old)
        return listOf(
            UNDER_HOME,
            "if [ \"\$under\" ]; then settings put system accelerometer_rotation 1; " +
                "for n in 1 2; do timeout 5 am start -W -f 0x58810000 -a android.settings.DATE_SETTINGS >/dev/null 2>&1; done; fi",
            restoreTurn(old),
            "if [ \"\$under\" ]; then " +
                "case \"\$($FOCUSED_APP)\" in " +
                "*\" com.android.settings/\"*) input keyevent HOME;; esac; fi",
        ).joinToString("; ")
    }

    /** A turn undone only once the host that turned the screen after it put back what it `found`: one that stands is left to it. */
    fun undoTurnOver(found: List<Pair<String, String>>, old: List<Pair<String, String>>): String {
        val back = putBack(found) ?: return "true"
        return "if $back; then ${undoTurn(old)}; fi"
    }

    /**
     * True in a shell where a host put back what it `found`, which it says itself: SystemUI writes a rotation of 0 some
     * time after a locked screen came upright, and over a put made meanwhile it reads as that host's own upright turn.
     * One of a version that does not say it is told by how the screen stands.
     */
    fun putBack(found: List<Pair<String, String>>): String? {
        val stands = standsAs(found) ?: return null
        return "{ [ \"\$(getprop $PUT_BACK)\" = \"${said(found)}\" ] || { $stands; }; }"
    }

    /** `found` as a host says it at [PUT_BACK]. */
    fun said(found: List<Pair<String, String>>) = found.joinToString(" ") { (_, v) -> v }

    /**
     * True in a shell where the screen stands as `found`. Under the home screen, which stands upright, the system writes
     * the rotation as 0 over what a host has just put back, and keeps that one to itself: the lock alone tells there.
     * None where `found` is not what `settings get` says.
     */
    fun standsAs(found: List<Pair<String, String>>): String? {
        if (found.any { (_, v) -> !Regex("[0-9]+|null").matches(v) }) return null
        val each = found.joinToString(" && ") { (k, v) ->
            val now = "\$(settings get system $k)"
            // "10" is the home screen in front and a rotation of 0
            if (k == "user_rotation") "{ [ \"$now\" = $v ] || [ \"\$under$now\" = 10 ]; }" else "[ \"$now\" = $v ]"
        }
        return "$UNDER_HOME; $each"
    }

    /**
     * A turn as it stood before the automation was let go, where that changed it: the system puts back the lock it found
     * when the automation connected, over a person's own since, and over an earlier agent's undone turn. None where the
     * lock is as it was, with its rotation: by the sensor the system writes the rotation the screen shows.
     */
    fun keepTurn(stood: List<Pair<String, String>>, now: List<Pair<String, String>>): String? {
        val lock = "accelerometer_rotation"
        val sameLock = stood.toMap()[lock] == now.toMap()[lock]
        return if (stood == now || (sameLock && stood.toMap()[lock] == "1")) null else restoreTurn(stood)
    }

    /** A UI automation connection's word for a screen that turns by its sensor (its INITIAL_FROZEN_ROTATION_UNSPECIFIED). */
    const val BY_SENSOR = -1

    /** The rotation a connection is to leave the screen locked at, where it is to stand as `turn`, or [BY_SENSOR]. */
    fun leaves(turn: List<Pair<String, String>>): Int {
        val (rotation, lock) = turn.map { (_, v) -> v }
        return if (lock == "0") rotation.toIntOrNull() ?: 0 else BY_SENSOR
    }

    /** Runs `then` once the process `pid` has ended, however it ended. */
    fun watch(pid: Int, then: String) = "while kill -0 $pid 2>/dev/null; do sleep 1; done; $then"
}
