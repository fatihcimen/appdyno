// A cell of the Network window's list that draws its words, or the mark of how a request stands, itself: no field of
// its own, so that a screen of rows is made and drawn in a few milliseconds.
import AppKit

/// What an aside takes at most of a cell whose words need the room, and what parts the two.
private let asidePart = 0.45, asideGap = 8.0
/// The least room a query is begun in.
private let queryLeast = 24.0
/// A chip: how high, how round, and how much of its hue its ground is.
private let chipHigh = 16.0, chipRound = 4.0, chipAlpha = 0.1

/// The cross after a status whose answer broke off: how large, and what it takes there.
private let brokenMark = 8.0, brokenWide = 13.0

/// The sign of a request pinned or noted: how large, and what it takes at the end of its path.
private let keptMark = 10.0, keptWide = 18.0

/// A mark in one ink, its shape kept.
private func inked(_ mark: NSImage, _ ink: NSColor) -> NSImage {
  NSImage(size: mark.size, flipped: false) { box in
    mark.draw(in: box)
    ink.set()
    box.fill(using: .sourceAtop)
    return true
  }
}

extension NSString.DrawingOptions {
  /// A line of words, cut where its room ends.
  static let oneLine: Self = [.usesLineFragmentOrigin, .truncatesLastVisibleLine]
}

/// How words are drawn: their font, their ink and how they stand.
typealias Look = [NSAttributedString.Key: Any]

extension String {
  func drawOnLine(_ line: NSRect, _ look: Look) {
    (self as NSString).draw(with: line, options: .oneLine, attributes: look, context: nil)
  }
}

extension NSView {
  /// A mark at its own size, in the middle of the view's height, its own middle at `middle`.
  func drawMark(_ mark: NSImage, middle: CGFloat) {
    let size = mark.size
    if size.width <= 0 { return }
    let from = NSPoint(x: floor(middle - size.width / 2), y: floor((bounds.height - size.height) / 2))
    let at = NSRect(origin: from, size: size)
    mark.draw(in: at, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
  }
}

extension NSTableCellView {
  /// The one ink of a row chosen: white on the keyboard's ground, the main ink on the quiet one.
  final var chosenInk: NSColor? {
    if backgroundStyle == .emphasized { return .alternateSelectedControlTextColor }
    return (superview as? NSTableRowView)?.isSelected == true ? MVInkColor() : nil
  }
}

/// The bar at the start of a request the rule open would take.
private let takenWide = 3.0
/// How much of the colour a person gave a request its ground is.
private let hueAlpha = 0.12

@objc @implementation extension MVNetworkRowView {
  var taken = false {
    didSet { if taken != oldValue { needsDisplay = true } }
  }

  var hue: NSColor? {
    didSet { if hue != oldValue { needsDisplay = true } }
  }

  func wear(_ row: MVRow, taken: Bool) {
    setAccessibilityLabel(row.says ?? row.title)
    (self.taken, hue) = (taken, MVNetworkMarkColor(row.mark))
  }

  var offers: (() -> [NSAccessibilityCustomAction])?

  override open func accessibilityCustomActions() -> [NSAccessibilityCustomAction]? { offers?() }

  /// Over the row's ground and its selection, under its cells, which begin past it.
  override open func draw(_ dirty: NSRect) {
    super.draw(dirty)
    if let hue, !taken {
      hue.setFill()
      NSRect(x: 0, y: 0, width: takenWide, height: bounds.height).fill()
    }
    if !taken { return }
    (isSelected && isEmphasized ? NSColor.alternateSelectedControlTextColor : MVAgent()).setFill()
    NSRect(x: 0, y: 0, width: takenWide, height: bounds.height).fill()
  }

  /// A colour a person gave it, so faint that each ink on it reads as on any other row.
  override open func drawBackground(in dirty: NSRect) {
    super.drawBackground(in: dirty)
    guard let hue, !isSelected else { return }
    hue.withAlphaComponent(hueAlpha).setFill()
    bounds.fill(using: .sourceOver)
  }

  /// AppKit lays each row out as it makes it, to put its cells in the keyboard's order: not in the list yet it has
  /// nothing to lay out, and in a window of constraints each cell was given its own, a third of what the rows took.
  override open func layoutSubtreeIfNeeded() {
    if superview != nil { super.layoutSubtreeIfNeeded() }
  }

  /// A row made wider shows what it did, where it did: what its cells do with the room they say themselves. Drawn again
  /// whole, a screen of rows was a third of the pass in which the sidebar goes.
  override open func setFrameSize(_ size: NSSize) {
    (layerContentsRedrawPolicy, layerContentsPlacement) = (.onSetNeedsDisplay, .topLeft)
    if size.height != frame.height || size.width != frame.width && (isSelected || hue != nil) { needsDisplay = true }
    super.setFrameSize(size)
  }

  /// The whole row, as a table's: the window's one look of a row chosen, in its own two colours.
  override open func drawSelection(in _: NSRect) { drawChosen() }

  override open var isSelected: Bool {
    didSet { for cell in subviews { cell.needsDisplay = true } }
  }
  override open var isEmphasized: Bool { didSet { needsDisplay = true } }
}

@objc @implementation extension MVNetworkCell {
  /// What it draws, as `showWords` was given it.
  private struct Shown: Equatable { var words: String, font: NSFont, ink: NSColor, mark: NSImage? }
  @nonobjc private var shown: Shown
  var words: String { shown.words }
  var font: NSFont { shown.font }
  var ink: NSColor { shown.ink }
  var mark: NSImage? { shown.mark }
  var theirs = false
  var chip = false {
    didSet { if chip != oldValue { needsDisplay = true } }
  }
  var broken = false {
    didSet { if broken != oldValue { (measured, needsDisplay) = (nil, true) } }
  }
  var kept = false {
    didSet { if kept != oldValue { needsDisplay = true } }
  }
  var noted = false {
    didSet { if noted != oldValue { needsDisplay = true } }
  }
  var aside: String? {
    didSet { if aside != oldValue { needsDisplay = true } }
  }
  var query: String? {
    didSet { if query != oldValue { needsDisplay = true } }
  }
  var lead: UInt = 0 {
    didSet { if lead != oldValue { needsDisplay = true } }
  }
  var host: String? {
    didSet { if host != oldValue { (measured, needsDisplay) = (nil, true) } }
  }
  var heardHost: String?
  private let alignment: NSTextAlignment
  private let lineCut: NSLineBreakMode
  private let marked: Bool
  /// A status, a type and the figures are the window's words; a path, a host and a method are what the app sent.
  private let own: Bool
  /// What stands before the words: a chip's side, which a status with none keeps so that all stand in a line.
  private let before: CGFloat

  init(key: String, font: NSFont, alignment: NSTextAlignment, cut: NSLineBreakMode, marked: Bool) {
    shown = Shown(words: "", font: font, ink: .labelColor, mark: nil)
    self.alignment = alignment
    lineCut = cut
    self.marked = marked
    own = ["id", "status", "type", "size", "ms", "at"].contains(key)
    before = MVNetworkWordsIn(key)
    super.init(frame: NSRect(x: 0, y: 0, width: 100, height: 22))
    // a row made wider has each cell that may draw past itself draw the strip that came, where it has nothing: only the
    // mark's does, whose column may be of no width
    clipsToBounds = !marked
    identifier = NSUserInterfaceItemIdentifier(key)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func showWords(_ words: String, ink: NSColor, font: NSFont, mark: NSImage?) {
    let now = Shown(words: words, font: font, ink: ink, mark: mark)
    if now == shown { return }
    if now.words != shown.words || now.font != shown.font { measured = nil }
    shown = now
    needsDisplay = true
  }

  var shownWords: String { words }
  /// What stands on its line as one, cut as one.
  private final var line: String { (host ?? "") + words }

  /// Its line's width once it was asked for, which each drawing of a path asks for and no drawing changes.
  @nonobjc private var measured: CGFloat?
  var needs: CGFloat {
    if let measured { return measured }
    let needs = words.isEmpty ? 0 : wide(line) + (broken ? brokenWide * MVPaneTextScale() : 0)
    measured = needs
    return needs
  }

  private final func wide(_ said: String) -> CGFloat {
    ceil((said as NSString).size(withAttributes: [.font: font]).width)
  }

  private final var after: CGFloat { chip ? before : alignment == .right ? MVNetworkFigureEnd : 0 }

  var cut: Bool { own && !theirs && needs > bounds.width - before - after }

  override open var isFlipped: Bool { true }

  /// In the selection of a window in front, the selection's own colour, as a field in a cell takes it.
  override open var backgroundStyle: NSView.BackgroundStyle {
    didSet { needsDisplay = true }
  }

  override open func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  override open func draw(_: NSRect) {
    let over = chosenInk
    if marked, let mark {
      let middle = MVNetworkEdge + MVNetworkMarkWide * MVPaneTextScale() / 2 - frame.minX
      drawMark(over.map { inked(mark, $0) } ?? mark, middle: middle)
    }
    if words.isEmpty { return }
    let high = ceil(font.ascender - font.descender + font.leading)
    let room = bounds.width - before - after - drawSigns(over)
    if chip { drawChip(over) }
    if broken { drawBroken(over) }
    var box = NSRect(x: before, y: floor((bounds.height - high) / 2), width: room, height: high)
    if let aside, !aside.isEmpty {
      // the words give way first, cut as their column cuts them, until the aside has had its part of the cell
      let needs = needs
      let takes = min(wide(aside), max(room * asidePart, room - needs - asideGap))
      box.size.width = max(0, min(needs, room - takes - asideGap))
      drawAfter(aside, from: box.maxX + asideGap, wide: takes, box, over)
    }
    draw(line, in: box, ink: over ?? ink, cut: lineCut, lead: over == nil ? (host ?? "").utf16.count + Int(lead) : 0)
    // a query stands in no more than the words leave: cut with the path, its end stood in sight and the file's name not
    // and only a cell with one measures its words: every cell in sight did, at each text size
    guard let query, !query.isEmpty, (aside ?? "").isEmpty else { return }
    let ends = before + needs, left = before + room - ends
    if left > queryLeast { drawAfter(query, from: ends, wide: left, box, over) }
  }

  /// What a person did to it, by its signs at the cell's end, and the room they take there.
  private final func drawSigns(_ over: NSColor?) -> CGFloat {
    let scale = MVPaneTextScale(), wide = keptWide * scale
    var taken = 0.0
    for (stands, name) in [(kept, "pin.fill"), (noted, "text.bubble.fill")] where stands {
      if let mark = MVSymbol(name, over ?? MVInkColor(), keptMark * scale, .medium) {
        drawMark(mark, middle: bounds.width - taken - wide / 2)
      }
      taken += wide
    }
    return taken
  }

  /// The cross, at the end of what the words and it need.
  private final func drawBroken(_ over: NSColor?) {
    let size = brokenMark * MVPaneTextScale()
    if let mark = MVSymbol("xmark", over ?? ink, size, .bold) { drawMark(mark, middle: before + needs - size / 2) }
  }

  private final func drawChip(_ over: NSColor?) {
    let high = max(chipHigh, ceil(font.ascender - font.descender) + 2), wide = min(needs + 2 * before, bounds.width)
    let box = NSRect(x: 0, y: floor((bounds.height - high) / 2), width: wide, height: high)
    if over == nil {
      ink.withAlphaComponent(chipAlpha).setFill()
      NSBezierPath(roundedRect: box, xRadius: chipRound, yRadius: chipRound).fill()
    }
    // on a row chosen, and for a person who asked for shapes beside colours, its edge says it
    if over == nil, !MVWithoutColor(), !MVStrongContrast() { return }
    (over ?? ink).setStroke()
    NSBezierPath(roundedRect: box.insetBy(dx: 0.5, dy: 0.5), xRadius: chipRound, yRadius: chipRound).stroke()
  }

  /// What stands after the words, in quiet ink, on their line.
  private final func drawAfter(_ said: String, from: CGFloat, wide: CGFloat, _ line: NSRect, _ over: NSColor?) {
    let room = NSRect(x: from, y: line.minY, width: wide, height: line.height)
    draw(said, in: room, ink: over ?? MVQuietColor(), cut: .byTruncatingTail)
  }

  /// Words on a line, the first `lead` letters of them in quiet ink.
  private final func draw(_ said: String, in line: NSRect, ink: NSColor, cut: NSLineBreakMode, lead: Int = 0) {
    let style = NSMutableParagraphStyle()
    style.alignment = alignment
    style.lineBreakMode = cut
    let inks = NSMutableAttributedString(string: said, attributes: [
      .font: font, .foregroundColor: ink, .paragraphStyle: style
    ])
    let quiet = NSRange(location: 0, length: min(lead, inks.length))
    if lead > 0 { inks.addAttribute(.foregroundColor, value: MVQuietColor(), range: quiet) }
    inks.draw(with: line, options: .oneLine, context: nil)
  }

  /// What a screen reader reads of the cell: its words, as of a field.
  override open func isAccessibilityElement() -> Bool { true }
  override open func accessibilityRole() -> NSAccessibility.Role? { .staticText }
  override open func accessibilityValue() -> Any? {
    let heard = (host ?? heardHost ?? "") + words + (broken ? ", " + MVWord("cut off") : "")
    if let aside, !aside.isEmpty { return "\(heard), \(aside)" }
    return heard + (query ?? "")
  }
}
