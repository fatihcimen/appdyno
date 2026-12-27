package dev.appdyno.agent

import android.annotation.SuppressLint
import android.os.Build
import android.os.IBinder
import android.view.Display.DEFAULT_DISPLAY
import android.view.WindowInsets

/**
 * The keyboard closed by Back, which is the keyboard's only while the app asks for one: pressed as an app closes its
 * keyboard itself, it is the app's, and leaves its screen. The window manager hears within milliseconds that the app
 * asks no more; the input method service, and with it `dumpsys input_method`, half a second later. The service's own
 * hide is no way either: on Android 16 it showed the keyboard again, as the app still asked for it.
 */
@SuppressLint("PrivateApi") // the window manager's answer has no public form
object Keyboard {
    private val windows by lazy { Platform.asInterface("android.view.IWindowManager\$Stub", Platform.service("window")) }
    private val state by lazy { Class.forName("android.view.InsetsState") }
    private val source by lazy { Class.forName("android.view.InsetsSource") }

    /**
     * How long the app is to go on asking before the key. A read runs on the app's main thread, and what waited there for
     * its end comes right after it: an app's own close came 9 and 29 ms after the look, and the key found it closed.
     */
    private const val ASKS_MS = 200L
    private const val LOOK_MS = 20L

    /** True where it was told whether the app asks for the keyboard, and Back pressed if it does: no more is to be done. */
    fun hide(asked: () -> Boolean? = ::asked, sleep: (Long) -> Unit = Thread::sleep, back: () -> Unit): Boolean {
        for (look in 0..ASKS_MS / LOOK_MS) {
            if (look > 0) sleep(LOOK_MS)
            if (!(asked() ?: return false)) return true
        }
        back()
        return true
    }

    /** Whether the app asks for the keyboard; null where this Android does not say, as those before 14. */
    private fun asked(): Boolean? {
        if (Build.VERSION.SDK_INT < 34) return null
        return runCatching {
            val now = state.getConstructor().newInstance()
            windows.javaClass.getMethod("getWindowInsets", Int::class.javaPrimitiveType, IBinder::class.java, state)
                .invoke(windows, DEFAULT_DISPLAY, null, now)
            val sources = (0 until state.getMethod("sourceSize").invoke(now) as Int)
                .map { state.getMethod("sourceAt", Int::class.javaPrimitiveType).invoke(now, it) }
            sources.firstOrNull { source.getMethod("getType").invoke(it) == WindowInsets.Type.ime() }
                ?.let { source.getMethod("isVisible").invoke(it) as Boolean }
        }.getOrNull()
    }
}
