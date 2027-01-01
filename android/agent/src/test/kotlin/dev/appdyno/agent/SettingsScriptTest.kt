package dev.appdyno.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SettingsScriptTest {
    @Test
    fun theScalesComeBackAsTheyWere() {
        val script = SettingsScript.restore("global", listOf("a" to "1.0", "b" to "null", "c" to "0.5"))
        assertEquals("settings put global a 1.0; settings delete global b; settings put global c 0.5", script)
    }

    @Test
    fun aKeyOfAnotherNamespaceComesBackThere() {
        val script = SettingsScript.restore("system", listOf("user_rotation" to "0", "accelerometer_rotation" to "1"))
        assertEquals("settings put system user_rotation 0; settings put system accelerometer_rotation 1", script)
    }

    @Test
    fun aTurnPutBackWritesTheLockAgainAfterTheSystemsOwn() {
        val script = SettingsScript.restoreTurn(listOf("user_rotation" to "0", "accelerometer_rotation" to "1"))
        assertEquals(
            "settings put system user_rotation 0; settings put system accelerometer_rotation 1; " +
                "for i in 1 2 3; do sleep 1; settings put system accelerometer_rotation 1; done",
            script,
        )
    }

    @Test
    fun aTurnWhoseLockIsOnIsWrittenOnceAndNotAgainOverTheHosts() {
        val script = SettingsScript.restoreTurn(listOf("user_rotation" to "1", "accelerometer_rotation" to "0"))
        assertEquals("settings put system user_rotation 1; settings put system accelerometer_rotation 0", script)
    }

    /**
     * Runs a script as the device's shell would, each of its commands a stand-in that says what was asked of it: `front`
     * is what stands in front, and `opened` once the script has opened a page. A mirror's display is said before the
     * phone's own, whose line stands on the end of another, as on a Xiaomi.
     */
    private fun ran(
        script: String,
        front: String,
        sdk: Int = 37,
        opened: String = "com.android.settings/.DateTime",
    ): List<String> {
        val fakes = """
            front='$front'
            getprop() { if [ "${'$'}1" = ${SettingsScript.PUT_BACK} ]; then echo "${'$'}back"; else echo $sdk; fi; }
            dumpsys() {
              echo "  Display: mDisplayId=143"; echo "  mFocusedApp=null"
              echo "  mInputMethodWindow=null  Display: mDisplayId=0 (organized)"
              echo "  mFocusedApp=ActivityRecord{202050692 u0 ${'$'}front t13068}"
            }
            cmd() { echo priority=0; echo com.oem.home/.Launcher; }
            settings() { if [ "${'$'}1" = get ]; then case "${'$'}3" in user_rotation) echo "${'$'}{turn:-${'$'}stands}";; *) echo ${'$'}stands;; esac; else echo "settings ${'$'}*" >&3; fi; }
            timeout() { echo "timeout ${'$'}1" >&3; shift; "${'$'}@"; }
            am() { echo "am ${'$'}1 ${'$'}2" >&3; front='$opened'; }
            input() { echo "input ${'$'}*" >&3; }
        """.trimIndent()
        val p = ProcessBuilder("sh", "-c", "exec 3>&1\n$fakes\n$script").start()
        val out = p.inputStream.bufferedReader().readLines()
        p.waitFor()
        return out
    }

    @Test
    fun aLockedTurnUndoneUnderTheHomeScreenLeavesItForAMoment() {
        val back = SettingsScript.undoTurn(listOf("user_rotation" to "0", "accelerometer_rotation" to "0"))
        val puts = listOf("settings put system user_rotation 0", "settings put system accelerometer_rotation 0")
        // waited for, as the system writes the rotation it kept once the page is in front, for no longer than 5 s, and
        // twice, as it now and then misses that the home screen was left
        val page = listOf("timeout 5", "am start -W")
        val left = listOf("settings put system accelerometer_rotation 1") + page + page
        assertEquals(left + puts + "input keyevent HOME", ran(back, "com.oem.home/.Launcher"))
        assertEquals(puts, ran(back, "dev.appdyno.fixture/.ListActivity"))
        assertEquals(puts, ran(back, "com.oem.home/.Launcher", sdk = 33))
        // an app that opened over the page meanwhile, a person's or the next session's, stays in front
        assertEquals(left + puts, ran(back, "com.oem.home/.Launcher", opened = "dev.appdyno.fixture/.ListActivity"))
    }

    @Test
    fun aTurnUndoneToTheSensorIsPutBackAsBefore() {
        val turn = listOf("user_rotation" to "0", "accelerometer_rotation" to "1")
        assertEquals(SettingsScript.restoreTurn(turn), SettingsScript.undoTurn(turn))
    }

    @Test
    fun aTurnUnderAHostsIsUndoneOnceThatHostPutItsOwnBack() {
        val before = listOf("user_rotation" to "1", "accelerometer_rotation" to "0")
        val found = listOf("user_rotation" to "0", "accelerometer_rotation" to "0")
        val back = SettingsScript.undoTurnOver(found, before)
        val puts = listOf("settings put system user_rotation 1", "settings put system accelerometer_rotation 0")
        assertEquals(puts, ran("stands=0; $back", "dev.appdyno.fixture/.ListActivity"))
        assertEquals(emptyList<String>(), ran("stands=1; $back", "dev.appdyno.fixture/.ListActivity"))
        assertEquals("true", SettingsScript.undoTurnOver(listOf("user_rotation" to "1; reboot"), before))
    }

    @Test
    fun aTurnAHostPutBackUnderTheHomeScreenIsUndoneThoughTheRotationReadsUpright() {
        // the home screen stands upright, and the system writes 0 over what the host has just put back
        val found = listOf("user_rotation" to "1", "accelerometer_rotation" to "0")
        val back = SettingsScript.undoTurnOver(found, listOf("user_rotation" to "0", "accelerometer_rotation" to "1"))
        val on = "settings put system accelerometer_rotation 1"
        val undone = listOf("settings put system user_rotation 0", on, on, on, on)
        assertEquals(undone, ran("turn=0; stands=0; $back", "com.oem.home/.Launcher"))
        // in an app it is that host's own turn, which still stands, as it is where no rotation is kept
        assertEquals(emptyList<String>(), ran("turn=0; stands=0; $back", "dev.appdyno.fixture/.ListActivity"))
        assertEquals(emptyList<String>(), ran("turn=0; stands=0; $back", "com.oem.home/.Launcher", sdk = 33))
        // a lock that is not as that host found it is no turn put back
        assertEquals(emptyList<String>(), ran("turn=0; stands=1; $back", "com.oem.home/.Launcher"))
    }

    @Test
    fun aTurnAHostSaidItPutBackIsUndoneThoughTheSystemWroteOverIt() {
        // just after a turn upright SystemUI writes a rotation of 0 over the 1 the host put back, in an app too
        val found = listOf("user_rotation" to "1", "accelerometer_rotation" to "0")
        val back = SettingsScript.undoTurnOver(found, listOf("user_rotation" to "0", "accelerometer_rotation" to "1"))
        val on = "settings put system accelerometer_rotation 1"
        val undone = listOf("settings put system user_rotation 0", on, on, on, on)
        val app = "dev.appdyno.fixture/.ListActivity"
        assertEquals(undone, ran("turn=0; stands=0; back='1 0'; $back", app))
        assertEquals(undone, ran("turn=0; stands=0; back='1 0'; $back", app, sdk = 33))
        // one that said nothing has its turn standing, and so has one that put back another turn than it found first
        assertEquals(emptyList<String>(), ran("turn=0; stands=0; back=; $back", app))
        assertEquals(emptyList<String>(), ran("turn=0; stands=0; back='0 0'; $back", app))
    }

    @Test
    fun aConnectionLetGoLeavesTheScreenAsItIsToStand() {
        val leaves = { turn: String, lock: String -> SettingsScript.leaves(listOf("user_rotation" to turn, "accelerometer_rotation" to lock)) }
        assertEquals(1, leaves("1", "0"))
        assertEquals(0, leaves("0", "0"))
        // a device that never set its rotation stands upright under its lock
        assertEquals(0, leaves("null", "0"))
        // by the sensor, whatever rotation the system wrote beside it
        assertEquals(SettingsScript.BY_SENSOR, leaves("1", "1"))
        assertEquals(SettingsScript.BY_SENSOR, leaves("0", "null"))
    }

    @Test
    fun whatTheSystemWroteAsItLetGoIsPutBackAsItStoodBefore() {
        val on = listOf("user_rotation" to "0", "accelerometer_rotation" to "1")
        val locked = listOf("user_rotation" to "1", "accelerometer_rotation" to "0")
        assertEquals(SettingsScript.restoreTurn(on), SettingsScript.keepTurn(on, locked))
        assertEquals(SettingsScript.restoreTurn(locked), SettingsScript.keepTurn(locked, on))
        val turned = listOf("user_rotation" to "0", "accelerometer_rotation" to "0")
        assertEquals(SettingsScript.restoreTurn(locked), SettingsScript.keepTurn(locked, turned))
    }

    @Test
    fun aRotationTheSystemLeftIsNotWrittenAgain() {
        val locked = listOf("user_rotation" to "1", "accelerometer_rotation" to "0")
        assertEquals(null, SettingsScript.keepTurn(locked, locked))
        // by the sensor the system writes the rotation the screen shows: only a locked one is anyone's
        val on = listOf("user_rotation" to "0", "accelerometer_rotation" to "1")
        assertEquals(null, SettingsScript.keepTurn(on, listOf("user_rotation" to "1", "accelerometer_rotation" to "1")))
    }

    @Test
    fun anythingButANumberIsLeftAlone() {
        assertEquals("true", SettingsScript.restore("global", listOf("a" to "1; reboot")))
    }

    @Test
    fun theWatcherWaitsForTheAgentToGoFirst() {
        val w = SettingsScript.watch(42, SettingsScript.restore("system", listOf("a" to "1")))
        assertTrue(w, w.startsWith("while kill -0 42 2>/dev/null; do sleep 1; done; settings put system a 1"))
    }

    @Test
    fun aTurnIsPutBackByItsWatcherAsByARelease() {
        val turn = listOf("user_rotation" to "0", "accelerometer_rotation" to "1")
        val w = SettingsScript.watch(42, SettingsScript.restoreTurn(turn))
        assertEquals("while kill -0 42 2>/dev/null; do sleep 1; done; ${SettingsScript.restoreTurn(turn)}", w)
    }
}
