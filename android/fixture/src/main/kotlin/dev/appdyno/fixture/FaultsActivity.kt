package dev.appdyno.fixture

import android.app.Activity
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.TextView
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * A screen seeded for a fault sweep, opened by its link alone (appdyno-fixture://open/faults) and by no other screen, as
 * a crash here must stay off every other flow's way. Load asks the server typed for its list, then its promo, each
 * giving up after five seconds. The list is checked, its status and its JSON, and a failure of it says so on the
 * screen; the promo is not, and any failure of it ends the app, as one that trusts its server does.
 */
class FaultsActivity : Activity() {
    private val client by lazy { OkHttpClient.Builder().callTimeout(5, TimeUnit.SECONDS).build() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        column {
            val base = EditText(context).apply {
                id = R.id.faults_base
                hint = "Server"
                inputType = InputType.TYPE_TEXT_VARIATION_URI
                addView(this)
            }
            button("Load", R.id.faults_load) { load(base.text.toString().trimEnd('/')) }
            label("", R.id.faults_list)
            label("", R.id.faults_promo)
        }
    }

    private fun load(at: String) {
        val list = findViewById<TextView>(R.id.faults_list)
        val promo = findViewById<TextView>(R.id.faults_promo)
        list.text = "Loading"
        Thread {
            val items = runCatching {
                client.newCall(Request.Builder().url("$at/list").build()).execute().use { r ->
                    check(r.isSuccessful) { "answered ${r.code}" }
                    val all = JSONObject(r.body?.string().orEmpty()).getJSONArray("items")
                    (0 until all.length()).joinToString(", ") { all.getString(it) }
                }
            }.getOrNull()
            runOnUiThread { list.text = items?.let { "Items: $it" } ?: "Couldn't load the list. Try again" }
            val got = runCatching {
                client.newCall(Request.Builder().url("$at/promo").build()).execute().use { it.body?.string().orEmpty() }
            }
            // unchecked, on the main thread: no network, an error's status or a body cut short ends the app here
            runOnUiThread { promo.text = "Promo: ${JSONObject(got.getOrThrow()).getString("promo")}" }
        }.start()
    }
}
