// A body as text in the Network window's card: its lines numbered and wrapped, a JSON one in the inks of its values.
// The inks and what a person looks for are laid on the lines they see and no others, so that a body of megabytes opens
// as fast as a short one.
import AppKit

/// What stands at its edges, over its first line, and between a line's number and its words.
private let inset = 12.0, top = 4.0, numberGap = 12.0
/// Longer than this, a body is laid out only where it is seen: how far it goes is then a guess, which a shorter one
/// need not make.
private let laidWhole = 32 * 1024

/// A line of code: as tall as a row of the tree, its words in the middle of it.
func codeLook() -> Look {
  let font = MVPaneMono(12, .regular), high = codeLineHigh()
  let set = NSMutableParagraphStyle()
  set.minimumLineHeight = high
  set.maximumLineHeight = high
  set.lineBreakMode = .byCharWrapping
  let lift = floor((high - (font.ascender - font.descender)) / 2)
  return [.font: font, .foregroundColor: MVInkColor(), .paragraphStyle: set, .baselineOffset: lift]
}

func codeLineHigh() -> CGFloat { ceil(18 * MVPaneTextScale()) }

final class CodeText: NSScrollView, MVTakesTextSize {
  private(set) var lines = CodeLines("")
  private(set) var body: JsonBody?
  /// How much of the text it shows, in bytes, where that is a part; else 0.
  private(set) var part = 0.0
  private let storage = NSTextStorage()
  private let page: CodePage
  /// The value a person put the caret on, or whose line they chose.
  var onValue: ((Int?) -> Void)?

  init(named: String, label: String, acts: JsonActs) {
    let manager = NSLayoutManager(), container = NSTextContainer()
    storage.addLayoutManager(manager)
    manager.addTextContainer(container)
    page = CodePage(frame: NSRect(x: 0, y: 0, width: 100, height: 100), textContainer: container)
    super.init(frame: .zero)
    page.identifier = NSUserInterfaceItemIdentifier(named)
    page.setAccessibilityLabel(MVWord(label))
    page.acts = acts
    documentView = page
    drawsBackground = false
    hasVerticalScroller = true
    autohidesScrollers = true
    page.onCaret = { [weak self] place in
      guard let self else { return }
      onValue?(lines.value(at: place))
    }
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// A body's lines in place of those before; `keeps`, of the same request, whose place and choice stay.
  func show(_ lines: CodeLines, of body: JsonBody?, keeps: Bool) {
    let place = contentView.bounds.origin, chosen = page.selectedRange()
    let whole = lines, lines = whole.laid, isPart = lines.units.count < whole.units.count
    self.lines = lines
    self.body = body
    part = isPart ? Double((lines.text as String).utf8.count) : 0
    page.lines = lines
    page.body = body
    page.find = nil
    page.touched = keeps && page.touched
    fill()
    if keeps, NSMaxRange(chosen) <= lines.units.count { page.select(chosen) }
    scroll(to: keeps ? place : .zero)
  }

  func showCaret() { page.scrollRangeToVisible(page.selectedRange()) }

  private func fill() {
    page.layoutManager?.allowsNonContiguousLayout = lines.units.count > laidWhole
    page.fitNumbers()
    page.fills = true
    storage.setAttributedString(NSAttributedString(string: lines.text as String, attributes: codeLook()))
    page.fills = false
    page.forgetPaint()
  }

  private func scroll(to place: NSPoint) {
    contentView.scroll(to: contentView.constrainBoundsRect(NSRect(origin: place, size: contentView.bounds.size)).origin)
    reflectScrolledClipView(contentView)
  }

  func take() { fill() }

  /// The menu bar's acts on a value are of the one the caret is in.
  override func supplementalTarget(forAction action: Selector, sender: Any?) -> Any? {
    let acts = body == nil ? nil : page.acts
    return acts?.responds(to: action) == true ? acts : super.supplementalTarget(forAction: action, sender: sender)
  }

  /// What is looked for, marked where it stands; and where a person `goes` to one, it in sight.
  func mark(_ find: BodyFind?, goes: Bool) {
    page.find = find
    page.forgetPaint()
    if goes, let current = page.current { page.scrollRangeToVisible(current) }
  }

  /// The line a value stands on, in sight.
  func reveal(_ value: Int) {
    if lines.firsts.indices.contains(value), lines.firsts[value] < lines.starts.count {
      page.scrollRangeToVisible(NSRange(location: lines.starts[lines.firsts[value]], length: 0))
    }
  }

  /// The value the caret is in; and the ink a piece of the text is drawn in, for its check.
  var chosen: Int? { page.touched ? lines.value(at: page.selectedRange().location) : nil }
  func ink(of piece: String) -> NSColor? {
    let place = lines.text.range(of: piece).location
    return place == NSNotFound ? nil : page.laid(.foregroundColor, at: place) ?? MVInkColor()
  }
}

/// The text itself.
private final class CodePage: NSTextView {
  var lines = CodeLines("")
  var body: JsonBody?
  var find: BodyFind?
  var onCaret: ((Int) -> Void)?
  /// A person put the caret in it: at first it stands at the beginning, where no one put it.
  var touched = false
  /// Its text is being set, which moves the caret and is no choice of a person's.
  var fills = false
  var acts: JsonActs?
  private var painted = IndexSet()
  private var gutter = inset

  override init(frame: NSRect, textContainer: NSTextContainer?) {
    super.init(frame: frame, textContainer: textContainer)
    textContainer?.widthTracksTextView = true
    textContainer?.lineFragmentPadding = 0
    isEditable = false
    isSelectable = true
    drawsBackground = false
    isVerticallyResizable = true
    maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
    autoresizingMask = .width
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  private var numbers: Look { [.font: MVPaneDigits(11, .regular), .foregroundColor: MVQuietColor()] }

  private func wide(_ number: String) -> CGFloat { ceil((number as NSString).size(withAttributes: numbers).width) }

  /// The room its lines' numbers take, the widest being the last.
  func fitNumbers() {
    gutter = inset + wide(lines.number(of: max(lines.starts.count, 10) - 1)) + numberGap
    textContainerInset = NSSize(width: (gutter + inset) / 2, height: top)
  }

  /// The place a person is at of what they look for, where it is in the text shown.
  var current: NSRange? {
    find?.current.flatMap { NSMaxRange($0) <= lines.units.count ? $0 : nil }
  }

  override var textContainerOrigin: NSPoint { NSPoint(x: gutter, y: top) }

  /// The part of the text in sight.
  var seen: NSRange {
    guard let manager = layoutManager, let container = textContainer else { return NSRange() }
    let glyphs = manager.glyphRange(forBoundingRect: visibleRect.offsetBy(dx: -gutter, dy: -top), in: container)
    return manager.characterRange(forGlyphRange: glyphs, actualGlyphRange: nil)
  }

  private var seenLines: ClosedRange<Int> {
    let seen = seen, first = lines.line(at: seen.location)
    return first...max(first, lines.line(at: max(seen.location, NSMaxRange(seen) - 1)))
  }

  func forgetPaint() {
    painted.removeAll()
    layoutManager?.setTemporaryAttributes([:], forCharacterRange: NSRange(location: 0, length: lines.units.count))
    needsDisplay = true
  }

  override func viewWillDraw() {
    paint(seenLines)
    super.viewWillDraw()
  }

  /// A JSON body's menu is of the value under the pointer, after Copy for the words chosen.
  override func menu(for event: NSEvent) -> NSMenu? {
    let place = characterIndexForInsertion(at: convert(event.locationInWindow, from: nil))
    guard let acts, let value = lines.value(at: min(place, max(lines.units.count - 1, 0))) else {
      return super.menu(for: event)
    }
    let menu = NSMenu()
    if selectedRange().length > 0 {
      menu.addItem(withTitle: MVWord("Copy"), action: #selector(copy(_:)), keyEquivalent: "")
      menu.addItem(.separator())
    }
    acts.value = value
    for item in JsonActs.menuItems(acts) { menu.addItem(item) }
    return menu
  }

  private func paint(_ these: ClosedRange<Int>) {
    guard let manager = layoutManager, !lines.units.isEmpty else { return }
    for line in these where !painted.contains(line) {
      painted.insert(line)
      for part in body.map({ lines.inks(of: line, in: $0) }) ?? (lines.isMarkup ? lines.markupInks(of: line) : []) {
        manager.addTemporaryAttribute(.foregroundColor, value: part.ink, forCharacterRange: part.range)
      }
      let from = lines.starts[line]
      for one in find?.inside(NSRange(location: from, length: lines.end(of: line) - from)) ?? [] {
        let mark: Look = [.backgroundColor: FoundMark.ground, .foregroundColor: MVInkColor()]
        manager.addTemporaryAttributes(mark, forCharacterRange: one)
      }
    }
  }

  func laid(_ key: NSAttributedString.Key, at place: Int) -> NSColor? {
    guard place < lines.units.count else { return nil }
    let line = lines.line(at: place)
    paint(line...line)
    return layoutManager?.temporaryAttribute(key, atCharacterIndex: place, effectiveRange: nil) as? NSColor
  }

  override func drawBackground(in rect: NSRect) {
    super.drawBackground(in: rect)
    guard let manager = layoutManager, let container = textContainer, !lines.units.isEmpty else { return }
    let look = numbers, high = codeLineHigh()
    let size = ("0" as NSString).size(withAttributes: look), first = seen.location
    // a line that begins above what is seen shows no number. Its place is read as it is laid out: asked for as usual,
    // all of the line is laid out for it, which for a body in one line of a megabyte is seconds
    for line in seenLines where lines.starts[line] >= first && lines.starts[line] < lines.units.count {
      let glyph = manager.glyphIndexForCharacter(at: lines.starts[line])
      let place = manager.lineFragmentRect(forGlyphAt: glyph, effectiveRange: nil, withoutAdditionalLayout: true)
      let from = place.minY + top
      let at = NSPoint(x: gutter - numberGap - wide(lines.number(of: line)), y: from + floor((high - size.height) / 2))
      (lines.number(of: line) as NSString).draw(at: at, withAttributes: look)
    }
    guard let current else { return }
    let glyphs = manager.glyphRange(forCharacterRange: current, actualCharacterRange: nil)
    let none = NSRange(location: NSNotFound, length: 0)
    manager.enumerateEnclosingRects(forGlyphRange: glyphs, withinSelectedGlyphRange: none, in: container) { box, _ in
      FoundMark.outline(box.offsetBy(dx: self.gutter, dy: top))
    }
  }

  func select(_ range: NSRange) {
    fills = true
    setSelectedRange(range)
    fills = false
  }

  override func setSelectedRanges(_ ranges: [NSValue], affinity: NSSelectionAffinity, stillSelecting: Bool) {
    super.setSelectedRanges(ranges, affinity: affinity, stillSelecting: stillSelecting)
    guard !stillSelecting, !fills, let first = ranges.first?.rangeValue else { return }
    touched = true
    onCaret?(first.location)
  }
}
