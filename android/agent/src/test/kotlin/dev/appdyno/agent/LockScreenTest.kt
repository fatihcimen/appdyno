package dev.appdyno.agent

import android.view.accessibility.AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY
import android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION
import android.view.accessibility.AccessibilityWindowInfo.TYPE_INPUT_METHOD
import android.view.accessibility.AccessibilityWindowInfo.TYPE_SYSTEM
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LockScreenTest {
    private val ui = LockScreen.SYSTEM_UI
    private val bar = LockWindow(1, TYPE_SYSTEM, false, ui)
    private val keyguard = LockWindow(2, TYPE_SYSTEM, true, ui)
    private val app = LockWindow(3, TYPE_APPLICATION, false, "dev.appdyno.fixture")

    @Test
    fun theSystemUisWindowInFrontWithOnlyItsOwnAndTheKeyboardOverItIsTheLockScreen() {
        assertNull(LockScreen.refusal(listOf(bar, keyguard, app)))
        assertNull(LockScreen.refusal(listOf(LockWindow(4, TYPE_INPUT_METHOD, false, "com.google.android.inputmethod.latin"), keyguard)))
    }

    @Test
    fun anAppInFrontOrOverItOrNoFocusIsNone() {
        assertEquals("the window in front is not the lock screen's", LockScreen.refusal(listOf(bar, app.copy(focused = true), keyguard.copy(focused = false))))
        // an app's window of the system kind, as an overlay is, says whose it is
        assertEquals("the window in front is not the lock screen's", LockScreen.refusal(listOf(LockWindow(5, TYPE_SYSTEM, true, "evil.app"))))
        assertEquals("another window is over the lock screen", LockScreen.refusal(listOf(app, keyguard)))
        assertEquals("another window is over the lock screen", LockScreen.refusal(listOf(LockWindow(6, TYPE_ACCESSIBILITY_OVERLAY, false, "evil.app"), keyguard)))
        // one of the system's kind over it, as the launcher's navigation bar is, is the host's to read by its type
        assertNull(LockScreen.refusal(listOf(LockWindow(7, TYPE_SYSTEM, false, "com.google.android.apps.nexuslauncher"), keyguard)))
        assertEquals("no window has the focus", LockScreen.refusal(listOf(bar, keyguard.copy(focused = false))))
        assertEquals("no window has the focus", LockScreen.refusal(emptyList()))
    }

    @Test
    fun theEntryIsWhatItsViewsSay() {
        val pin = "$ui:id/pinEntry"
        assertEquals(LockEntry.KEYS, LockScreen.entryOf(setOf(pin), takesKeys = true))
        assertEquals(LockEntry.KEYS, LockScreen.entryOf(setOf("$ui:id/passwordEntry"), takesKeys = true))
        assertEquals(LockEntry.WAIT, LockScreen.entryOf(setOf(pin), takesKeys = false))
        assertEquals(LockEntry.PATTERN, LockScreen.entryOf(setOf("$ui:id/lockPatternView"), takesKeys = false))
        assertEquals(LockEntry.NONE, LockScreen.entryOf(emptySet(), takesKeys = false))
        // an app's view of the same name is no entry of the system UI's
        assertEquals(LockEntry.NONE, LockScreen.entryOf(setOf("evil.app:id/pinEntry"), takesKeys = true))
    }

    @Test
    fun onlyAnEntryThatTakesKeysIsTypedOn() {
        assertNull(LockScreen.refusalOf(LockEntry.KEYS))
        for (e in listOf(LockEntry.PATTERN, LockEntry.WAIT, LockEntry.NONE)) assertEquals("DEVICE_LOCKED", LockScreen.refusalOf(e)?.code)
        assertEquals("its lock is a pattern, which a saved passcode cannot type", LockScreen.refusalOf(LockEntry.PATTERN)?.message)
    }
}
