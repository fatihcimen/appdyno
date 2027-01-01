// What the pages of Tests are made of: the head of a page with its way back, a card of rows, a row that acts, and a
// result, which is one button.
import AppKit

/// Where the words of a card's row begin, and the line between two of them.
let cardWords = 32.0
private let backSize = 13.0, markSize = 16.0, markWide = 20.0, rowTall = 11.0, rowLeast = 52.0, resultTall = 36.0
private let apart = 12.0, round = 6.0, past = 8.0, pressedBy = 0.08

/// Words that are not the first thing to read, wrapped to their page.
@MainActor func quietParagraph(_ words: String, _ style: MVStyle = .note) -> NSTextField {
  let field = MVParagraph(words, style)
  field.textColor = MVQuietColor()
  return field
}

/// The way back to the first page: a chevron on a button's own ground.
private final class BackButton: MVAccentButton {
  override func draw(_ dirty: NSRect) {
    super.draw(dirty)
    guard let mark = MVSymbol("chevron.backward", MVInkColor(), backSize, .semibold) else { return }
    let size = mark.size
    let at = NSPoint(x: bounds.midX - size.width / 2 - 1, y: bounds.midY - size.height / 2)
    mark.draw(in: NSRect(origin: at, size: size))
  }
}

/// The head of a page behind the first: the way back beside its name, and what it is for.
@MainActor func testsHead(_ title: String, _ sentence: NSView, _ target: AnyObject, _ back: Selector) -> NSView {
  let button = BackButton()
  button.isBordered = false
  button.title = ""
  button.quiet = true
  button.target = target
  button.action = back
  button.identifier = .init("testsBack")
  button.toolTip = MVWord("Back to Tests")
  button.setAccessibilityLabel(MVWord("Back to Tests"))
  // Esc, as it leaves a sheet; a field being typed in keeps its own
  button.keyEquivalent = "\u{1b}"
  button.setContentHuggingPriority(.required, for: .horizontal)
  let name = NSStackView(views: [button, MVText(title, .hero)])
  name.spacing = 8
  return MVPlaceColumn([name, sentence], 4)
}

/// Rows on one ground, a line between each two from where their words begin.
@MainActor func rowsCard(_ rows: [NSView]) -> NSView { MVCard(MVPageRows(rows, cardWords), 0) }

/// A row as `MVRowButton` stands, but that it acts: it ends in a button and leads nowhere.
@MainActor func actingRow(_ symbol: String, _ title: String, _ says: String, _ button: NSButton) -> NSView {
  let words = MVPlaceColumn([MVParagraph(title, .strong), quietParagraph(says)], 1)
  return cardRow(MVInk(symbol: symbol, color: MVAccent(), size: markSize), words, button)
}

/// A row of a card: what it is of, its mark in the row's middle, and what is pressed at its end.
@MainActor func cardRow(_ mark: NSView, _ about: NSView, _ buttons: NSButton...) -> NSView {
  let row = NSView(), words = MVPlaceRow(about, buttons)
  for part in [mark, words] {
    part.translatesAutoresizingMaskIntoConstraints = false
    row.addSubview(part)
    part.centerYAnchor.constraint(equalTo: row.centerYAnchor).isActive = true
  }
  NSLayoutConstraint.activate([
    mark.leadingAnchor.constraint(equalTo: row.leadingAnchor),
    mark.widthAnchor.constraint(equalToConstant: markWide),
    words.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: cardWords),
    words.trailingAnchor.constraint(equalTo: row.trailingAnchor),
    words.topAnchor.constraint(greaterThanOrEqualTo: row.topAnchor, constant: rowTall),
    row.heightAnchor.constraint(greaterThanOrEqualToConstant: rowLeast)
  ])
  // as tall as its words ask for, and no more
  let tight = row.heightAnchor.constraint(equalToConstant: 0)
  tight.priority = .defaultLow
  tight.isActive = true
  return row
}

/// A result: how it came out, of what, on which device and how long ago. The whole row is pressed, for its page.
final class TestsResultRow: MVBarButton {
  let result: TestsResult

  init(_ result: TestsResult, _ name: String, _ target: AnyObject, _ press: Selector) {
    self.result = result
    super.init(frame: .zero)
    identifier = .init(name)
    setButtonType(.momentaryChange)
    isBordered = false
    title = ""
    wantsLayer = true
    answersPointer = true
    self.target = target
    action = press
    let ago = saidAgo(result.at)
    setAccessibilityLabel(([result.verdict] + result.heard + [ago]).joined(separator: ", "))
    let mark = MVInk(symbol: result.mark.symbol, color: result.mark.color, size: markSize - 2)
    let verdict = MVContentText(result.verdict, .strong), when = MVContentText(ago, .callout)
    let about = MVContentText(result.about.joined(separator: " · "), .callout)
    for quiet in [about, when] { quiet.textColor = MVQuietColor() }
    about.lineBreakMode = .byTruncatingTail
    about.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    about.toolTip = about.stringValue
    for part in [mark, verdict, about, when] {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
    }
    for part in [mark, verdict, when] { part.centerYAnchor.constraint(equalTo: centerYAnchor).isActive = true }
    NSLayoutConstraint.activate([
      heightAnchor.constraint(equalToConstant: resultTall),
      mark.leadingAnchor.constraint(equalTo: leadingAnchor),
      mark.widthAnchor.constraint(equalToConstant: markWide),
      verdict.leadingAnchor.constraint(equalTo: leadingAnchor, constant: cardWords),
      about.leadingAnchor.constraint(equalTo: verdict.trailingAnchor, constant: apart),
      about.firstBaselineAnchor.constraint(equalTo: verdict.firstBaselineAnchor),
      about.trailingAnchor.constraint(lessThanOrEqualTo: when.leadingAnchor, constant: -apart),
      when.trailingAnchor.constraint(equalTo: trailingAnchor)
    ])
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// The words are the button's: a press on them is a press on it.
  override func hitTest(_ point: NSPoint) -> NSView? { super.hitTest(point) == nil ? nil : self }
  override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: resultTall) }
  override var pointerPlate: NSRect { bounds.insetBy(dx: -past, dy: 0) }
  override var focusRingMaskBounds: NSRect { pointerPlate }
  override func drawFocusRingMask() { NSBezierPath(roundedRect: pointerPlate, xRadius: round, yRadius: round).fill() }

  override func draw(_: NSRect) {
    if !isHighlighted { return }
    MVInkColor().withAlphaComponent(pressedBy).setFill()
    NSBezierPath(roundedRect: bounds, xRadius: round, yRadius: round).fill()
  }
}
