// The tabs of a request's card in the Network window, in one row on the line its page begins at: each its words, with
// how many of what it holds where that says something, and a line under the one shown. Where the row has too little
// room the counts go first, and then the last tabs, into a menu at its end.
import AppKit

private let between = 18.0, wordsHigh = 12.0, countAfter = 5.0

/// The tabs there are, by name; the names are what a page goes by, too.
private let titles = [
  "networkMessages": "Messages", "networkResponse": "Response", "networkRequest": "Request",
  "networkHeaders": "Headers", "networkTiming": "Timing", "networkChanges": "Changes",
  "networkFormQuery": "Query", "networkFormHeaders": "Headers"
]

/// A tab's words; one with none of its own is a request's body, in the editor of one.
@MainActor private func title(of name: String) -> String {
  titles[name].map { MVWord($0) } ?? MVWordFor("Body", "request")
}

@_cdecl("MVNetworkTabItems") @MainActor func networkTabItems(_ target: AnyObject) -> [NSMenuItem] {
  [("Show Next Tab", "]", 1), ("Show Previous Tab", "[", -1)].map { title, key, places in
    let item = NSMenuItem(title: MVWord(title), action: Selector(("tabStepped:")), keyEquivalent: key)
    item.keyEquivalentModifierMask = [.command, .shift]
    item.identifier = NSUserInterfaceItemIdentifier("networkTab")
    item.tag = places
    item.target = target
    return item
  }
}

private final class CardTab: MVBarButton, MVShowsWords {
  var words = ""
  var count: String?
  /// Whether its count has room.
  var counts = true
  /// The one that shows has its line, and the others a plate as the pointer comes.
  var isShown = false { didSet { answersPointer = !isShown } }
  override var pointerPlate: NSRect { bounds.insetBy(dx: -6, dy: 1) }

  var said: String { [words, count].compactMap { $0 }.joined(separator: " ") }
  var shownWords: String { counts ? said : words }
  override var wantsUpdateLayer: Bool { false }

  private func set(_ text: String, _ font: NSFont) -> NSAttributedString {
    let ink = isShown && text == words ? MVInkColor() : MVQuietColor()
    return NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: ink])
  }

  private var parts: [NSAttributedString] {
    let count = counts ? count : nil
    return [set(words, MVPaneFont(wordsHigh, .medium))]
      + [count.map { set($0, MVPaneDigits(wordsHigh, .regular)) }].compactMap { $0 }
  }

  override var intrinsicContentSize: NSSize {
    let parts = parts
    let wide = parts.reduce(0) { $0 + ceil($1.size().width) } + (parts.count > 1 ? countAfter : 0)
    return NSSize(width: wide, height: ceil(24 * MVPaneTextScale()))
  }

  override func draw(_: NSRect) {
    var left = 0.0
    for part in parts {
      let size = part.size()
      part.draw(at: NSPoint(x: left, y: floor((bounds.height - size.height) / 2)))
      left += ceil(size.width) + countAfter
    }
    guard isShown else { return }
    MVAccent().setFill()
    NSRect(x: 0, y: isFlipped ? bounds.height - 2 : 0, width: bounds.width, height: 2).fill()
  }

  override func drawFocusRingMask() { NSBezierPath(roundedRect: focusRingMaskBounds, xRadius: 4, yRadius: 4).fill() }
  override var focusRingMaskBounds: NSRect { bounds.insetBy(dx: -4, dy: 2) }

  override func accessibilitySubrole() -> NSAccessibility.Subrole? { .tabButtonSubrole }
  override func accessibilityValue() -> Any? { isShown }
}

@objc @implementation extension MVCardTabs {
  var onChoose: ((String) -> Void)?
  var chosen = "" {
    didSet { if chosen != oldValue { needsLayout = true } }
  }

  private final var tabs: [CardTab] = []
  private lazy final var more = MVSymbolButton(
    named: "networkMoreTabs", symbol: "chevron.right.2", size: 11, label: "More Tabs", target: self,
    action: #selector(openMore))

  override init(frame: NSRect) {
    super.init(frame: frame)
    setAccessibilityElement(true)
    setAccessibilityRole(.tabGroup)
    setAccessibilityLabel(MVWord("The parts of the request"))
    more.isHidden = true
    addSubview(more)
    setContentHuggingPriority(.required, for: .vertical)
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  @objc(takeTextSize) func take() {
    invalidateIntrinsicContentSize()
    needsLayout = true
  }

  override open var isFlipped: Bool { true }
  override open var intrinsicContentSize: NSSize {
    NSSize(width: NSView.noIntrinsicMetric, height: ceil(24 * MVPaneTextScale()))
  }

  func offer(_ names: [String]) {
    guard names != offered else { return }
    let had = tabs
    tabs = names.map { name in
      if let tab = had.first(where: { $0.identifier?.rawValue == name }) { return tab }
      let tab = MVMadeButton(CardTab.self, "", self, #selector(tabChosen)) as? CardTab ?? CardTab()
      tab.identifier = NSUserInterfaceItemIdentifier(name)
      tab.isShown = false
      tab.words = title(of: name)
      tab.isBordered = false
      tab.setAccessibilityRole(.radioButton)
      tab.setAccessibilityLabel(tab.words)
      return tab
    }
    for tab in had where !tabs.contains(tab) { tab.removeFromSuperview() }
    for tab in tabs where tab.superview == nil { addSubview(tab, positioned: .below, relativeTo: more) }
    needsLayout = true
  }

  func setCount(_ count: String?, of name: String) {
    guard let tab = tabs.first(where: { $0.identifier?.rawValue == name }), tab.count != count else { return }
    tab.count = count
    tab.setAccessibilityLabel([tab.words, count].compactMap { $0 }.joined(separator: ", "))
    needsLayout = true
  }

  func step(_ places: Int) {
    let names = offered
    guard let at = names.firstIndex(of: chosen), names.count > 1 else { return }
    choose(names[(at + places + names.count) % names.count])
  }

  var offered: [String] { tabs.compactMap { $0.identifier?.rawValue } }

  /// How wide it is with every tab whole.
  @nonobjc final var whole: CGFloat { tabs.reduce(0) { $0 + $1.intrinsicContentSize.width + between } - between }

  override open func layout() {
    super.layout()
    let open = tabs.first { $0.identifier?.rawValue == self.chosen }
    var shown = tabs
    let takes = { shown.reduce(0) { $0 + $1.intrinsicContentSize.width + between } - between }
    for tab in tabs { tab.counts = true }
    if takes() > bounds.width { for tab in tabs { tab.counts = false } }
    let marks = more.intrinsicContentSize
    if takes() > bounds.width {
      while takes() + between + marks.width > bounds.width, let last = shown.last(where: { $0 !== open }) {
        shown.removeAll { $0 === last }
      }
    }
    var left = 0.0
    for tab in tabs {
      tab.isHidden = !shown.contains(tab)
      tab.isShown = tab === open
      tab.needsDisplay = true
      if tab.isHidden { continue }
      let size = tab.intrinsicContentSize
      tab.frame = NSRect(x: left, y: 0, width: min(size.width, bounds.width), height: bounds.height)
      left += size.width + between
    }
    more.isHidden = shown.count == tabs.count
    if !more.isHidden { more.stand(at: min(left - between / 2, bounds.width - marks.width), inRowOf: bounds.height) }
  }

  private final func choose(_ name: String) {
    chosen = name
    onChoose?(name)
  }

  private func tabChosen(_ tab: NSButton) { tab.identifier.map { choose($0.rawValue) } }
  private func moreChosen(_ item: NSMenuItem) { item.identifier.map { choose($0.rawValue) } }

  /// The tabs that have no room in the row.
  private func openMore() {
    let menu = NSMenu()
    for tab in tabs where tab.isHidden {
      let item = menu.addItem(withTitle: tab.said, action: #selector(moreChosen), keyEquivalent: "")
      item.target = self
      item.identifier = tab.identifier
    }
    if !MVPlaceIsBehind() { menu.popUp(positioning: nil, at: NSPoint(x: 0, y: more.frame.maxY + 4), in: self) }
  }
}
