// A row of the Network window's list that heads a group of requests: what the group is, how many of it failed with the
// mark of that, and how many there are. A press on it closes the group or opens it. It draws its own words, as a
// request's cells do: a list grouped by endpoint has as many of these in sight as it has requests.
import AppKit

/// Where the words begin, past the triangle that says whether the group is open; and what stands at their end.
private let wordsFrom = 22.0, arrowMiddle = 10.0, endSide = 8.0, partGap = 10.0
/// The mark of what failed, and what parts it from its words.
private let markSide = 12.0, markGap = 3.0

@objc @implementation extension MVNetworkGroupCell {
  var onPress: ((String) -> Void)?

  /// What it says, as its row last had it.
  private struct Shown: Equatable { var name = "", failed = "", count = "", says = "", closed = false }
  @nonobjc private var shown = Shown()

  override public init(frame: NSRect) {
    super.init(frame: frame)
    identifier = NSUserInterfaceItemIdentifier("networkGroup")
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func show(_ row: MVRow) {
    let requests = MVFormat(row.count == 1 ? "%@ request" : "%@ requests", [MVCount(row.count)])
    let failed = row.failed > 0 ? MVFormat("%@ failed", [MVCount(row.failed)]) : ""
    shown = Shown(name: row.title, failed: failed, count: requests, says: row.says ?? "", closed: row.closed)
    // drawn again also where it says the same: the text size may have changed since
    needsDisplay = true
  }

  var words: String { [shown.name, shown.failed, shown.count].joined(separator: "|") }

  override open var isFlipped: Bool { true }

  override open func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  override open func draw(_: NSRect) {
    let small = MVPaneDigits(11, .regular)
    let arrow = shown.closed ? "chevron.right" : "chevron.down"
    if let mark = MVSymbol(arrow, MVQuietColor(), 9, .regular) { drawMark(mark, middle: arrowMiddle) }
    var end = bounds.width - endSide
    end = drawAtEnd(shown.count, end, [.font: small, .foregroundColor: MVQuietColor()]) - partGap
    if !shown.failed.isEmpty {
      end = drawAtEnd(shown.failed, end, [.font: MVPaneDigits(11, .semibold), .foregroundColor: MVInkColor()])
      let mark = MVSymbol("exclamationmark.triangle.fill", MVMarkRed(), 10, .regular)
      if let mark { drawMark(mark, middle: end - markGap - markSide / 2) }
      end -= markGap + markSide + partGap
    }
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingMiddle
    let look: Look = [.font: MVPaneFont(12, .semibold), .foregroundColor: MVInkColor(), .paragraphStyle: style]
    shown.name.drawOnLine(line(look, from: wordsFrom, to: end), look)
  }

  /// The room of words in the middle of the row's height.
  private final func line(_ look: Look, from: CGFloat, to end: CGFloat) -> NSRect {
    let high = (look[.font] as? NSFont).map { ceil($0.ascender - $0.descender + $0.leading) } ?? bounds.height
    return NSRect(x: from, y: floor((bounds.height - high) / 2), width: max(0, end - from), height: high)
  }

  /// Words that end at `end`: where they begin.
  private final func drawAtEnd(_ words: String, _ end: CGFloat, _ look: Look) -> CGFloat {
    let from = end - ceil((words as NSString).size(withAttributes: look).width)
    words.drawOnLine(line(look, from: from, to: end), look)
    return from
  }

  /// To a screen reader it is a button that says whether its group is open.
  override open func isAccessibilityElement() -> Bool { true }
  override open func accessibilityRole() -> NSAccessibility.Role? { .button }
  override open func accessibilityLabel() -> String? { shown.says }
  override open func accessibilityValue() -> Any? { MVWord(shown.closed ? "closed" : "open") }
  override open func accessibilityPerformPress() -> Bool {
    onPress?(shown.name)
    return onPress != nil
  }
}
