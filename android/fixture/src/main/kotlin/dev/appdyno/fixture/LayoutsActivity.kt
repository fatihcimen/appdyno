package dev.appdyno.fixture

import android.app.Activity
import android.os.Bundle

/** A screen inflated from layout XML, as most apps' screens are: the values a read of layout parameters gives back. */
class LayoutsActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.layouts)
    }
}
