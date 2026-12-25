// A cell of a table in the Network window's card that draws its words itself: a body of thousands of values then opens
// and is stepped through with no field for each. Its words are given to a screen reader, and to the check of words cut.
import AppKit

extension NSTableView {
  /// Set out as a plain list of drawn cells in one column as wide as it is, on the ground of what holds it.
  func listsDrawnCells(named name: String, label: String) {
    addTableColumn(NSTableColumn(identifier: NSUserInterfaceItemIdentifier("drawn")))
    identifier = NSUserInterfaceItemIdentifier(name)
    setAccessibilityLabel(MVWord(label))
    headerView = nil
    style = .plain
    intercellSpacing = .zero
    backgroundColor = .clear
    columnAutoresizingStyle = .uniformColumnAutoresizingStyle
    allowsMultipleSelection = true
    target = self
  }
}

class DrawnCell: NSTableCellView, MVShowsWords {
  init(named name: NSUserInterfaceItemIdentifier) {
    super.init(frame: NSRect(x: 0, y: 0, width: 100, height: 18))
    identifier = name
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// What it says, as a person reads it.
  var shownWords: String { "" }

  override final var isFlipped: Bool { true }
  override final var backgroundStyle: NSView.BackgroundStyle {
    didSet { needsDisplay = true }
  }

  override final func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  /// The one ink of a row chosen: the selection's own in a window in front, the main ink on the grey of one behind.
  final var over: NSColor? {
    if backgroundStyle == .emphasized { return .alternateSelectedControlTextColor }
    return (superview as? NSTableRowView)?.isSelected == true ? MVInkColor() : nil
  }

  override final func isAccessibilityElement() -> Bool { true }
  override final func accessibilityRole() -> NSAccessibility.Role? { .staticText }
  override final func accessibilityValue() -> Any? { shownWords }
}
