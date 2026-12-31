// What is done with a request most, on its card in the Network window: a button each, made from one list, then Copy
// Request, which opens the copies there are, and More, a mark alone, which opens every deed there is. One that cannot
// work now is dim and says why under the pointer; one a file never takes is in More alone. They draw their marks and
// words themselves: AppKit fades a button's in a window behind others, which this one usually is.
import AppKit

private let high = 24.0, side = 10.0, gap = 5.0, between = 6.0

/// The buttons, first to last: each by its deed's name, with the short word it goes by here.
private let offered = [
  (name: "networkRepeat", words: "Repeat", symbol: "arrow.clockwise"),
  (name: "networkMockFrom", words: "Answer It Yourself…", symbol: "arrow.triangle.turn.up.right.diamond"),
  (name: "networkPin", words: "Pin", symbol: "pin")
]

/// How a button of the row is drawn: its mark, its words where it has room for them, and what stands at its end.
@MainActor private struct DeedLook {
  let symbol: String
  let words: String
  var tail: String?

  private func image(_ name: String, _ size: CGFloat) -> NSImage? {
    MVSymbol(name, MVInkColor(), size * MVPaneTextScale(), .medium)
  }

  private var set: NSAttributedString {
    NSAttributedString(string: words, attributes: [.font: MVPaneFont(12, .medium), .foregroundColor: MVInkColor()])
  }

  private var parts: [CGFloat] {
    [image(symbol, 11)?.size.width, words.isEmpty ? nil : set.size().width, tail.flatMap { image($0, 8) }?.size.width]
      .compactMap { $0.map { ceil($0) } }
  }

  var size: NSSize {
    let scale = MVPaneTextScale(), parts = parts
    let wide = parts.reduce(0, +) + gap * Double(parts.count - 1) + 2 * (words.isEmpty ? 7 : side)
    return NSSize(width: wide, height: ceil(high * scale))
  }

  func draw(in control: NSButton, isUnder: Bool) {
    let bounds = control.bounds, isOn = control.isEnabled
    guard let page = NSGraphicsContext.current?.cgContext else { return }
    page.saveGState()
    if !isOn {
      // as one layer: a mark drawn by itself takes no alpha of the context's
      page.setAlpha(0.45)
      page.beginTransparencyLayer(auxiliaryInfo: nil)
    }
    let box = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 6, yRadius: 6)
    MVRule(control.isHighlighted ? 0.18 : isOn && isUnder ? 0.12 : 0.07).setFill()
    box.fill()
    if MVStrongContrast() {
      MVRule(0.6).setStroke()
      box.stroke()
    }
    var left = words.isEmpty ? 7 : side
    let put = { (image: NSImage?) in
      guard let image else { return }
      let place = NSRect(origin: NSPoint(x: left, y: round(bounds.midY - image.size.height / 2)), size: image.size)
      image.draw(in: place, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
      left += ceil(image.size.width) + gap
    }
    put(image(symbol, 11))
    if !words.isEmpty {
      let size = set.size()
      set.draw(at: NSPoint(x: left, y: round(bounds.midY - size.height / 2)))
      left += ceil(size.width) + gap
    }
    put(tail.flatMap { image($0, 8) })
    if !isOn { page.endTransparencyLayer() }
    page.restoreGState()
  }
}

/// Whether the pointer is over a control, which is drawn again as it comes and goes. A button of the app's own has a
/// plate for that, which a menu has not: here the two stand side by side.
final class PointerOver: NSResponder {
  private weak var control: NSControl?
  private(set) var isOver = false { didSet { if isOver != oldValue { control?.needsDisplay = true } } }

  init(_ control: NSControl) {
    self.control = control
    super.init()
    let options: NSTrackingArea.Options = [.mouseEnteredAndExited, .activeAlways, .inVisibleRect]
    control.addTrackingArea(NSTrackingArea(rect: .zero, options: options, owner: self))
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override func mouseEntered(with _: NSEvent) { isOver = true }
  override func mouseExited(with _: NSEvent) { isOver = false }
  func leave() { isOver = false }
}

/// One of the row: its mark, with its words where there is room for them.
@MainActor private protocol DeedPart {
  var pointer: PointerOver { get }
  var isBrief: Bool { get nonmutating set }
  func wide(_ worded: Bool) -> CGFloat
}

private typealias Deed = NSButton & DeedPart

final class DeedButton: MVBarButton, MVShowsWords, DeedPart {
  fileprivate(set) lazy var pointer = PointerOver(self)
  var symbol = ""
  var isBrief = true

  private var look: DeedLook { DeedLook(symbol: symbol, words: shownWords) }
  func wide(_ worded: Bool) -> CGFloat { DeedLook(symbol: symbol, words: worded ? title : "").size.width }
  var shownWords: String { isBrief ? "" : title }
  override var wantsUpdateLayer: Bool { false }
  override var intrinsicContentSize: NSSize { look.size }
  override func draw(_: NSRect) { look.draw(in: self, isUnder: pointer.isOver) }
  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 6, yRadius: 6).fill() }
  override var focusRingMaskBounds: NSRect { bounds }
}

/// A menu of deeds, each by its name and key, under a mark and a word.
final class DeedMenu: NSPopUpButton, MVShowsWords, DeedPart {
  fileprivate(set) lazy var pointer = PointerOver(self)
  var isBrief = true
  private var symbol = "", isMark = false

  /// `isMark`: a mark whatever the room, as it is known by that, and its word is under the pointer.
  func open(_ menu: NSMenu, _ name: String, words: String, symbol: String, isMark: Bool = false) {
    self.isMark = isMark
    identifier = NSUserInterfaceItemIdentifier(name)
    self.symbol = symbol
    isBordered = false
    menu.insertItem(withTitle: words, action: nil, keyEquivalent: "", at: 0)
    self.menu = menu
    setAccessibilityLabel(words)
  }

  private var look: DeedLook { whole(shownWords) }
  private var words: String { itemArray.first?.title ?? "" }
  private func whole(_ words: String) -> DeedLook { DeedLook(symbol: symbol, words: words, tail: "chevron.down") }
  func wide(_ worded: Bool) -> CGFloat { whole(worded && !isMark ? words : "").size.width }
  var shownWords: String { isBrief || isMark ? "" : words }
  override var wantsUpdateLayer: Bool { false }
  override var intrinsicContentSize: NSSize { look.size }
  override func draw(_: NSRect) { look.draw(in: self, isUnder: pointer.isOver) }
  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 6, yRadius: 6).fill() }
  override var focusRingMaskBounds: NSRect { bounds }
}

final class DeedRow: NSView {
  let more = DeedMenu(frame: .zero, pullsDown: true)
  private let copies = DeedMenu(frame: .zero, pullsDown: true)
  private let buttons: [DeedButton]

  init(target: AnyObject, deed: Selector, chosen: Selector) {
    buttons = offered.compactMap { one in
      let button = MVMadeButton(DeedButton.self, MVWord(one.words), target, deed) as? DeedButton
      button?.identifier = NSUserInterfaceItemIdentifier(one.name)
      button?.symbol = one.symbol
      button?.isBordered = false
      return button
    }
    super.init(frame: .zero)
    let every = MVNetworkDeedsMenu("", target, chosen)
    more.open(every, "networkActions", words: MVWord("More"), symbol: "ellipsis", isMark: true)
    more.toolTip = MVWord("More")
    // the first group of the deeds is the copies
    let first = MVNetworkDeedsMenu("", target, chosen)
    let end = first.items.firstIndex(where: \.isSeparatorItem) ?? first.numberOfItems
    for item in first.items[end...] { first.removeItem(item) }
    copies.open(first, "networkCopies", words: MVWord("Copy Request"), symbol: "doc.on.doc")
    copies.toolTip = MVWord("Copy Request")
    for part in all { addSubview(part) }
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// How many show their words, from the first: the others are their marks alone.
  private func word(_ count: Int) {
    let turned = row.enumerated().filter { at, part in part.isBrief != (at >= count) }
    for (at, part) in turned { part.isBrief = at >= count }
    if !turned.isEmpty { take() }
  }

  /// The words there is room for, lost from the last deed on; or, where they would stand beside others, all or none.
  func fit(_ room: CGFloat, isWhole: Bool) {
    let sizes = row.map { ($0.wide(true), $0.wide(false)) }
    let marks = sizes.reduce(between * Double(sizes.count - 1)) { $0 + $1.1 }
    var wide = marks, count = 0
    for size in sizes {
      wide += size.0 - size.1
      if wide > room { break }
      count += 1
    }
    word(isWhole && count < sizes.count ? 0 : count)
  }

  /// The request is pinned: its button says so, and what a press does now is under the pointer.
  var isKept = false {
    didSet {
      if isKept == oldValue { return }
      for button in buttons where button.identifier?.rawValue == "networkPin" {
        button.symbol = isKept ? "pin.fill" : "pin"
        button.title = isKept ? MVWordFor("Pinned", "request") : MVWord("Pin")
      }
      take()
    }
  }

  func title(_ name: String) -> String {
    isKept && name == "networkPin" ? MVWord("Unpin") : MVNetworkDeedTitle(name, false)
  }

  func take() {
    for part in all { part.needsDisplay = true }
    needsLayout = true
  }

  /// Whether each works now, and why where it does not. What a file never takes leaves the row to what works on it.
  func say(whyOff: (String) -> String?) {
    for button in buttons {
      let name = button.identifier?.rawValue ?? "", why = whyOff(name)
      button.isEnabled = why == nil
      let isNever = why == kHarOnly || why == kHarNoRule
      if button.isHidden != isNever {
        button.isHidden = isNever
        take()
      }
      button.toolTip = why.map { MVWord($0) } ?? title(name)
      button.setAccessibilityLabel(title(name))
      button.setAccessibilityHelp(why.map { MVWord($0) })
    }
  }

  private var all: [Deed] { buttons + [copies, more] }
  private var row: [Deed] { all.filter { !$0.isHidden } }

  /// Hidden under the pointer, a button hears of no exit.
  override func viewDidHide() {
    super.viewDidHide()
    for part in all { part.pointer.leave() }
  }

  override var intrinsicContentSize: NSSize {
    let sizes = row.map(\.intrinsicContentSize)
    let wide = sizes.reduce(0) { $0 + $1.width } + between * Double(sizes.count - 1)
    return NSSize(width: wide, height: sizes.map(\.height).max() ?? 0)
  }

  override func layout() {
    super.layout()
    var left = 0.0
    for part in row {
      let size = part.intrinsicContentSize
      part.frame = NSRect(x: left, y: 0, width: size.width, height: bounds.height)
      left += size.width + between
    }
  }
}
