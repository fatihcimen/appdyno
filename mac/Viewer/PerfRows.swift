// The Performance pane's rows: a measure's, the whole width of the pane, and a result's as its list shows it, with when
// it was measured said as it draws.
import AppKit

private let rowHigh = 36.0, rowInset = 10.0, markSize = 15.0, markWide = 20.0, arrowSize = 10.0, plateIn = 2.0

/// Its plate stands off the edges of the card it is a row of, whose corners are rounder than its own.
private final class MeasureButton: MVBarButton {
  override var pointerPlate: NSRect { bounds.insetBy(dx: plateIn, dy: plateIn) }
}

/// One of the measures, by the name the parent takes it by: its row, and what in it is pressed.
struct PerfMeasure {
  let row: NSView
  let button: NSButton

  /// A journey asks for its file first, so its whole row goes there; any other begins at once, by a button that says
  /// so.
  @MainActor init(_ name: String, _ target: Any?) {
    if name == "journey" {
      button = perfRowButton(name, target)
      row = button
      return
    }
    button = MVPlaceButton("Measure Now", name, target ?? NSNull(), #selector(MVWindow.control))
    // named whole where it is met apart from its row, as VoiceOver meets it
    button.setAccessibilityLabel(MVControlTitle(name))
    row = NSView()
    for part in [perfRowWords(name, measured(name)), button] {
      part.translatesAutoresizingMaskIntoConstraints = false
      row.addSubview(part)
      part.centerYAnchor.constraint(equalTo: row.centerYAnchor).isActive = true
    }
    NSLayoutConstraint.activate([
      row.heightAnchor.constraint(equalToConstant: rowHigh),
      row.subviews[0].leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: rowInset),
      row.subviews[0].trailingAnchor.constraint(lessThanOrEqualTo: button.leadingAnchor, constant: -rowInset),
      button.trailingAnchor.constraint(equalTo: row.trailingAnchor, constant: -plateIn * 3)
    ])
  }
}

/// What a measure measures, as Tests names it: its button beside it says that it is measured.
private func measured(_ name: String) -> String { MVWord(name == "measureScroll" ? "Scrolling" : "Launch Time") }

/// A measure's symbol and its words.
@MainActor private func perfRowWords(_ name: String, _ words: String) -> NSView {
  let mark = MVInk(symbol: MVControlSymbol(name), color: MVAccent(), size: markSize)
  mark.widthAnchor.constraint(equalToConstant: markWide).isActive = true
  let row = NSStackView(views: [mark, MVText(words, .body)])
  row.spacing = 8
  row.translatesAutoresizingMaskIntoConstraints = false
  return row
}

/// A row that is pressed whole, and goes somewhere.
@MainActor private func perfRowButton(_ name: String, _ target: Any?) -> NSButton {
  // its size is its row's: `NSButton(title:target:action:)` would size it by the system's cell first
  let button = MeasureButton(frame: .zero)
  button.title = ""
  button.target = target as AnyObject?
  button.action = #selector(MVWindow.control)
  button.identifier = .init(name)
  button.setAccessibilityLabel(MVControlTitle(name))
  button.isBordered = false
  button.answersPointer = true
  let row = perfRowWords(name, MVControlTitle(name))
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

/// A part the pane shows only at times, in its column under another. It is made, hidden, in a pass after the one that
/// first shows the pane, or at once where it is wanted before that: made with the pane, three of them took a sixth of
/// the time the pane stood in.
@MainActor final class PerfPart {
  private let column: NSStackView, above: NSView?, gap: Double?, make: () -> NSView
  private var made: NSView?

  init(in column: NSStackView, under above: NSView?, gap: Double?, _ make: @escaping () -> NSView) {
    self.column = column
    self.above = above
    self.gap = gap
    self.make = make
  }

  var view: NSView {
    if let made { return made }
    let view = make(), place = column.arrangedSubviews.firstIndex { $0 == above } ?? -1
    made = view
    view.isHidden = true
    column.insertArrangedSubview(view, at: place + 1)
    view.widthAnchor.constraint(equalTo: column.widthAnchor).isActive = true
    if let gap { column.setCustomSpacing(gap, after: view) }
    return view
  }

  var isHidden: Bool {
    get { made?.isHidden ?? true }
    set { if made != nil || !newValue { view.isHidden = newValue } }
  }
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
  /// As a person who does not see it hears it: what it came to, then of how many runs.
  @MainActor var spoken: String { [row.title, says].filter { !$0.isEmpty }.joined(separator: ". ") }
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
    row.help = why.map { why in
      why.components(separatedBy: "\n").map(MVFindingWords).joined(separator: "\n")
    }
    row.symbol = standing.symbol
    row.tint = standing.tint
    return row
  }

  /// A refusal names the app in front as it is, and whole: a launcher's id was cut in its middle. What was measured
  /// says the hub's own words, its runs and what stands behind the number, joined: no name is in it. Then a kept run's
  /// when.
  var says: String {
    let words = detail.map { isOk ? MVWord($0) : MVSentence($0) }
    return [words, measured.map(saidAgo)].compactMap { $0 }.joined(separator: " · ")
  }
}
