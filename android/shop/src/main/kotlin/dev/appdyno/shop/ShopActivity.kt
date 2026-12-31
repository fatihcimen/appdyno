package dev.appdyno.shop

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.ScrollView
import android.widget.TextView
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher

/** What the window shows. A product's page names it. */
private sealed interface Page {
    data object Catalog : Page

    class Item(
        val product: Product,
    ) : Page

    data object Cart : Page

    data object Checkout : Page
}

/** The way here from the catalog, which a turn of the device keeps and a new start of the app does not, as the cart. */
private val way = mutableListOf<Page>(Page.Catalog)

/**
 * The shop of docs/examples/shop for Android: a catalog, a cart and a checkout, with one bug left in on purpose
 * (`discount`). One activity shows every page, so that the app is gone when it stops: Android starts an app of several
 * again on the page before.
 */
class ShopActivity : Activity() {
    private val page by lazy { findViewById<ScrollView>(R.id.page) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.shop)
        findViewById<View>(R.id.back).setOnClickListener { back() }
        findViewById<View>(R.id.cart).setOnClickListener { open(Page.Cart) }
        show()
    }

    private fun open(next: Page) {
        way += next
        show()
    }

    private fun back() {
        way.removeAt(way.lastIndex)
        show()
    }

    private fun show() {
        page.removeAllViews()
        page.scrollTo(0, 0)
        when (val now = way.last()) {
            Page.Catalog -> showCatalog()
            is Page.Item -> showProduct(now.product)
            Page.Cart -> showCart()
            Page.Checkout -> showCheckout()
        }
        val first = way.size == 1
        findViewById<View>(R.id.back).visibility = if (first) View.GONE else View.VISIBLE
        showCount()
        takeBack(!first)
    }

    private fun showCount() {
        val shops = way.last() is Page.Catalog || way.last() is Page.Item
        val cart = findViewById<Button>(R.id.cart)
        cart.visibility = if (shops) View.VISIBLE else View.GONE
        cart.text = getString(R.string.cart_count, Cart.count)
    }

    private fun showCatalog() {
        layoutInflater.inflate(R.layout.catalog, page)
        val products = findViewById<ViewGroup>(R.id.products)
        products.clipToOutline = true
        for (product in catalog) {
            val row = row(products, product, price(product.cents))
            row.setBackgroundResource(selectable())
            row.setOnClickListener { open(Page.Item(product)) }
        }
    }

    private fun showProduct(product: Product) {
        layoutInflater.inflate(R.layout.product, page)
        findViewById<TextView>(R.id.name).setText(product.name)
        findViewById<TextView>(R.id.price).text = price(product.cents)
        val inCart = findViewById<TextView>(R.id.in_your_cart)

        fun count() {
            inCart.text = getString(R.string.in_your_cart, Cart.quantityOf(product))
            showCount()
        }
        findViewById<View>(R.id.add_to_cart).setOnClickListener {
            Cart.add(product)
            count()
        }
        count()
    }

    private fun showCart() {
        layoutInflater.inflate(R.layout.cart, page)
        val lines = findViewById<ViewGroup>(R.id.lines)
        for (line in Cart.lines) row(lines, line.product, getString(R.string.quantity, line.quantity))
        val checkout = findViewById<View>(R.id.checkout)
        checkout.isEnabled = Cart.count > 0
        checkout.setOnClickListener { open(Page.Checkout) }
    }

    private fun showCheckout() {
        layoutInflater.inflate(R.layout.checkout, page)
        findViewById<View>(R.id.place_order).setOnClickListener { place ->
            for (line in Cart.lines) Log.i("Shop", "checkout: ${getString(line.product.name)} x${line.quantity}")
            val placed = total(Cart.lines)
            Cart.empty()
            place.visibility = View.GONE
            val said = findViewById<TextView>(R.id.order_placed)
            said.visibility = View.VISIBLE
            said.text = getString(R.string.order_placed, price(placed))
        }
    }

    private fun row(
        list: ViewGroup,
        product: Product,
        value: String,
    ): View {
        val row = layoutInflater.inflate(R.layout.row, list, false)
        row.findViewById<TextView>(R.id.name).setText(product.name)
        row.findViewById<TextView>(R.id.value).text = value
        list.addView(row)
        return row
    }

    /** The platform's own touch of a row, in the theme's colours. */
    private fun selectable(): Int {
        val found = TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, found, true)
        return found.resourceId
    }

    /** From Android 13 the way back is asked for while there is one, so that the gesture shows where it leads. */
    private val goBack = if (Build.VERSION.SDK_INT >= 33) OnBackInvokedCallback { back() } else null
    private var takesBack = false

    private fun takeBack(takes: Boolean) {
        if (Build.VERSION.SDK_INT < 33 || goBack == null || takes == takesBack) return
        takesBack = takes
        if (takes) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, goBack)
        } else {
            onBackInvokedDispatcher.unregisterOnBackInvokedCallback(goBack)
        }
    }

    /** Before Android 13. */
    @Deprecated("goBack takes it from Android 13")
    @Suppress("DEPRECATION")
    @SuppressLint("GestureBackNavigation")
    override fun onBackPressed() = if (way.size > 1) back() else super.onBackPressed()
}
