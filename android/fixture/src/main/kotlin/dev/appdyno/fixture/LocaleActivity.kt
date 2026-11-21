package dev.appdyno.fixture

import android.app.Activity
import android.os.Bundle
import android.text.TextUtils
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The language this launch runs in, as an app is told it, and words from the app's own resources, which a
 * pseudo-language rewrites: one line in a box of a fixed width that cuts longer words with an ellipsis, and one that
 * wraps and so shows all it holds.
 */
class LocaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        column {
            label("language: ${resources.configuration.locales[0].toLanguageTag()}", R.id.result)
            label(getString(R.string.locale_whole), R.id.locale_whole)
            addView(
                TextView(context).apply {
                    text = getString(R.string.locale_cut)
                    textSize = 18f
                    id = R.id.locale_cut
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                },
                LinearLayout.LayoutParams((240 * resources.displayMetrics.density).toInt(), LinearLayout.LayoutParams.WRAP_CONTENT),
            )
        }
    }
}
