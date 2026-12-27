package dev.appdyno.fixture

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/**
 * A search field with a tap of its own, `clickable` on the field itself: a clickable tells its own focus, which it does
 * not have, and the tree says so of the field while it is typed into.
 */
class TapFieldActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var value by remember { mutableStateOf("") }
            val field = remember { FocusRequester() }
            Column(Modifier.fillMaxSize().padding(16.dp)) {
                Text("Tap field", Modifier.padding(top = 32.dp))
                BasicTextField(
                    value,
                    { value = it },
                    Modifier.testTag("tap_field").fillMaxWidth().background(Color.LightGray).clickable { field.requestFocus() }
                        .semantics { contentDescription = if (value.isEmpty()) "Where to" else "$value, 5 places" }.focusRequester(field).padding(16.dp),
                )
                Text(if (value.isEmpty()) "Nothing typed" else "Typed: $value", Modifier.testTag("tap_result"))
            }
        }
    }
}
