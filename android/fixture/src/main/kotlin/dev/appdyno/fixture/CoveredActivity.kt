package dev.appdyno.fixture

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.coordinatorlayout.widget.CoordinatorLayout
import com.google.android.material.bottomsheet.BottomSheetBehavior

private const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
private const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT

/**
 * What one view draws over another in the same window, by the link's key: `covered_sheet`, a persistent bottom sheet
 * expanded over a list, with no scrim, as a video app's player opens over its search results; `covered_drawer`, a
 * drawer kept behind the main screen, as React Native's drawers are; `covered_faded`, that drawer over it at alpha 0;
 * `covered_overlay`, a host as large as the screen that draws nothing but a snackbar at its foot, over a list a person
 * still sees whole; `covered_coach`, a view as large as the screen that takes every touch and shows a hint in a corner,
 * over a list seen through it; `covered_toolbar`, an article's bar of actions kept over the foot of its lines;
 * `covered_page`, a page that asks for a permission kept over an app's home, with a drawing, a title and two buttons.
 */
class CoveredActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(
            when (intent?.data?.lastPathSegment) {
                "covered_drawer" -> drawer(faded = false)
                "covered_faded" -> drawer(faded = true)
                "covered_overlay" -> overlay()
                "covered_coach" -> coach()
                "covered_toolbar" -> toolbar()
                "covered_page" -> page()
                else -> sheet()
            },
        )
    }

    private fun coach() = FrameLayout(this).apply {
        setBackgroundColor(Color.WHITE)
        addView(rows("Place", 6), FrameLayout.LayoutParams(MATCH, MATCH))
        val catcher = FrameLayout(context).apply { isClickable = true }
        catcher.aboveBar()
        catcher.addView(
            TextView(context).apply {
                text = "Tap anywhere to start"
                setBackgroundColor(Color.YELLOW)
                setPadding((12 * dp).toInt(), (12 * dp).toInt(), (12 * dp).toInt(), (12 * dp).toInt())
            },
            FrameLayout.LayoutParams(WRAP, WRAP, Gravity.BOTTOM or Gravity.END),
        )
        addView(catcher, FrameLayout.LayoutParams(MATCH, MATCH))
    }

    /** Lines under a bar of five actions across the screen's foot, raised over them: the last line wholly under it. */
    private fun toolbar() = FrameLayout(this).apply {
        setBackgroundColor(Color.WHITE)
        addView(rows("Line", 13), FrameLayout.LayoutParams(MATCH, MATCH))
        val bar = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundColor(Color.rgb(240, 240, 240))
            elevation = 8 * dp
            for (action in listOf("Save", "Language", "Find", "Theme", "Contents")) {
                addView(
                    TextView(context).apply {
                        text = action
                        gravity = Gravity.CENTER
                        isClickable = true
                    },
                    LinearLayout.LayoutParams(0, MATCH, 1f),
                )
            }
        }
        addView(bar, FrameLayout.LayoutParams(MATCH, (96 * dp).toInt(), Gravity.BOTTOM))
    }

    /** A white page over a home's rows, which takes no touch itself: its drawing has no words, and lies over most of them. */
    private fun page() = FrameLayout(this).apply {
        addView(rows("Shop", 8), FrameLayout.LayoutParams(MATCH, MATCH))
        val asks = context.panel(Color.WHITE, belowBar) {
            addView(ImageView(context).apply { setImageResource(android.R.drawable.ic_dialog_map) }, LinearLayout.LayoutParams(MATCH, 0, 1f))
            label("Where should it go?")
            button("Use my location") { }
            button("Enter an address") { }
        }
        addView(asks, FrameLayout.LayoutParams(MATCH, MATCH))
    }

    /** A host whose child stands at its foot above the system's bar, whose buttons would lie over a short one and take its touches. */
    private fun FrameLayout.aboveBar() = setOnApplyWindowInsetsListener { view, insets ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            view.setPadding(0, 0, 0, insets.getInsets(WindowInsets.Type.systemBars()).bottom)
        }
        insets
    }

    private val dp get() = resources.displayMetrics.density

    /** Where a screen's words begin: below a status bar as tall as an emulator's with a cutout, 52 dp, as edge to edge leaves it. */
    private val belowBar get() = (72 * dp).toInt()

    /** A row that takes a touch and holds its words in a text of its own, as a list's row and a React Native button do. */
    private fun LinearLayout.row(words: String) = addView(
        FrameLayout(context).apply {
            isClickable = true
            setPadding((24 * dp).toInt(), 0, 0, 0)
            val text = TextView(context).apply {
                text = words
                textSize = 18f
                gravity = Gravity.CENTER_VERTICAL
            }
            addView(text, FrameLayout.LayoutParams(MATCH, MATCH))
        },
        LinearLayout.LayoutParams(MATCH, (72 * dp).toInt()),
    )

    private fun rows(prefix: String, n: Int) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, belowBar, 0, 0)
        for (i in 1..n) row("$prefix $i")
    }

    private fun Context.panel(color: Int, first: Int = (24 * dp).toInt(), build: LinearLayout.() -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(color)
        setPadding((24 * dp).toInt(), first, (24 * dp).toInt(), (24 * dp).toInt())
        build()
    }

    private fun sheet() = CoordinatorLayout(this).apply {
        setBackgroundColor(Color.WHITE)
        addView(rows("Result", 12), CoordinatorLayout.LayoutParams(MATCH, MATCH))
        // a control drawn over the sheet though it comes before it, by its elevation, which a button's own animator of
        // its state would set back to 2 dp
        addView(
            Button(context).apply {
                text = "Help"
                stateListAnimator = null
                elevation = 16 * dp
            },
            CoordinatorLayout.LayoutParams(WRAP, WRAP).apply {
                gravity = Gravity.BOTTOM or Gravity.END
                setMargins(0, 0, (16 * dp).toInt(), (16 * dp).toInt())
            },
        )
        // a view as large as the first row that takes its touch and draws nothing: the row is seen through it
        addView(View(context).apply { isClickable = true }, CoordinatorLayout.LayoutParams(MATCH, (72 * dp).toInt()).apply { topMargin = belowBar })
        val sheet = FrameLayout(context).apply {
            isClickable = true
            elevation = 8 * dp
            addView(
                context.panel(Color.rgb(236, 236, 244)) {
                    label("Now playing")
                    button("Pause") { }
                    button("Comments") { }
                    label("Up next")
                },
            )
        }
        addView(
            sheet,
            CoordinatorLayout.LayoutParams(MATCH, (resources.displayMetrics.heightPixels * 0.6).toInt()).apply { behavior = BottomSheetBehavior<View>() },
        )
        sheet.post { BottomSheetBehavior.from(sheet).state = BottomSheetBehavior.STATE_EXPANDED }
    }

    private fun drawer(faded: Boolean) = FrameLayout(this).apply {
        val folders = context.panel(Color.rgb(230, 230, 230), belowBar) {
            label("Folders")
            row("Inbox")
            addView(View(context), LinearLayout.LayoutParams(MATCH, 0, 1f))
            row("Trash")
            button("Settings") { }
        }
        val notes = context.panel(Color.WHITE, belowBar) {
            label("Notes")
            addView(rows("Note", 3))
            addView(View(context), LinearLayout.LayoutParams(MATCH, 0, 1f))
            button("New note") { }
        }
        val drawerParams = FrameLayout.LayoutParams((resources.displayMetrics.widthPixels * 0.7).toInt(), MATCH)
        if (faded) {
            addView(notes, FrameLayout.LayoutParams(MATCH, MATCH))
            addView(folders.apply { alpha = 0f }, drawerParams)
        } else {
            addView(folders, drawerParams)
            addView(notes, FrameLayout.LayoutParams(MATCH, MATCH))
        }
    }

    private fun overlay() = FrameLayout(this).apply {
        setBackgroundColor(Color.WHITE)
        addView(rows("Item", 6), FrameLayout.LayoutParams(MATCH, MATCH))
        val host = FrameLayout(context)
        host.aboveBar()
        host.addView(
            LinearLayout(context).apply {
                orientation = LinearLayout.HORIZONTAL
                setBackgroundColor(Color.DKGRAY)
                setPadding((16 * dp).toInt(), (8 * dp).toInt(), (16 * dp).toInt(), (8 * dp).toInt())
                val saved = TextView(context).apply {
                    text = "Saved"
                    setTextColor(Color.WHITE)
                }
                addView(saved, LinearLayout.LayoutParams(0, WRAP, 1f))
                button("Undo") { }
            },
            FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM),
        )
        addView(host, FrameLayout.LayoutParams(MATCH, MATCH))
    }
}
