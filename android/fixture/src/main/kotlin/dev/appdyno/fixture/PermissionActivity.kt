package dev.appdyno.fixture

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.widget.TextView
import java.util.Locale

/** Asks for the location, and once it is allowed shows where the device says it is, as each fix comes. */
class PermissionActivity : Activity() {
    private lateinit var place: TextView
    private val listener = LocationListener { at: Location -> place.text = String.format(Locale.US, "%.4f, %.4f", at.latitude, at.longitude) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        column {
            button("Request location", R.id.ask_permission) {
                requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), 1)
            }
            place = label("no location", R.id.location_now)
        }
    }

    override fun onResume() {
        super.onResume()
        follow()
    }

    override fun onPause() {
        super.onPause()
        getSystemService(LocationManager::class.java).removeUpdates(listener)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        follow()
    }

    private fun follow() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return
        getSystemService(LocationManager::class.java).requestLocationUpdates(LocationManager.GPS_PROVIDER, 0L, 0f, listener)
    }
}
