// The timeline of the Network window's list: a bar for each request, as long as it took, on one scale for all of them.
// By when they began, those that ran at the same time are joined by a line and stand where each began among them, so
// that what waited for what, and what went out at once, is read without comparing the figures of two columns.
import AppKit

/// How long the column's whole width may stand for, in milliseconds.
private let steps = [250.0, 500, 1000, 2000, 5000, 10000, 30000, 60000]
/// How much of the requests end within it. The rest go on past its end: a poll held open for a minute would else leave
/// every other request a dot.
private let within = 0.95

/// When one request ran, and its place among those it ran with.
private struct Ran {
  /// When it began and ended, by the clock.
  let began, ended: Double
  let ms: Double
  let open: Bool
  /// How long after the first of those it ran with it began, whether there are such, and how many ran while it did.
  var after = 0.0, joined = false, others = 0

  init(_ row: MVRow) {
    let span = MVNetworkSpanOf(row)
    began = span.at
    ms = span.ms
    ended = span.at + span.ms
    open = span.open.boolValue
  }
}

extension [Double] {
  /// The least of them that so much of them do not pass.
  fileprivate func most(_ part: Double) -> Double {
    if isEmpty { return 0 }
    return sorted()[Swift.max(0, Int((Double(count) * part).rounded(.up)) - 1)]
  }

  /// How many of them, in their order, `holds` is true of: it is of the first ones alone.
  fileprivate func many(_ holds: (Double) -> Bool) -> Int {
    var low = 0, high = count
    while low < high {
      let middle = (low + high) / 2
      if holds(self[middle]) { low = middle + 1 } else { high = middle }
    }
    return low
  }
}

@objc @implementation extension MVNetworkTimeline {
  private final weak var column: NSTableColumn?
  @nonobjc private final var rows: [MVRow] = []
  private final var inOrder = false
  /// What was worked out of the rows, each by its own; none until a cell asks.
  @nonobjc private final var ran: [ObjectIdentifier: Ran]?
  @nonobjc private final var scale = 0.0

  init(column: NSTableColumn) {
    self.column = column
    super.init()
  }

  func take(_ rows: [MVRow], inOrder: Bool) {
    self.rows = rows
    self.inOrder = inOrder
    ran = nil
  }

  func fill(_ cell: MVNetworkSpanCell, row: MVRow) {
    let all = ran ?? workOut()
    guard let one = all[ObjectIdentifier(row)] else { return }
    let bar = Bar(from: one.after / scale, wide: one.ms / scale, joined: one.joined, open: one.open, ink: row.tint)
    var says = [row.ends ?? ""]
    if one.others == 1 { says.append(MVWord("1 other request ran at the same time")) }
    if one.others > 1 { says.append(MVFormat("%@ other requests ran at the same time", [String(one.others)])) }
    cell.show(bar, says: says.filter { !$0.isEmpty })
  }

  private final func workOut() -> [ObjectIdentifier: Ran] {
    var all = rows.map { Ran($0) }
    let longest = all.map(\.ms).most(within)
    scale = Self.step(longest)
    if inOrder {
      // by the clock, whichever way the list stands
      let order = all.indices.filter { all[$0].began.isFinite }.sorted { all[$0].began < all[$1].began }
      Self.place(&all, order, scale)
      // those that began after others reach further: once more where they need a longer scale
      let needs = Self.step(all.map { $0.after + $0.ms }.most(within))
      if needs > scale {
        scale = needs
        Self.place(&all, order, scale)
      }
      Self.count(&all, order)
    }
    name()
    let made = Dictionary(zip(rows.map { ObjectIdentifier($0) }, all)) { _, last in last }
    ran = made
    return made
  }

  private static func step(_ ms: Double) -> Double { steps.first { $0 >= ms } ?? 60000 }

  /// Each where it began after the first of those it ran with: one that begins as nothing runs, or past the scale's
  /// end, is the first of others.
  private static func place(_ all: inout [Ran], _ order: [Int], _ scale: Double) {
    var first = -Double.infinity, end = -Double.infinity, before: Int?
    for at in order {
      let one = all[at], alone = one.began >= end
      if alone { (first, end) = (one.began, one.began) }
      all[at].after = one.began - first
      all[at].joined = !alone
      if !alone, let before { all[before].joined = true }
      end = min(max(end, one.ended), first + scale)
      before = at
    }
  }

  /// How many others ran while each did: those that began before it ended, but for those that had ended as it began.
  private static func count(_ all: inout [Ran], _ order: [Int]) {
    let begins = order.map { all[$0].began }, ends = order.map { all[$0].ended }.sorted()
    for at in order {
      let one = all[at]
      all[at].others = max(0, begins.many { $0 < one.ended } - ends.many { $0 <= one.began } - 1)
    }
  }

  /// The column's name says how long its width is.
  private final func name() {
    guard let column, let table = column.tableView else { return }
    let long = scale < 1000 ? "\(Int(scale)) ms" : "\(Int(scale / 1000))" + MVWord(" s")
    let title = "\(MVWord("Timeline")) · \(long)"
    if column.title == title { return }
    column.title = title
    MVNetworkNameColumns(table)
  }
}

/// A bar's place in parts of the column's scale, and how it is drawn.
private struct Bar: Equatable {
  var from = 0.0, wide = 0.0
  var joined = false, open = false
  var ink: NSColor?
}

/// The line that joins, and how far from the cell's edge the bars begin and may end.
private let lineWide = 1.5, barsFrom = 7.0, barsLeft = 6.0
/// A bar: how high and round, the least there is of it, and the dots of one that goes on.
private let barHigh = 8.0, barRound = 2.0, barLeast = 3.0, dotWide = 2.0, dotGap = 2.0
/// How much of the quiet ink a bar with no hue has, and the line: a list of them is no wall of ink.
private let barAlpha = 0.8, lineAlpha = 0.45

@objc @implementation extension MVNetworkSpanCell {
  @nonobjc private final var shown = Bar()
  @nonobjc private final var says: [String] = []

  var joined: Bool { shown.joined }
  /// Under way, or past the end of the scale.
  var open: Bool { shown.open || shown.from + shown.wide > 1 }
  override open var ink: NSColor { shown.ink ?? MVQuietColor() }

  var bar: NSRect {
    let scale = MVPaneTextScale(), room = max(0, bounds.width - barsFrom - barsLeft)
    let from = min(shown.from * room, room - barLeast), wide = min(max(shown.wide * room, barLeast), room - from)
    let high = round(barHigh * scale)
    return NSRect(x: barsFrom + from, y: floor((bounds.height - high) / 2), width: wide, height: high)
  }

  @nonobjc fileprivate final func show(_ bar: Bar, says: [String]) {
    let tip = says.joined(separator: " · ")
    if toolTip != tip { toolTip = tip }
    self.says = says
    if bar == shown { return }
    shown = bar
    needsDisplay = true
  }

  override open func draw(_: NSRect) {
    let over = chosenInk
    if joined {
      (over ?? MVQuietColor()).withAlphaComponent(lineAlpha).setFill()
      NSRect(x: 0, y: 0, width: lineWide, height: bounds.height).fill(using: .sourceOver)
    }
    (over ?? shown.ink ?? MVQuietColor().withAlphaComponent(barAlpha)).setFill()
    var box = bar
    if open {
      // two dots for what is not there: its end
      for _ in 0 ..< 2 where box.width > barLeast + dotWide + dotGap {
        let at = box.maxX - dotWide
        NSRect(x: at, y: box.minY, width: dotWide, height: box.height).fill(using: .sourceOver)
        box.size.width -= dotWide + dotGap
      }
    }
    NSBezierPath(roundedRect: box, xRadius: barRound, yRadius: barRound).fill()
  }

  override open func accessibilityValue() -> Any? { says.joined(separator: ", ") }
}
