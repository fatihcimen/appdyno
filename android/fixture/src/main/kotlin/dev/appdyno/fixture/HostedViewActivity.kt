package dev.appdyno.fixture

import android.os.Bundle
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView

/**
 * A page of Compose's under a title, scrolled by two rows and a little, that holds an Android view with rows of Compose's
 * in it, as a page half moved to Compose does. Android knows no list around the view, and gives its whole box.
 */
class HostedViewActivity : ComponentActivity() {
    private var told by mutableStateOf("Nothing touched")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val scroll = ScrollState(((2 * ROW + 6) * resources.displayMetrics.density).toInt())
        setContent {
            Column(Modifier.padding(top = 72.dp)) {
                Text(told, Modifier.fillMaxWidth().height((3 * ROW).dp).clickable { told = "Touched the title" })
                Column(Modifier.verticalScroll(scroll)) {
                    AndroidView(
                        factory = { context ->
                            val rows = ComposeView(context).apply {
                                setContent {
                                    Column {
                                        for (i in 1..8) {
                                            val row = Modifier.fillMaxWidth().height(ROW.dp)
                                            Text("Row $i", row.clickable { told = "Touched row $i" })
                                        }
                                    }
                                }
                            }
                            FrameLayout(context).apply { addView(rows) }
                        },
                        modifier = Modifier.fillMaxWidth().height((8 * ROW).dp),
                    )
                    Spacer(Modifier.height(1200.dp))
                }
            }
        }
    }

    private companion object {
        const val ROW = 48
    }
}
