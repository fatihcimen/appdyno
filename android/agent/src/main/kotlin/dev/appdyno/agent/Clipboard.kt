package dev.appdyno.agent

import android.content.ClipData
import android.content.ClipDescription
import android.os.Build
import android.os.PersistableBundle
import android.util.Log

/** A paste by the clipboard, with what it held before put back after, however the paste ended (pure, unit tested). */
object ClipPaste {
    /**
     * `saved` the clip there before (null: none), `set` the text's, `paste` it, then `restore` the one saved, in a
     * `finally`. A clipboard that cannot be read is not written: what a person had there would be lost.
     */
    fun <C : Any> around(saved: () -> C?, set: () -> Unit, paste: () -> Boolean, restore: (C?) -> Unit): Boolean {
        val was = runCatching(saved).getOrElse { return false }
        try {
            set()
            return paste()
        } finally {
            restore(was)
        }
    }
}

/** The device clipboard, read and written as the shell package (allowed in the background). */
class Clipboard {
    private val service: Any by lazy { Platform.asInterface("android.content.IClipboard\$Stub", Platform.service("clipboard")) }

    fun set(text: String) = put(ClipData.newPlainText("appdyno", text))

    fun get(): String? {
        val clip = clip() ?: return null
        return if (clip.itemCount > 0) clip.getItemAt(0).text?.toString() else null
    }

    private fun clip() = Platform.callByTypes(service, "getPrimaryClip", SHELL) as ClipData?

    private fun put(clip: ClipData) {
        Platform.callByTypes(service, "setPrimaryClip", clip, SHELL)
    }

    /**
     * `text` pasted by `paste`, the clip that was there put back after, or none where there was none. The text's clip is
     * marked sensitive, so the system neither shows nor syncs it. Nothing of the clip before is said or logged.
     */
    fun pasting(text: String, paste: () -> Boolean): Boolean = ClipPaste.around(
        ::clip,
        {
            put(
                ClipData.newPlainText("appdyno", text).apply {
                    if (Build.VERSION.SDK_INT >= 33) description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
                },
            )
        },
        paste,
    ) { was ->
        // one that cannot go back, as a clip of another app's files, leaves none: never the text typed. Whether it went back
        // is logged, never what it held
        runCatching { if (was != null) put(was) else clear() }
            .onSuccess { Log.i(TextInput.TAG, "the clipboard after a paste: restored: yes") }
            .onFailure {
                runCatching(::clear)
                Log.w(TextInput.TAG, "the clipboard could not be put back as it was: it is cleared; restored: no")
            }
    }

    private fun clear() {
        Platform.callByTypes(service, "clearPrimaryClip", SHELL)
    }

    companion object {
        const val SHELL = "com.android.shell"
    }
}
