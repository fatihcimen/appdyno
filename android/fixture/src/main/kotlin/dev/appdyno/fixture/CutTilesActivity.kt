package dev.appdyno.fixture

import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

private const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT

/**
 * Results in tiles of Compose's, each in a view of its own, in a list of Android's views that has scrolled between a bar
 * of filters and one of pages: a shop's results as many build them. Compose gives a tile's whole box, also of what the
 * list cuts off, which lies over the filters by its numbers and is seen nowhere there.
 */
class CutTilesActivity : ComponentActivity() {
    private val dp get() = resources.displayMetrics.density

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val told = TextView(this).apply { text = "Nothing touched" }
        fun bar(vararg names: String) = LinearLayout(this).apply {
            setBackgroundColor(Color.WHITE)
            for (name in names) {
                val chip = TextView(context).apply {
                    text = name
                    gravity = Gravity.CENTER
                    setOnClickListener { told.text = "Touched $name" }
                }
                addView(chip, LinearLayout.LayoutParams(0, MATCH, 1f))
            }
        }
        val tiles = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        for (i in 1..6) {
            val tile = ComposeView(this).apply {
                setContent {
                    Column(Modifier.fillMaxWidth().height(TILE.dp).clickable { told.text = "Touched tile $i" }) {
                        // what a shop's picture tells of itself, over all of the tile but its foot
                        Box(Modifier.fillMaxWidth().weight(1f).semantics { contentDescription = "Picture of $i" })
                        Text("Price of $i", Modifier.padding(16.dp))
                    }
                }
            }
            tiles.addView(tile, LinearLayout.LayoutParams(MATCH, (TILE * dp).toInt()))
        }
        val list = ScrollView(this).apply { addView(tiles) }
        setContentView(
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, (72 * dp).toInt(), 0, (48 * dp).toInt())
                addView(told, LinearLayout.LayoutParams(MATCH, (32 * dp).toInt()))
                addView(bar("Sort", "Brand", "Colour"), LinearLayout.LayoutParams(MATCH, (56 * dp).toInt()))
                addView(list, LinearLayout.LayoutParams(MATCH, 0, 1f))
                addView(bar("Home", "Basket"), LinearLayout.LayoutParams(MATCH, (56 * dp).toInt()))
            },
        )
        // the first tile's last 80 dp are left of it, its middle under the filters
        list.post { list.scrollTo(0, ((TILE - 80) * dp).toInt()) }
    }

    private companion object {
        const val TILE = 240
    }
}
