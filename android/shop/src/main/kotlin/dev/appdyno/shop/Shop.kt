package dev.appdyno.shop

import java.text.NumberFormat
import java.util.Locale

/** What the shop sells, by its name's string and its price in cents. */
class Product(
    val name: Int,
    val cents: Int,
)

val catalog =
    listOf(
        Product(R.string.coffee_beans, 1_450),
        Product(R.string.kettle, 4_900),
        Product(R.string.dripper, 2_200),
        Product(R.string.filters, 600),
        Product(R.string.grinder, 12_900),
        Product(R.string.scale, 3_400),
        Product(R.string.mug, 2_800),
        Product(R.string.frother, 3_900),
    )

class Line(
    val product: Product,
    val quantity: Int,
)

/** In memory alone, as long as the app runs: a new start is an empty cart. */
object Cart {
    private val quantities = mutableMapOf<Product, Int>()

    val count get() = quantities.values.sum()

    /** In the catalog's order. */
    val lines get() = catalog.filter { it in quantities }.map { Line(it, quantityOf(it)) }

    fun quantityOf(product: Product) = quantities[product] ?: 0

    fun add(product: Product) {
        quantities[product] = quantityOf(product) + 1
    }

    fun empty() = quantities.clear()
}

/** The percent taken off a line by its quantity: none for one, 5 for two. */
val discounts = intArrayOf(0, 0, 5)

/** The bug: a line of three or more reads past the end of `discounts`, and the app stops at "Place order". */
fun discount(quantity: Int) = discounts[quantity]

fun total(lines: List<Line>) = lines.sumOf { line ->
    val cents = line.product.cents * line.quantity
    cents - cents * discount(line.quantity) / 100
}

/** In dollars as the US writes them, whatever the device's language: a flow checks the total by its text. */
fun price(cents: Int): String = NumberFormat.getCurrencyInstance(Locale.US).format(cents / 100.0)
