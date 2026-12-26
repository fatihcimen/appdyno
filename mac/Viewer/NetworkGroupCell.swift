// A row of the Network window's list that heads a group of requests: what the group is, how many of it failed with the
// mark of that, and how many there are; of an endpoint its method and how long its calls took too. A press on it closes
// the group or opens it. It draws its own words, as a request's cells do: a list grouped by endpoint has as many of
// these in sight as it has requests.
import AppKit

/// Where the words begin, past the triangle that says whether the group is open; and what stands at their end.
private let wordsFrom = 22.0, arrowMiddle = 10.0, endSide = 8.0, partGap = 10.0
/// The mark of what failed, and what parts it from its words.
private let markSide = 12.0, markGap = 3.0
/// The room a group's name keeps: with less, what stands after it gives way.
private let nameKeeps = 150.0

/// What a group's row says, as it was last given.
private struct GroupWords: Equatable {
  var name = "", method = "", aside = "", failed = "", took = "", brief = "", count = "", says = "", closed = false

  init() {}
  init(_ row: MVRow) {
    name = row.line ?? row.title
    method = row.method ?? ""
    aside = row.aside ?? ""
    failed = row.failed > 0 ? MVFormat("%@ failed", [MVCount(row.failed)]) : ""
    took = row.ends ?? ""
    brief = row.detail
    count = MVFormat(row.count == 1 ? "%@ request" : "%@ requests", [MVCount(row.count)])
    says = row.says ?? ""
    closed = row.closed
  }
}

/// How a group's words are drawn at the text size chosen, and the room its figures take, so that each stands under the
/// one over it.
private struct GroupLooks {
  let name, method, small, strong: NSFont
  let methods, counts, times, briefs: CGFloat

  @MainActor private static var made: [CGFloat: GroupLooks] = [:]
  @MainActor static var now: GroupLooks {
    let scale = MVPaneTextScale()
    if let kept = made[scale] { return kept }
    let looks = GroupLooks()
    made[scale] = looks
    return looks
  }

  @MainActor private init() {
    name = MVPaneFont(12, .semibold)
    method = MVPaneFont(12, .regular)
    small = MVPaneDigits(11, .regular)
    strong = MVPaneDigits(11, .semibold)
    methods = Self.wide("OPTIONS", method)
    counts = Self.wide(MVFormat("%@ requests", ["000"]), small)
    times = Self.wide(MVFormat("avg %@ · max %@", ["000 ms", "00.00 s"]), small)
    briefs = Self.wide(MVFormat("avg %@", ["000 ms"]), small)
  }

  static func wide(_ words: String, _ font: NSFont) -> CGFloat {
    words.isEmpty ? 0 : ceil((words as NSString).size(withAttributes: [.font: font]).width)
  }
}

@objc @implementation extension MVNetworkGroupCell {
  var onPress: ((String) -> Void)?
  @nonobjc private var shown = GroupWords()
  private var group = ""

  override public init(frame: NSRect) {
    super.init(frame: frame)
    identifier = NSUserInterfaceItemIdentifier("networkGroup")
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  /// Chosen too, as the arrow keys come to a closed one.
  override open var backgroundStyle: NSView.BackgroundStyle {
    didSet { needsDisplay = true }
  }

  func show(_ row: MVRow) {
    group = row.title
    shown = GroupWords(row)
    // an endpoint's may be cut in its middle
    if toolTip != row.method.map({ _ in row.title }) { toolTip = row.method == nil ? nil : row.title }
    // drawn again also where it says the same: the text size may have changed since
    needsDisplay = true
  }

  var words: String {
    let endpoint = shown.method.isEmpty ? [] : [shown.aside, shown.took]
    let name = [shown.method, shown.name].filter { !$0.isEmpty }.joined(separator: " ")
    return ([name, shown.failed, shown.count] + endpoint).joined(separator: "|")
  }

  override open var isFlipped: Bool { true }

  override open func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  override open func draw(_: NSRect) {
    let looks = GroupLooks.now, over = chosenInk, quiet = over ?? MVQuietColor(), ink = over ?? MVInkColor()
    if let mark = MVSymbol(shown.closed ? "chevron.right" : "chevron.down", quiet, 9, .regular) {
      drawMark(mark, middle: arrowMiddle)
    }
    var from = wordsFrom
    if !shown.method.isEmpty {
      let look: Look = [.font: looks.method, .foregroundColor: over ?? MVNetworkMethodInk(shown.method)]
      shown.method.drawOnLine(line(looks.method, from: from, to: from + looks.methods), look)
      from += looks.methods + partGap
    }
    let end = drawFigures(looks, from: from, quiet: quiet, ink: ink)
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingMiddle
    let needs = GroupLooks.wide(shown.name, looks.name)
    let look: Look = [.font: looks.name, .foregroundColor: ink, .paragraphStyle: style]
    shown.name.drawOnLine(line(looks.name, from: from, to: end), look)
    // its host after it, whole or not at all
    let after = from + needs + partGap
    if !shown.aside.isEmpty, after + GroupLooks.wide(shown.aside, looks.small) <= end {
      shown.aside.drawOnLine(line(looks.small, from: after, to: end), [.font: looks.small, .foregroundColor: quiet])
    }
  }

  /// What stands at the row's end, as much of it as leaves the name its room: how many, how long they took, and how
  /// many failed, each under the row over it. Where the name's room ends.
  private final func drawFigures(_ looks: GroupLooks, from: CGFloat, quiet: NSColor, ink: NSColor) -> CGFloat {
    let endpoint = !shown.method.isEmpty
    let failed = shown.failed.isEmpty ? 0 : GroupLooks.wide(shown.failed, looks.strong) + markGap + markSide + partGap
    let count = max(GroupLooks.wide(shown.count, looks.small), endpoint ? looks.counts : 0) + partGap
    let keeps = min(nameKeeps * MVPaneTextScale(), GroupLooks.wide(shown.name, looks.name))
    let left = bounds.width - endSide - from - keeps - failed - count
    let long = max(looks.times, GroupLooks.wide(shown.took, looks.small)) + partGap
    let short = max(looks.briefs, GroupLooks.wide(shown.brief, looks.small)) + partGap
    var end = bounds.width - endSide
    drawAtEnd(shown.count, end, looks.small, quiet)
    end -= count
    if endpoint, left >= short {
      drawAtEnd(left >= long ? shown.took : shown.brief, end, looks.small, quiet)
      end -= left >= long ? long : short
    }
    if failed > 0 {
      let begins = drawAtEnd(shown.failed, end, looks.strong, ink)
      let red = chosenInk ?? MVMarkRed()
      let mark = MVSymbol("exclamationmark.triangle.fill", red, 10, .regular)
      if let mark { drawMark(mark, middle: begins - markGap - markSide / 2) }
      end -= failed
    }
    return end
  }

  /// The room of a line of words in the middle of the row's height.
  private final func line(_ font: NSFont, from: CGFloat, to end: CGFloat) -> NSRect {
    let high = ceil(font.ascender - font.descender + font.leading)
    return NSRect(x: from, y: floor((bounds.height - high) / 2), width: max(0, end - from), height: high)
  }

  /// Words that end at `end`: where they begin.
  @discardableResult
  private final func drawAtEnd(_ words: String, _ end: CGFloat, _ font: NSFont, _ ink: NSColor) -> CGFloat {
    let from = end - GroupLooks.wide(words, font)
    words.drawOnLine(line(font, from: from, to: end), [.font: font, .foregroundColor: ink])
    return from
  }

  /// To a screen reader it is a button that says whether its group is open.
  override open func isAccessibilityElement() -> Bool { true }
  override open func accessibilityRole() -> NSAccessibility.Role? { .button }
  override open func accessibilityLabel() -> String? { shown.says }
  override open func accessibilityValue() -> Any? { MVWord(shown.closed ? "closed" : "open") }
  override open func accessibilityPerformPress() -> Bool {
    onPress?(group)
    return onPress != nil
  }
}
