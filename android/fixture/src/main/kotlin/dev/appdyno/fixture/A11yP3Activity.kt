package dev.appdyno.fixture

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.colorspace.ColorSpaces
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * A Display P3 colour for the audit's contrast proof (a11y-core §3.3, F11): P3(180, 0, 255) on white is 4.4914:1 by
 * the P3 matrix in a P3 picture, about 4.3586 in an sRGB one, which clips it to #C500FF, and 4.7894 were P3's values
 * read as sRGB's. The window asks for the wide gamut (the manifest's colorMode), so a wide display draws the colour
 * itself.
 */
class A11yP3Activity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            Column(Modifier.fillMaxSize().background(Color.White).padding(top = 96.dp, start = 16.dp)) {
                Text(
                    "Display P3 4.4914",
                    Modifier.testTag("a11y_p3"),
                    color = Color(180 / 255f, 0f, 1f, colorSpace = ColorSpaces.DisplayP3),
                    fontSize = 12.sp,
                )
            }
        }
    }
}
