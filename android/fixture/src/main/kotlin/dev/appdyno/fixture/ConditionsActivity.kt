package dev.appdyno.fixture

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.telephony.TelephonyManager
import android.widget.TextView
import java.net.URL

private const val CHANNEL = "fixture_orders"
private const val NOTIFICATION = 1

/** Sensors the screen shows, by the name the emulator's console gives each. */
private val SENSORS = mapOf(
    Sensor.TYPE_LIGHT to "light",
    Sensor.TYPE_PROXIMITY to "proximity",
    Sensor.TYPE_PRESSURE to "pressure",
    Sensor.TYPE_RELATIVE_HUMIDITY to "humidity",
    Sensor.TYPE_AMBIENT_TEMPERATURE to "temperature",
    Sensor.TYPE_MAGNETIC_FIELD to "magnetic-field",
)

/**
 * A device's conditions as the app itself reads them: its battery by the system's broadcast, its sensors, its network
 * (the transport in use, metered or not, roaming, the cellular signal); Download times a fetch of the link's `url`;
 * Notify posts the app's own notification, `title=` and `text=` of the link, and Dismiss takes it back.
 */
class ConditionsActivity :
    Activity(),
    SensorEventListener {
    private lateinit var battery: TextView
    private lateinit var sensors: TextView
    private val read = sortedMapOf<String, String>()
    private val power = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
            battery.text = "Battery: ${intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)}%, " +
                "${if (plugged == 0) "unplugged" else "plugged"}, status ${intent.getIntExtra(BatteryManager.EXTRA_STATUS, 0)}, " +
                "health ${intent.getIntExtra(BatteryManager.EXTRA_HEALTH, 0)}, " +
                "${if (intent.getBooleanExtra(BatteryManager.EXTRA_PRESENT, true)) "present" else "absent"}"
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val notifications = getSystemService(NotificationManager::class.java)
        notifications.createNotificationChannel(NotificationChannel(CHANNEL, "Orders", NotificationManager.IMPORTANCE_DEFAULT))
        column(scroll = true) {
            battery = label("Battery: ?", R.id.cond_battery)
            sensors = label("Sensors: ?", R.id.cond_sensors)
            val network = label(network(), R.id.cond_network)
            val fetched = label("Download: none", R.id.cond_download)
            button("Network", R.id.cond_network_read) { network.text = network() }
            button("Download", R.id.cond_download_start) {
                val address = intent.data?.getQueryParameter("url").orEmpty()
                fetched.text = "Download: running"
                Thread {
                    val start = SystemClock.elapsedRealtime()
                    val said = try {
                        val bytes = URL(address).openStream().use { it.readBytes().size }
                        "Download: $bytes bytes in ${SystemClock.elapsedRealtime() - start} ms"
                    } catch (e: Exception) {
                        "Download: failed: ${e.javaClass.simpleName} after ${SystemClock.elapsedRealtime() - start} ms"
                    }
                    runOnUiThread { fetched.text = said }
                }.start()
            }
            button("Notify", R.id.cond_notify) {
                val q = intent.data
                notifications.notify(
                    NOTIFICATION,
                    Notification.Builder(this@ConditionsActivity, CHANNEL)
                        .setSmallIcon(R.drawable.ic_launcher)
                        .setContentTitle(q?.getQueryParameter("title") ?: "Order shipped")
                        .setContentText(q?.getQueryParameter("text") ?: "It arrives tomorrow")
                        .build(),
                )
            }
            button("Dismiss", R.id.cond_dismiss) { notifications.cancel(NOTIFICATION) }
        }
    }

    override fun onResume() {
        super.onResume()
        registerReceiver(power, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val manager = getSystemService(SensorManager::class.java)
        for (type in SENSORS.keys) manager.getDefaultSensor(type)?.let { manager.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }
    }

    override fun onPause() {
        super.onPause()
        unregisterReceiver(power)
        getSystemService(SensorManager::class.java).unregisterListener(this)
    }

    override fun onSensorChanged(event: SensorEvent) {
        val name = SENSORS[event.sensor.type] ?: return
        read[name] = event.values.take(if (event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) 3 else 1).joinToString(":") { "%.1f".format(it) }
        sensors.text = "Sensors: " + read.entries.joinToString(", ") { "${it.key} ${it.value}" }
    }

    override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit

    /** The network apps are given now, as the app reads it. */
    private fun network(): String {
        val connectivity = getSystemService(ConnectivityManager::class.java)
        val caps = connectivity.getNetworkCapabilities(connectivity.activeNetwork) ?: return "Network: none"
        val transport = when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
            else -> "other"
        }
        val phone = getSystemService(TelephonyManager::class.java)
        val signal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) phone.signalStrength?.level ?: -1 else -1
        return "Network: $transport, ${if (connectivity.isActiveNetworkMetered) "metered" else "unmetered"}, " +
            "${if (phone.isNetworkRoaming) "roaming" else "home"}, signal $signal"
    }
}
