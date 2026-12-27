package dev.appdyno.fixture

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp

/**
 * A search that closes the keyboard itself, `?ms=` after it is asked for, and has its rows a second after that, as from
 * a server: Back, pressed for a keyboard that is gone, leaves it.
 */
class SearchClosesActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val closes = intent.data?.getQueryParameter("ms")?.toLongOrNull() ?: 0
        val main = Handler(Looper.getMainLooper())
        setContent {
            var words by remember { mutableStateOf("") }
            var rows by remember { mutableStateOf(0) }
            var opened by remember { mutableStateOf(0) }
            val keyboard = LocalSoftwareKeyboardController.current
            Column(Modifier.padding(16.dp)) {
                BasicTextField(
                    words,
                    { words = it },
                    Modifier.testTag("search_field").padding(top = 32.dp).fillMaxWidth().background(Color.LightGray).padding(16.dp),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(
                        onSearch = {
                            main.postDelayed({ keyboard?.hide() }, closes)
                            main.postDelayed({ rows = 3 }, closes + ROWS_MS)
                        },
                    ),
                    singleLine = true,
                )
                Text(if (opened > 0) "Opened: $opened" else "Nothing opened", Modifier.testTag("search_opened"))
                for (i in 1..rows) Text("Found $i", Modifier.fillMaxWidth().clickable { opened = i }.padding(16.dp))
            }
        }
    }

    private companion object {
        const val ROWS_MS = 1_000L
    }
}
