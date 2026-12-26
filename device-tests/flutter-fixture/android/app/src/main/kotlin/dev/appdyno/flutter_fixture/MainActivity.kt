package dev.appdyno.flutter_fixture

import android.content.Context
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.StandardMessageCodec
import io.flutter.plugin.platform.PlatformView
import io.flutter.plugin.platform.PlatformViewFactory

/** A native field and button the Flutter page shows beside its own. */
class NativePanel(context: Context) : PlatformView {
    private var taps = 0
    private val field = EditText(context).apply {
        hint = "Native field"
    }
    private val button = Button(context).apply {
        text = "Native button"
        setOnClickListener {
            taps++
            text = "Native tapped $taps"
        }
    }
    private val root = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        addView(field)
        addView(button)
    }

    override fun getView(): View = root

    override fun dispose() {}
}

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        flutterEngine.platformViewsController.registry.registerViewFactory(
            "native-panel",
            object : PlatformViewFactory(StandardMessageCodec.INSTANCE) {
                override fun create(context: Context, viewId: Int, args: Any?): PlatformView = NativePanel(context)
            },
        )
    }
}
