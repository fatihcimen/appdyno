package dev.appdyno.fixture

import android.app.Activity
import android.app.Dialog
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.FrameMetrics
import android.view.Window
import android.widget.FrameLayout

private val SCREENS = linkedMapOf(
    "form" to ("Form" to FormActivity::class.java),
    "list" to ("List" to ListActivity::class.java),
    "dialog" to ("Dialog" to DialogActivity::class.java),
    "compose" to ("Compose" to ComposeActivity::class.java),
    "ticker" to ("Ticker" to TickerActivity::class.java),
    "delayed" to ("Delayed" to DelayedActivity::class.java),
    "permission" to ("Permission" to PermissionActivity::class.java),
    "slowfocus" to ("Slow focus" to SlowFocusActivity::class.java),
    "web" to ("Web" to WebActivity::class.java),
    "showcase" to ("Showcase" to ShowcaseActivity::class.java),
)

/** Screens opened by link only (appdyno-fixture://open/<key>): measurement fixtures. */
private val LINKED = mapOf(
    "frames" to FramesActivity::class.java,
    "frozen" to FrozenActivity::class.java,
    "battery" to BatteryActivity::class.java,
    "list_stall" to StallListActivity::class.java,
    "list_heavy" to HeavyListActivity::class.java,
    "memory" to MemoryActivity::class.java,
    "cpu" to CpuActivity::class.java,
    "leak" to LeakActivity::class.java,
    "network" to NetworkActivity::class.java,
    "faults" to FaultsActivity::class.java,
    "late" to LateActivity::class.java,
    "web_late" to WebActivity::class.java,
    "web_long" to WebActivity::class.java,
    "covered_web" to WebActivity::class.java,
    "gestures" to GesturesActivity::class.java,
    "code" to CodeActivity::class.java,
    "a11y" to A11yActivity::class.java,
    "a11y_p3" to A11yP3Activity::class.java,
    "biometric" to BiometricActivity::class.java,
    "crash" to CrashActivity::class.java,
    "secure" to SecureActivity::class.java,
    "surface" to SurfaceActivity::class.java,
    "canvas" to CanvasActivity::class.java,
    "marquee" to MarqueeActivity::class.java,
    "marquee_jumps" to MarqueeActivity::class.java,
    "marquee_back" to MarqueeActivity::class.java,
    "marquee_cut" to MarqueeActivity::class.java,
    "banner" to BannerActivity::class.java,
    "locale" to LocaleActivity::class.java,
    "lifecycle" to LifecycleActivity::class.java,
    "photos" to PhotosActivity::class.java,
    "fold" to FoldActivity::class.java,
    "conditions" to ConditionsActivity::class.java,
    "fold_kept" to FoldKeptActivity::class.java,
    "sheet" to SheetActivity::class.java,
    "covered_sheet" to CoveredActivity::class.java,
    "covered_drawer" to CoveredActivity::class.java,
    "covered_faded" to CoveredActivity::class.java,
    "covered_overlay" to CoveredActivity::class.java,
    "covered_coach" to CoveredActivity::class.java,
    "covered_toolbar" to CoveredActivity::class.java,
    "covered_page" to CoveredActivity::class.java,
    "cut_tiles" to CutTilesActivity::class.java,
    "hosted_view" to HostedViewActivity::class.java,
    "moves_on" to MovesOnActivity::class.java,
    "layouts" to LayoutsActivity::class.java,
    "search_closes" to SearchClosesActivity::class.java,
    "tap_field" to TapFieldActivity::class.java,
    "data" to DataActivity::class.java,
)

/** The home screen; `appdyno-fixture://open/<screen>` opens a screen directly. */
class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // a store's build starts in Compose: code run for the first time, which a Baseline Profile is for
        if (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE == 0) {
            startActivity(Intent(this, ComposeStartActivity::class.java))
            finish()
            return
        }
        // the home screen `files/first_content_ms` after an empty window, as a React Native app's comes once its code ran
        val late = costMs("first_content_ms")
        if (late == null) {
            home()
        } else {
            setContentView(FrameLayout(this))
            window.decorView.postDelayed({ home() }, late)
        }
        route(intent)
        // the start's "fully drawn" mark (time to full display) `files/ttfd_ms` after the first frame is up;
        // a post from here runs at the first traversal, a good 100 ms before that frame is on screen
        window.addOnFrameMetricsAvailableListener(
            object : Window.OnFrameMetricsAvailableListener {
                var seen = false
                override fun onFrameMetricsAvailable(w: Window, metrics: FrameMetrics, dropped: Int) {
                    // frames delivered together each call this, also after the listener is gone
                    if (seen) return
                    seen = true
                    w.removeOnFrameMetricsAvailableListener(this)
                    w.decorView.postDelayed({ reportFullyDrawn() }, costMs("ttfd_ms") ?: 0)
                }
            },
            Handler(Looper.getMainLooper()),
        )
    }

    private fun home() = column {
        label("appdyno fixture", R.id.title)
        label("", R.id.push_extras)
        for (v in SCREENS.values) button(v.first) { startActivity(Intent(this@MainActivity, v.second)) }
        button("Crash") { throw IllegalStateException("fixture crash") }
        button("Freeze") { Thread.sleep(12_000) }
    }

    /** What a tapped push hands its launcher activity: its data, as the intent's extras. */
    private fun showExtras(intent: Intent?) {
        val extras = intent?.extras ?: return
        val text = extras.keySet().sorted().joinToString(", ") { "$it=${extras.getString(it)}" }
        findViewById<android.widget.TextView>(R.id.push_extras)?.text = "extras: $text"
        android.util.Log.i("appdyno-fixture", "launched with extras: $text")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        route(intent)
    }

    /** A link opens its screen, as one a tapped push carries in its `link` extra does, as an app's own code reads it. */
    private fun route(intent: Intent?) {
        showExtras(intent)
        val link = intent?.data ?: intent?.getStringExtra("link")?.let(android.net.Uri::parse)
        val key = link?.lastPathSegment ?: return
        (SCREENS[key]?.second ?: LINKED[key])?.let { startActivity(Intent(this, it).setData(link)) }
    }
}
