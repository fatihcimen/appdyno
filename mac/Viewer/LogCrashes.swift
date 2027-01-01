// The Logs pane's Crashes: the app's crash reports as `crashes` gives them, one open to its text, and where the whole
// of it is on this Mac.
import AppKit

/// A report as the parent tells it: its reason, when, the head of it, and the files that hold it whole.
struct CrashReport {
  let reason, at, detail, file, symbolicated: String?

  init?(_ told: Any) {
    guard let told = told as? NSDictionary else { return nil }
    let one = Told(told)
    (reason, at, detail) = (one.words("reason"), one.words("at"), one.words("detail"))
    (file, symbolicated) = (one.words("file"), one.words("symbolicated"))
  }

  /// What `crashes` says of it, and where the whole of it is.
  var text: String {
    let whole = file.map { MVFormat("The whole report: %@", [$0]) }
    let named = symbolicated.map { MVFormat("Named by its symbols: %@", [$0]) }
    return [reason, at, detail, whole, named].compactMap { $0 }.joined(separator: "\n\n")
  }

  func row(key: String) -> MVRow {
    let row = MVRow()
    row.title = reason ?? ""
    row.detail = at ?? ""
    row.symbol = "exclamationmark.octagon"
    row.tint = MVRed()
    row.key = key
    return row
  }
}

/// The reports listed, over the text of the one chosen.
@MainActor final class LogCrashes {
  let list = MVList(), report: NSTextView, view: NSStackView
  let note = MVPaneNote("")
  private let card: NSView
  /// In the list's place while the app has none.
  private let none = MVEmptyState(name: "crashNone", symbol: "exclamationmark.octagon", acts: [], inPane: true)
  private let room: NSView
  private var reports: [CrashReport] = []

  init() {
    note.maximumNumberOfLines = 0
    MVHoldContent(note)
    list.inColumn = true
    list.setAccessibilityLabel(MVWord("Crash reports"))
    list.heightAnchor.constraint(equalToConstant: 150).isActive = true
    let read = readText("crashText", "The crash report")
    report = read.text
    card = read.card
    room = none.room()
    view = MVPaneStack([note, list, card, room], 8)
    card.setContentHuggingPriority(.init(1), for: .vertical)
    none.sayWhole(MVWord("No crash reports of this app."))
    list.onSelect = { [weak self] row in self?.open(row?.key) }
    _ = show([:])
  }

  /// The parent's `crashes`, listed: how many there are.
  func show(_ message: [AnyHashable: Any]) -> Int {
    reports = (message["reports"] as? NSArray ?? []).compactMap(CrashReport.init)
    list.rows = reports.enumerated().map { $1.row(key: String($0)) }
    // what of the reports is not here, over them, or under the title where none is
    let lines = (message["note"] as? String ?? "").components(separatedBy: "\n")
    let said = lines.map { MVSentence($0) }.joined(separator: "\n"), isNone = reports.isEmpty
    note.stringValue = isNone ? "" : said
    note.isHidden = note.stringValue.isEmpty
    for part in [list, card] { part.isHidden = isNone }
    room.isHidden = !isNone
    if isNone { none.say(none.title.stringValue, words: MVCapitalized(said)) }
    // the same reports read again keep their row chosen, and it is the one that stands open
    open(list.selected?.key)
    return reports.count
  }

  /// The first opens to its text, where none is open.
  func openFirst() { if list.selected == nil, let first = list.rows.first { list.selectKey(first.key) } }

  private func open(_ key: String?) {
    let at = key.flatMap(Int.init) ?? -1
    report.string = reports.indices.contains(at) ? reports[at].text : ""
    report.textColor = MVInkColor()
  }
}
