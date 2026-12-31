// A row of the Activity list, drawn by itself: the system's fields cost a millisecond each the first time they are
// drawn, and a screen of rows of four held the window past a tenth of a second. Its flipped drawing, and its redrawing
// as it is chosen or the look changes, are the Network cell's.
import AppKit

/// A call's words stand after the room of its mark; a run's heading has none, its triangle at its left.
private let markSide = 16.0, wordsFrom = 24.0, headingFrom = 2.0, endGap = 8.0
private let titleSize = 13.0, lineSize = 11.0, lineGap = 1.0

/// A row's two fonts, its title's by its weight, at the size a person chose: made once for each size, as a screen of
/// rows draws with them.
private struct RowFonts {
  let title, line: NSFont
  /// Its two lines and the gap between them.
  var high: CGFloat { MVLineHeight(title) + lineGap + MVLineHeight(line) }

  private struct Key: Hashable { let scale: CGFloat, heading: Bool }
  @MainActor private static var made: [Key: RowFonts] = [:]
  @MainActor static func of(heading: Bool) -> RowFonts {
    let key = Key(scale: MVPaneTextScale(), heading: heading)
    if let kept = made[key] { return kept }
    let title = MVPaneFont(titleSize, heading ? .semibold : .regular)
    let fonts = RowFonts(title: title, line: MVPaneDigits(lineSize, .regular))
    made[key] = fonts
    return fonts
  }
  /// The room around its lines that a row of 38 points has at the panes' own size, kept at every size.
  static let around: CGFloat = {
    let line = NSFont.monospacedDigitSystemFont(ofSize: lineSize, weight: .regular)
    return 38 - RowFonts(title: .systemFont(ofSize: titleSize), line: line).high
  }()
}

/// A row's height at the size a person chose for the panes' text: 38 points at their own.
@MainActor func activityRowHeight() -> CGFloat {
  RowFonts.around + RowFonts.of(heading: false).high
}

@objc @implementation extension MVActivityCell {
  var onPress: (() -> Void)?
  private struct Row: Equatable { var title = "", line = "", end: String?, mark: NSImage?, heading = false }
  @nonobjc private var row = Row()
  var says = ""

  override public init(frame _: NSRect) {
    let font = NSFont.systemFont(ofSize: titleSize)
    super.init(key: "activityRow", font: font, alignment: .left, cut: .byTruncatingTail, marked: false)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func showTitle(_ title: String, line: String, end: String?, mark: NSImage?, heading: Bool) {
    let now = Row(title: title, line: line, end: end, mark: mark, heading: heading)
    if now == row { return }
    row = now
    needsDisplay = true
  }

  override open var shownWords: String { "\(row.title)\n\(row.line)" }

  override open func draw(_: NSRect) {
    let over = backgroundStyle == .emphasized ? NSColor.alternateSelectedControlTextColor : nil
    let ink = over ?? MVInkColor(), quiet = over ?? MVQuietColor()
    let fonts = RowFonts.of(heading: row.heading)
    let titleHigh = MVLineHeight(fonts.title), lineHigh = MVLineHeight(fonts.line)
    let top = floor((bounds.height - fonts.high) / 2)
    if let mark = row.mark { drawMark(mark, middle: 4 + markSide / 2) }
    let edge = bounds.width - 6
    var right = edge
    if let end = row.end, !end.isEmpty {
      let look = look(fonts.line, quiet, .right)
      let wide = ceil((end as NSString).size(withAttributes: look).width)
      let box = NSRect(x: right - wide, y: top + titleHigh - lineHigh - 1, width: wide, height: lineHigh)
      end.drawOnLine(box, look)
      right -= wide + endGap
    }
    let from = row.heading ? headingFrom : wordsFrom
    let title = NSRect(x: from, y: top, width: right - from, height: titleHigh)
    row.title.drawOnLine(title, look(fonts.title, ink, .left))
    let line = NSRect(x: from, y: title.maxY + lineGap, width: edge - from, height: lineHigh)
    row.line.drawOnLine(line, look(fonts.line, quiet, .left))
  }

  private final func look(_ font: NSFont, _ ink: NSColor, _ alignment: NSTextAlignment) -> Look {
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingTail
    style.alignment = alignment
    return [.font: font, .foregroundColor: ink, .paragraphStyle: style]
  }

  /// What a screen reader has of the row: its words whole, and a heading as a button.
  override open func isAccessibilityElement() -> Bool { true }
  override open func accessibilityRole() -> NSAccessibility.Role? { row.heading ? .button : .staticText }
  override open func accessibilityLabel() -> String? { says }
  override open func accessibilityValue() -> Any? { row.heading ? nil : says }
  override open func accessibilityPerformPress() -> Bool {
    guard row.heading, let onPress else { return false }
    onPress()
    return true
  }
}
