// A pane's "…": what is done now and then, in a pull-down whose face is a mark alone, as tall as the buttons beside it.
import AppKit

/// `more` dressed so, its menu empty: what enables an item is the pane's to say.
@MainActor func paneMore(_ more: NSPopUpButton, _ name: String) {
  more.menu?.autoenablesItems = false
  // a pull-down's first item is its face
  more.menu?.addItem(withTitle: "", action: nil, keyEquivalent: "")
  paneMoreFace(more, "ellipsis.circle", nil)
  (more.cell as? NSPopUpButtonCell)?.arrowPosition = .noArrow
  // with no arrow it is as tall as its mark alone, and as wide as if it had one
  more.heightAnchor.constraint(equalToConstant: 24).isActive = true
  more.widthAnchor.constraint(equalToConstant: 28).isActive = true
  more.identifier = .init(name)
  more.setAccessibilityLabel(MVWord("More"))
}

/// The mark it wears, in a colour where it says how something stands.
@MainActor func paneMoreFace(_ more: NSPopUpButton, _ symbol: String, _ color: NSColor?) {
  let mark = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
  more.menu?.items.first?.image = color.flatMap { mark?.withSymbolConfiguration(.init(paletteColors: [$0])) } ?? mark
}
