// What else can be done with a row, under ⋯ at its end: the one thing a person came for has a button of its own, and
// four buttons a row told none of them from the rest.
import AppKit

private let side = 24.0, markSize = 13.0, round = 6.0

/// An act under ⋯: what it says, the name a control of it would have, and whether it can be done now.
struct RowAct {
  let title: String
  let name: String
  var isOn = true
}

final class RowMenu: NSPopUpButton {
  private lazy var pointer = PointerOver(self)

  /// `row` is what the row is of, for a screen reader: each row's ⋯ is alike.
  init(_ name: String, row: String, _ acts: [RowAct], _ target: AnyObject, _ action: Selector) {
    super.init(frame: .zero, pullsDown: true)
    identifier = .init(name)
    isBordered = false
    autoenablesItems = false
    let menu = NSMenu()
    // a menu that pulls down keeps its first item for its own title
    menu.addItem(withTitle: "", action: nil, keyEquivalent: "")
    for act in acts {
      let item = menu.addItem(withTitle: MVWord(act.title), action: action, keyEquivalent: "")
      item.identifier = .init(act.name)
      item.target = target
      item.isEnabled = act.isOn
    }
    self.menu = menu
    toolTip = MVWord("More")
    setAccessibilityLabel("\(MVWord("More")), \(row)")
    setContentHuggingPriority(.required, for: .horizontal)
    _ = pointer
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override var wantsUpdateLayer: Bool { false }
  override var intrinsicContentSize: NSSize { NSSize(width: side, height: side) }
  /// AppKit's own frame of a pop-up, which this one does not draw, stands past its words.
  override var alignmentRectInsets: NSEdgeInsets { NSEdgeInsets() }

  /// Drawn here: AppKit fades a button's mark in a window behind others, which this one usually is.
  override func draw(_: NSRect) {
    let plate = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: round, yRadius: round)
    if isHighlighted || pointer.isOver {
      MVRule(isHighlighted ? 0.18 : 0.12).setFill()
      plate.fill()
    }
    if MVStrongContrast() {
      MVRule(0.6).setStroke()
      plate.stroke()
    }
    guard let mark = MVSymbol("ellipsis", MVInkColor(), markSize, .medium) else { return }
    let at = NSPoint(x: bounds.midX - mark.size.width / 2, y: bounds.midY - mark.size.height / 2)
    mark.draw(
      in: NSRect(origin: at, size: mark.size), from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true,
      hints: nil)
  }

  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: round, yRadius: round).fill() }
  override var focusRingMaskBounds: NSRect { bounds }
}
