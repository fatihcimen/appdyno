package dev.appdyno.fixture

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.text.InputType
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

class FormActivity : Activity() {
    // a device's password manager would offer to save the form over the next screens, importance flags or not
    override fun onPause() {
        getSystemService(android.view.autofill.AutofillManager::class.java)?.cancel()
        super.onPause()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // a phone in landscape has its Send button past the window's edge
        column(scroll = true) {
            label("Enter your details")
            val name = EditText(context).apply {
                id = R.id.name_input
                hint = "Your name"
                addView(this)
            }
            EditText(context).apply {
                id = R.id.phone_input
                hint = "Phone"
                inputType = InputType.TYPE_CLASS_PHONE
                addView(this)
            }
            // a text-input layout as Material draws one: a label above the field and helper text below,
            // so the layout's middle is not on its field (a tap there focuses nothing)
            LinearLayout(context).apply {
                id = R.id.gsm_layout
                orientation = LinearLayout.VERTICAL
                TextView(context).apply {
                    text = "Mobile phone"
                    addView(this)
                }
                EditText(context).apply {
                    id = R.id.gsm_input
                    inputType = InputType.TYPE_CLASS_PHONE
                    addView(this)
                }
                TextView(context).apply {
                    text = "We will reach you at this number"
                    minHeight = 240
                    addView(this)
                }
                this@column.addView(this)
            }
            EditText(context).apply {
                id = R.id.password_input
                hint = "Password"
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                addView(this)
            }
            val result = TextView(context)
            button("Send", R.id.submit) { result.text = "Sent: ${name.text}" }
            result.id = R.id.result
            addView(result)
            NoSetText(context).apply {
                id = R.id.coupon_input
                hint = "Coupon"
                addView(this)
            }
        }
    }
}

/** A field that takes no text set from outside, as some apps' own fields: what is typed goes by a paste, or by keys. */
@SuppressLint("AppCompatCustomView") // the fixture draws the platform's own views, and has no AppCompat
private class NoSetText(context: Context) : EditText(context) {
    override fun performAccessibilityAction(action: Int, arguments: Bundle?) = action != AccessibilityNodeInfo.ACTION_SET_TEXT && super.performAccessibilityAction(action, arguments)
}
