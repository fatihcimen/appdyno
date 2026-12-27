package dev.appdyno.fixture

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.view.WindowInsets
import android.webkit.WebView
import android.widget.FrameLayout

private const val LATE_PAGE_MS = 2_500L

/** A shop's results under a bar of filters the page keeps over them: the middle of the first card is the filter's. */
private const val BAR_PAGE = """
    <html><head><title>Fixture shop</title><meta name='viewport' content='width=device-width,initial-scale=1'>
    <style>body{margin:0}#bar{position:fixed;top:0;left:0;right:0;height:110px;background:#dde}
    #bar button{position:absolute;left:0;top:60px;width:100%;height:40px}
    #rows a,canvas{display:block;width:100%;height:160px}canvas{height:140px}</style>
    <script>function said(what){document.getElementById('said').textContent=what;return false}</script></head>
    <body>
    <header id='bar'><button onclick="said('Filter set')">Fast delivery</button></header><div id='rows'>
    <a href='#' onclick="return said('Headphones opened')"><canvas></canvas>Headphones</a>
    <a href='#' onclick="return said('Speaker opened')"><canvas></canvas>Speaker</a></div>
    <p id='said'>Nothing yet</p></body></html>
"""

/** An article longer than any screen. */
private const val LONG_PAGE = "<html><head><title>Fixture article</title><style>p{height:60px;margin:0}</style></head><body>"

class WebActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val web = WebView(this).apply {
            id = R.id.web
            settings.javaScriptEnabled = true
        }
        val key = intent?.data?.lastPathSegment
        val load = {
            web.loadDataWithBaseURL(
                null,
                when (key) {
                    "covered_web" -> BAR_PAGE
                    "web_long" -> (1..40).joinToString("", LONG_PAGE) { "<p>Paragraph $it</p>" }
                    else -> "<html><head><title>Fixture web</title></head><body><h1>Web content</h1><p>Payment page</p><button id='pay' onclick=\"document.getElementById('paid').textContent='Paid'\">Pay</button><input id='card' placeholder='Card'><p id='paid'></p><canvas id='drawn' width='10' height='10'></canvas><script>console.log('fixture web page loaded')</script></body></html>"
                },
                "text/html",
                "utf-8",
                null,
            )
        }
        // appdyno-fixture://open/web_late: the web view up, empty, and its page 2.5 s later, as an app's article loads; web_long so too
        if (key == "web_late" || key == "web_long") web.postDelayed({ load() }, LATE_PAGE_MS) else load()
        // Android 15 draws an app of target 35 and up under the system bars: the page's heading sat under the status bar
        val page = FrameLayout(this).apply {
            addView(web)
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                    view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                }
                insets
            }
        }
        setContentView(page)
    }
}
