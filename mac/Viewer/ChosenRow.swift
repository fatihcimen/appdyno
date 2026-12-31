// The row chosen, alike in every list of the app: a neutral ground, and the app's own accent with white words on it
// while the keyboard is in the list. AppKit's own is the Mac's accent, which had a list blue beside one indigo, and an
// app's id on it all but unread.
import AppKit

/// How round the ground of a row chosen is.
private let round = 6.0

extension NSTableRowView {
  /// The ground of a row chosen: a pill `inset` from the row's sides, or with none the whole row, as a table's is.
  func drawChosen(inset: CGFloat? = nil) {
    let shape =
      inset.map { NSBezierPath(roundedRect: bounds.insetBy(dx: $0, dy: 0), xRadius: round, yRadius: round) }
      ?? NSBezierPath(rect: bounds)
    (isEmphasized ? MVFill() : MVChosenGround()).setFill()
    shape.fill()
    if !MVWithoutColor(), !MVStrongContrast() { return }
    // told by its edge too, for a person who asked for more than a colour or for more contrast: inside the row, as the
    // next would cover it
    let edge =
      inset.map { NSBezierPath(roundedRect: bounds.insetBy(dx: $0 + 0.5, dy: 0.5), xRadius: round, yRadius: round) }
      ?? NSBezierPath(rect: bounds.insetBy(dx: 0.5, dy: 0.5))
    MVInkColor().setStroke()
    edge.stroke()
  }
}

/// The same, for a list written in Objective-C.
@_cdecl("MVDrawChosen")
@MainActor public func drawChosenRow(_ row: NSTableRowView, _ inset: CGFloat) { row.drawChosen(inset: inset) }

extension NSTableView {
  /// A row of a table with columns, which wears the one look where it is chosen, used again as the rows scroll.
  func chosenRow() -> NSTableRowView {
    let name = NSUserInterfaceItemIdentifier("tableRow")
    if let row = makeView(withIdentifier: name, owner: nil) as? MVNetworkRowView { return row }
    let row = MVNetworkRowView()
    row.identifier = name
    return row
  }
}

/// The sidebar's.
final class SourceRowView: MVNetworkRowView {
  override func drawSelection(in _: NSRect) { drawChosen(inset: MVRowInset) }
}

/// The rules', as wide as the card they stand in leaves them: its words are fields, which hear from their row that it
/// is chosen.
final class RuleRowView: MVNetworkRowView {
  override func drawSelection(in _: NSRect) { drawChosen(inset: 0) }
  override var isSelected: Bool { didSet { weigh() } }
  override var isEmphasized: Bool { didSet { weigh() } }

  override func didAddSubview(_ view: NSView) {
    super.didAddSubview(view)
    weigh()
  }

  private func weigh() {
    for case let cell as RuleRowCell in subviews {
      cell.weigh(isChosen: isSelected, isKeyed: isSelected && isEmphasized)
    }
  }
}
