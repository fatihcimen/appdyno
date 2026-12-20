package dev.appdyno.fixture

import android.app.Activity
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.TextView
import okhttp3.CertificatePinner
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import java.net.URL
import java.util.concurrent.TimeUnit

/** What stands before a gRPC message: whether it is compressed, in a byte, and its length, in four. */
private const val GRPC_HEAD = 5

/**
 * Requests as apps make them, each taking the system proxy: Fetch through the platform's own client, at once for the
 * link's `url`, else what is typed; OkHttp through OkHttp; Pin by OkHttp with the host pinned to a key no server has, as
 * an app that pins refuses all but its own; Socket opens a WebSocket there, sends a text and three bytes, and counts what
 * comes back; Events reads a stream of server-sent events as they come; Burst makes two requests on one tap, one of them
 * twice, as a screen that fetches the same thing again does, and logs a line as it sends each; gRPC calls the method at
 * the address by OkHttp, and says the status of its trailers and how many bytes the answer's message has. A failure names
 * its exception's class, which tells one kind from another.
 */
class NetworkActivity : Activity() {
    private val client by lazy { OkHttpClient() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        column(scroll = true) {
            val url = EditText(context).apply {
                id = R.id.url_input
                hint = "URL"
                inputType = InputType.TYPE_TEXT_VARIATION_URI
                addView(this)
            }
            val result = TextView(context)
            fun say(text: String) = runOnUiThread { result.text = text }
            fun failed(e: Exception) = "failed: ${e.javaClass.simpleName}: ${e.message}"
            fun fetch(address: String) = Thread {
                say(
                    try {
                        val c = URL(address).openConnection() as java.net.HttpURLConnection
                        val body = c.inputStream.use { it.readBytes() }
                        "fetched ${c.responseCode} ${body.size}"
                    } catch (e: Exception) {
                        failed(e)
                    },
                )
            }.start()
            fun okhttp(address: String, pinned: Boolean) = Thread {
                say(
                    try {
                        val pins = CertificatePinner.Builder().add(URL(address).host, "sha256/${"A".repeat(43)}=").build()
                        val c = if (pinned) client.newBuilder().certificatePinner(pins).build() else client
                        c.newCall(Request.Builder().url(address).build()).execute().use { "fetched ${it.code} ${it.body?.bytes()?.size ?: 0}" }
                    } catch (e: Exception) {
                        failed(e)
                    },
                )
            }.start()
            button("Fetch", R.id.fetch) { fetch(url.text.toString()) }
            button("OkHttp", R.id.okhttp) { okhttp(url.text.toString(), false) }
            button("Pin", R.id.pin) { okhttp(url.text.toString(), true) }
            button("Socket", R.id.socket) { socket(url.text.toString(), ::say) }
            button("Events", R.id.events) { events(url.text.toString(), ::say, ::failed) }
            button("Burst", R.id.burst) { burst(url.text.toString(), ::say, ::failed) }
            // read as its name is written, which a button's capitals would change
            button("gRPC", R.id.grpc) { grpc(url.text.toString(), ::say, ::failed) }.isAllCaps = false
            result.id = R.id.fetch_result
            addView(result)
            intent.data?.getQueryParameter("url")?.let(::fetch)
        }
    }

    /** A WebSocket to the address typed, as ws or wss: a text and three bytes sent, and what comes back counted. */
    private fun socket(address: String, say: (String) -> Unit) {
        var got = 0
        val listener = object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) = say("socket open")
            override fun onMessage(webSocket: WebSocket, text: String) = say("socket got ${++got}: $text")
            override fun onMessage(webSocket: WebSocket, bytes: ByteString) = say("socket got ${++got}: bytes")
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(code, null)
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = say("socket ended after $got: $code")
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = say("socket ended after $got: failed: ${t.javaClass.simpleName}")
        }
        try {
            client.newWebSocket(Request.Builder().url(address).build(), listener).apply {
                send("hello")
                send(byteArrayOf(1, 2, 3).toByteString())
            }
        } catch (e: IllegalArgumentException) {
            say("failed: ${e.message}")
        }
    }

    /** A GET of the address twice and a POST of it once, at once by OkHttp, each logged as it goes. */
    private fun burst(address: String, say: (String) -> Unit, failed: (Exception) -> String) {
        listOf("GET", "GET", "POST").forEach { method ->
            android.util.Log.i("appdyno-fixture", "burst: sending $method $address")
            Thread {
                try {
                    val body = if (method == "POST") "{}".toRequestBody("application/json".toMediaType()) else null
                    client.newCall(Request.Builder().url(address).method(method, body).build()).execute().close()
                } catch (e: Exception) {
                    say(failed(e))
                }
            }.start()
        }
        say("burst sent 3")
    }

    /** One gRPC call with a message of two bytes, framed as gRPC does: not compressed, its length in four bytes, itself. */
    private fun grpc(address: String, say: (String) -> Unit, failed: (Exception) -> String) = Thread {
        try {
            val message = byteArrayOf(0, 0, 0, 0, 2, 8, 1).toRequestBody("application/grpc".toMediaType())
            val request = Request.Builder().url(address).header("TE", "trailers").post(message).build()
            client.newCall(request).execute().use { r ->
                val frame = r.body?.bytes() ?: byteArrayOf()
                // the trailers stand once the body is read to its end
                say("grpc ${r.trailers()["grpc-status"] ?: "-1"} ${maxOf(frame.size - GRPC_HEAD, 0)}")
            }
        } catch (e: Exception) {
            say(failed(e))
        }
    }.start()

    /** A stream of server-sent events, each `data:` line counted as it comes, until the server ends it. */
    private fun events(address: String, say: (String) -> Unit, failed: (Exception) -> String) = Thread {
        var count = 0
        try {
            val endless = client.newBuilder().readTimeout(0, TimeUnit.MILLISECONDS).build()
            val request = Request.Builder().url(address).header("Accept", "text/event-stream").build()
            endless.newCall(request).execute().use { r ->
                say("events open")
                val source = r.body?.source()
                while (source != null) {
                    val line = source.readUtf8Line() ?: break
                    if (line.startsWith("data:")) say("events ${++count}: ${line.removePrefix("data:").trim()}")
                }
            }
            say("events ended after $count")
        } catch (e: Exception) {
            say("events failed after $count: ${failed(e)}")
        }
    }.start()
}
