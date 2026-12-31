// The name of the Inspector's tab chosen as a button: its words, a small chevron that says it opens a menu, and that
// menu, the one View › Inspector has, with its keys.
import AppKit

private let chevronSize = 9.0, beforeChevron = 5.0, afterChevron = 6.0, underName = 4.0

@objc @implementation extension MVPaneName {
  let words = MVText("", .strong)
  @objc(_chevron) private final let chevron = MVInk(symbol: "chevron.down", color: MVQuietColor(), size: chevronSize)
  private final weak var chooses: AnyObject?

  init(target: Any) {
    chooses = target as AnyObject
    super.init(frame: .zero)
    title = ""
    isBordered = false
    answersPointer = true
    identifier = .init("inspectorName")
    toolTip = MVWord("Shows another part of the Inspector")
    setAccessibilityRole(.menuButton)
    self.target = self
    action = #selector(open)
    words.lineBreakMode = .byTruncatingTail
    addSubview(words)
    addSubview(chevron)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func say(_ name: String) {
    words.stringValue = name
    setAccessibilityLabel(name)
    needsLayout = true
  }

  var needs: Double {
    MVPaneNameIn + words.intrinsicContentSize.width + beforeChevron + chevron.intrinsicContentSize.width + afterChevron
  }

  override open func layout() {
    super.layout()
    let mark = chevron.intrinsicContentSize, size = words.intrinsicContentSize
    let wide = min(size.width, bounds.width - (needs - size.width))
    let at = NSRect(x: MVPaneNameIn, y: ((bounds.height - size.height) / 2).rounded(), width: wide, height: size.height)
    // a label's frame reaches a little past its words on each side
    words.frame = words.frame(forAlignmentRect: at)
    chevron.frame = NSRect(
      x: at.maxX + beforeChevron, y: ((bounds.height - mark.height) / 2).rounded(), width: mark.width,
      height: mark.height)
  }

  /// Open at the press, as a menu is, and not as the finger leaves it: a person holds, goes to a name and lets go.
  override open func mouseDown(with _: NSEvent) {
    guard isEnabled else { return }
    isHighlighted = true
    open(nil)
    isHighlighted = false
  }

  private func open(_: Any?) {
    let menu = MVInspectorMenu(#selector(MVWindow.control))
    for item in menu.items { item.target = chooses }
    self.menu = menu
    // a menu kept off every screen would open on a person's
    guard !MVPlaceIsBehind() else {
      MVOpenOutside("inspector menu")
      return
    }
    let under = isFlipped ? bounds.height + underName : -underName
    menu.popUp(positioning: nil, at: NSPoint(x: 0, y: under), in: self)
  }
}
