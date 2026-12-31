// A row of the Network window's sidebar as it is drawn: its mark, its words and how many at its end, with a red dot
// where some failed and a crossed eye where a person hid them. The heading of the phone's own services has the arrow
// that opens them and the button that hides them all. It draws its own words, which AppKit fades in a window behind
// others.
import AppKit

/// Where the mark's middle is and where the words begin, at the standard text size; and what parts the row's end.
private let markMiddle = 10.0, wordsFrom = 26.0, headFrom = 3.0, openFrom = 16.0
private let endGap = 6.0, dot = 6.0
private let eyeWide = 22.0

private let pill = (inset: 10.0, round: 7.0, quiet: 0.1)

/// The row chosen: on the app's own accent while the keyboard is in the sidebar, which white words read on where the
/// Mac's own is too light for them, and on a neutral ground otherwise, as in the hub's sidebar.
final class SourceRowView: MVNetworkRowView {
  override func drawSelection(in _: NSRect) {
    let shape = NSBezierPath(
      roundedRect: bounds.insetBy(dx: pill.inset, dy: 0), xRadius: pill.round, yRadius: pill.round)
    (isEmphasized ? MVFill() : MVRule(pill.quiet)).setFill()
    shape.fill()
    if !MVWithoutColor() { return }
    MVInkColor().setStroke()
    shape.stroke()
  }

  override var isEmphasized: Bool { didSet { needsDisplay = true } }
}

final class SourceCell: NSTableCellView, MVFitsWords {
  static let name = NSUserInterfaceItemIdentifier("networkSource")
  private(set) var source = Source(kind: .heading, name: "", words: "")
  /// A press by a screen reader: a heading opened, or a row chosen.
  var onPress: (() -> Void)?
  var onEye: (() -> Void)?
  private var eye: MVSymbolButton?

  override init(frame: NSRect) {
    super.init(frame: frame)
    identifier = Self.name
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func show(_ source: Source) {
    self.source = source
    // a name cut in its middle is whole under the pointer
    toolTip = source.kind == .host ? source.words : nil
    let holds = source.kind == .services
    if holds, eye == nil { makeEye() }
    eye?.isHidden = !holds
    let does = MVWord(source.isHidden ? "Show iOS Services" : "Hide iOS Services")
    eye?.toolTip = does
    eye?.setAccessibilityLabel(does)
    eye?.paint(source.isHidden ? "eye.slash" : "eye", color: MVQuietColor())
    needsDisplay = true
    needsLayout = true
  }

  private func makeEye() {
    let eye = MVSymbolButton(
      named: "networkHideServices", symbol: "eye", size: 11, label: "Hide iOS Services", target: self,
      action: #selector(eyed))
    addSubview(eye)
    self.eye = eye
  }

  @objc private func eyed() { onEye?() }

  private var isHead: Bool { !source.isChoice }
  /// A part's words stand under those of what it is of, smaller and in the quiet ink: a step further in, they had no
  /// room beside a count of thousands.
  private var font: NSFont { isHead ? MVPaneFont(11, .semibold) : MVPaneFont(source.kind == .part ? 12 : 13, .regular) }
  private var figures: NSFont { MVPaneDigits(isHead ? 11 : 12, .regular) }
  private var count: String { source.kind == .heading ? "" : MVCount(source.count) }
  /// How wide the count is, measured once for its words and its font: each row asks five times as it is drawn.
  private var measured: (of: NSAttributedString, wide: CGFloat)?
  private var countWide: CGFloat {
    let figures = NSAttributedString(string: count, attributes: [.font: figures])
    if let measured, measured.of == figures { return measured.wide }
    let wide = count.isEmpty ? 0 : ceil(figures.size().width)
    measured = (figures, wide)
    return wide
  }

  private func wide(_ words: String, _ font: NSFont) -> CGFloat {
    words.isEmpty ? 0 : ceil((words as NSString).size(withAttributes: [.font: font]).width)
  }

  /// A heading's words stand at the foot of its row, nearer to what it heads.
  private var middle: CGFloat { isHead ? bounds.height - 6 - ceil(font.ascender - font.descender) / 2 : bounds.midY }

  private var wordsStart: CGFloat {
    let scale = MVPaneTextScale()
    switch source.kind {
    case .heading: return headFrom
    case .services: return openFrom * scale
    case .scope, .part, .host: return wordsFrom * scale
    }
  }

  /// Where the words end: before how many there are, and what is marked before that.
  private var wordsEnd: CGFloat {
    if source.kind == .heading { return bounds.width }
    let mark = markWide
    return bounds.width - countWide - endGap - (mark > 0 ? mark + endGap : 0)
  }

  private var markWide: CGFloat {
    if source.kind == .services { return eyeWide }
    if source.isHidden { return ceil(hiddenMark?.size.width ?? 0) }
    return source.failed > 0 ? dot : 0
  }

  private var hiddenMark: NSImage? { mark("eye.slash", 10) }
  private func mark(_ name: String, _ size: CGFloat) -> NSImage? {
    MVSymbol(name, chosenInk ?? MVQuietColor(), size * MVPaneTextScale(), .regular)
  }

  var shownWords: String { source.words }
  var needs: CGFloat { wide(source.words, font) }
  /// A host is what the app asked, and may be cut.
  var cut: Bool { source.kind != .host && needs > wordsEnd - wordsStart }

  override var isFlipped: Bool { true }
  /// A first click, in a window of an app not in front, is the row's too.
  override func acceptsFirstMouse(for _: NSEvent?) -> Bool { true }
  override var backgroundStyle: NSView.BackgroundStyle { didSet { needsDisplay = true } }

  override func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  override func layout() {
    super.layout()
    let right = bounds.width - countWide - endGap
    eye?.frame = NSRect(x: right - eyeWide, y: round(middle - eyeWide / 2), width: eyeWide, height: eyeWide)
  }

  override func draw(_: NSRect) {
    let over = chosenInk, quiet = over ?? MVQuietColor(), scale = MVPaneTextScale()
    if source.kind == .services {
      put(mark(source.isOpen ? "chevron.down" : "chevron.right", 8), headFrom + 4 * scale)
    } else if !source.symbol.isEmpty {
      put(mark(source.symbol, 12), markMiddle * scale)
    }
    let isQuiet = isHead || source.kind == .part || source.isHidden
    let ink = isQuiet ? quiet : over ?? MVInkColor()
    let style = NSMutableParagraphStyle()
    // a host's first name and its last tell it from the others
    style.lineBreakMode = .byTruncatingMiddle
    let look: Look = [.font: font, .foregroundColor: ink, .paragraphStyle: style]
    source.words.drawOnLine(line(font, from: wordsStart, to: wordsEnd), look)
    if source.kind == .heading { return }
    let from = bounds.width - countWide
    count.drawOnLine(line(figures, from: from, to: bounds.width + 2), [.font: figures, .foregroundColor: quiet])
    if source.kind != .host { return }
    if source.isHidden { put(hiddenMark, from - endGap - markWide / 2) }
    if source.isHidden || source.failed == 0 { return }
    // red on the row chosen too, where its ground is the neutral one
    (backgroundStyle == .emphasized ? over ?? MVRed() : MVRed()).setFill()
    NSBezierPath(ovalIn: NSRect(x: from - endGap - dot, y: round(middle - dot / 2), width: dot, height: dot)).fill()
  }

  private func put(_ mark: NSImage?, _ at: CGFloat) {
    guard let mark else { return }
    let size = mark.size
    let box = NSRect(origin: NSPoint(x: floor(at - size.width / 2), y: floor(middle - size.height / 2)), size: size)
    mark.draw(in: box, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
  }

  private func line(_ font: NSFont, from: CGFloat, to end: CGFloat) -> NSRect {
    let high = ceil(font.ascender - font.descender + font.leading)
    return NSRect(x: from, y: floor(middle - high / 2), width: max(0, end - from), height: high)
  }

  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? {
    source.kind == .services ? .disclosureTriangle : .staticText
  }
  override func accessibilityLabel() -> String? { source.kind == .services ? source.words : nil }
  override func accessibilityValue() -> Any? { source.said }
  override func accessibilityPerformPress() -> Bool {
    if source.kind == .heading { return false }
    onPress?()
    return true
  }
}
