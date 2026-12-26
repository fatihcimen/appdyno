// The Performance pane's rows: a measure's, the whole width of the pane, and a result's as its list shows it, with when
// it was measured said as it draws.
import AppKit

private let rowHigh = 36.0, rowInset = 10.0, markSize = 15.0, markWide = 20.0, arrowSize = 10.0, plateIn = 2.0

/// Its plate stands off the edges of the card it is a row of, whose corners are rounder than its own.
private final class MeasureButton: MVBarButton {
  override var pointerPlate: NSRect { bounds.insetBy(dx: plateIn, dy: plateIn) }
}

/// One of the measures, by the name the parent takes it by.
@MainActor func perfRowButton(_ name: String, _ target: Any?) -> NSButton {
  // its size is its row's: `NSButton(title:target:action:)` would size it by the system's cell first
  let button = MeasureButton(frame: .zero)
  button.title = ""
  button.target = target as AnyObject?
  button.action = #selector(MVWindow.control)
  button.identifier = .init(name)
  button.setAccessibilityLabel(MVControlTitle(name))
  button.isBordered = false
  button.answersPointer = true
  let mark = MVInk(symbol: MVControlSymbol(name), color: MVAccent(), size: markSize)
  let row = NSStackView(views: [mark, MVText(MVControlTitle(name), .body)])
  row.spacing = 8
  row.translatesAutoresizingMaskIntoConstraints = false
  button.addSubview(row)
  // words on a card alone read as words: what ends them says that they go somewhere
  let arrow = MVInk(symbol: "chevron.right", color: MVQuietColor(), size: arrowSize)
  arrow.translatesAutoresizingMaskIntoConstraints = false
  button.addSubview(arrow)
  NSLayoutConstraint.activate([
    arrow.trailingAnchor.constraint(equalTo: button.trailingAnchor, constant: -rowInset),
    arrow.centerYAnchor.constraint(equalTo: button.centerYAnchor),
    row.trailingAnchor.constraint(lessThanOrEqualTo: arrow.leadingAnchor, constant: -rowInset),
    button.heightAnchor.constraint(equalToConstant: rowHigh),
    mark.widthAnchor.constraint(equalToConstant: markWide),
    row.leadingAnchor.constraint(equalTo: button.leadingAnchor, constant: rowInset),
    row.centerYAnchor.constraint(equalTo: button.centerYAnchor)
  ])
  return button
}

/// Rows that belong together on one card, with a hairline between them.
@MainActor func perfGrouped(_ rows: [NSView]) -> NSView {
  let lines = rows.flatMap { [MVSeparator(), $0] }.dropFirst()
  return MVCardInset(MVPlaceColumn(Array(lines), 0), 2, 0)
}

/// How a result stands. That it ran is no verdict: only what its tool found in it, or that it did not run, gets a mark
/// of its own. A journey the gate judged has one of three: slower, fine, or could not decide; a kept run judged by the
/// ones before it, slower, faster, or could not decide.
private enum Standing {
  case slower, undecided, faster, fine, plain, wrong

  init(_ result: Told) {
    let isPlain = result.flag("ok") == true && result.flag("flagged") != true
    switch result.words("verdict") {
    case "regression": self = .slower
    case "inconclusive": self = .undecided
    case "improvement" where isPlain: self = .faster
    case "pass" where isPlain: self = .fine
    default: self = isPlain ? .plain : .wrong
    }
  }

  var symbol: String {
    switch self {
    case .slower: "arrow.up.circle.fill"
    case .undecided: "questionmark.circle.fill"
    case .faster: "arrow.down.circle.fill"
    case .fine: "checkmark.circle.fill"
    case .plain: "chart.bar"
    case .wrong: "exclamationmark.triangle.fill"
    }
  }

  @MainActor var tint: NSColor {
    switch self {
    case .slower: MVRed()
    case .undecided, .wrong: MVMarkAmber()
    case .faster, .fine: MVGreen()
    case .plain: MVHue(0)
    }
  }
}

/// A measure's result as the parent tells it.
struct PerfResult {
  /// Its name as the parent says it.
  let title: String
  /// One the Mac keeps with every other run.
  let isKept: Bool
  /// One more go could decide it.
  let isAgain: Bool
  /// A person stopped it: it measured nothing.
  let isStopped: Bool
  /// What a refusal says to do next.
  let hint: String?
  private let standing: Standing
  private let isOk: Bool
  private let value, detail, why: String?
  /// When it was measured, in ms since 1970: a kept run's as the hub says it, one of this session's as it came.
  private let measured, came: Double?

  init(_ told: Told, came: Date? = nil) {
    title = told.words("title") ?? ""
    isOk = told.flag("ok") == true
    isKept = isOk && told.flag("kept") == true
    isAgain = told.flag("again") == true
    isStopped = told.flag("stopped") == true
    hint = told.words("hint")
    standing = Standing(told)
    value = told.words("value")
    detail = told.words("detail")
    why = told.words("why")
    measured = told.number("at")
    self.came = came.map { $0.timeIntervalSince1970 * 1000 }
  }

  var at: Double { measured ?? came ?? 0 }
  var isSlower: Bool { standing == .slower }

  @MainActor var row: MVRow {
    let row = MVRow()
    // its name and its value said in the Mac's language, each on its own: joined first, the two had no row
    row.title = [MVWord(title), value.map(MVSentence)].compactMap { $0 }.joined(separator: "  ")
    row.detail = says
    // read whole: a cut would leave a refusal's reason unread, or how many samples a number is of and what stood behind
    // it
    row.wraps = true
    // what to keep in mind of the number, in the Mac's language: a kept run's line keeps the measure's caution
    row.help = why.map(MVFindingWords)
    row.symbol = standing.symbol
    row.tint = standing.tint
    return row
  }

  /// A refusal names the app in front as it is, and whole: a launcher's id was cut in its middle. What was measured
  /// says the hub's own words, its runs and what stands behind the number, joined: no name is in it. Then a kept run's
  /// when.
  var says: String {
    let words = detail.map { isOk ? MVWord($0) : MVSentence($0) }
    return [words, measured.map(Self.ago)].compactMap { $0 }.joined(separator: " · ")
  }

  private struct Unit {
    let long: Double
    let one, many: String
  }

  private static let units = [
    Unit(long: 1e3, one: "1 second ago", many: "%@ seconds ago"),
    Unit(long: 60e3, one: "1 minute ago", many: "%@ minutes ago"),
    Unit(long: 3600e3, one: "1 hour ago", many: "%@ hours ago"),
    Unit(long: 86_400e3, one: "1 day ago", many: "%@ days ago")
  ]

  /// How long ago, as a person says it, of a time in ms since 1970: said as the row draws, so that it moves on.
  private static func ago(_ at: Double) -> String {
    let gone = Date().timeIntervalSince1970 * 1000 - at
    guard let unit = units.last(where: { gone >= $0.long }) ?? units.first else { return "" }
    let count = max(Int(exactly: (gone / unit.long).rounded()) ?? 1, 1)
    return count == 1 ? MVWord(unit.one) : MVFormat(unit.many, [String(count)])
  }
}
