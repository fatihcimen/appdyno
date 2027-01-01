// Everything that happened on a device in one list, the newest first: an AI client's steps, a person's own touches, the
// requests, the log's warnings and errors, and the crashes, as the timeline under the device has them. What is chosen
// here is looked at there, and the other way round, so that the two are one thing seen two ways.
import AppKit

/// What of it a person sees.
enum EventKind: Int, CaseIterable {
  case all, problems, client, you, network, logs

  var title: String { ["All", "Problems", "AI Client", "You", "Network", "Logs"][rawValue] }

  func holds(_ event: TimelineEvent) -> Bool {
    switch self {
    case .all: true
    case .problems: event.isProblem
    case .client: event.kind == .agent
    case .you: event.kind == .you
    case .network: event.kind == .request
    case .logs: event.lane == .logs
    }
  }

  /// What stands in the list's place while none of it has come, and what would bring some.
  var nothing: (title: String, words: String) {
    switch self {
    case .client:
      ("Nothing yet", "Ask an AI client to use this device. Each thing it does is listed here, newest first.")
    case .all:
      (
        "Nothing yet",
        "Use this device here, or ask an AI client to. Each thing that happens is listed here, newest first."
      )
    case .problems: ("No problems", "A step that fails, a request that ends in an error and a crash are listed here.")
    case .you: ("Nothing yet", "Tap, type or swipe on the device. Each thing you do is listed here, newest first.")
    case .network: ("No requests", "Start a capture in Network. Each request the app makes then is listed here.")
    case .logs: ("No warnings", "The log's warnings and errors, and each crash, are listed here.")
    }
  }
}

extension TimelineEvent {
  /// Its mark in a list: whose it is or what it is by its shape, and how it went by its colour.
  @MainActor var mark: NSImage? {
    let (symbol, ink): (String, NSColor) =
      switch kind {
      case .agent: ("sparkles", MVAgent())
      case .you: ("hand.tap", MVInkColor())
      case .request: ("network", MVQuietColor())
      case .warning, .fault: ("exclamationmark.triangle", MVOrange())
      case .crash: ("xmark.octagon.fill", MVRed())
      }
    return MVSymbol(symbol, isProblem ? MVRed() : ink, 13, .regular)
  }

  /// Under its title: why it failed, else whose it was and how long it took, or how it was answered.
  var line: String {
    switch kind {
    case .agent: detail.isEmpty ? [client ?? MVWord("An AI client"), timelineTook(ms)].joined(separator: " · ") : detail
    case .you: MVWord("In this window")
    case .request: detail.isEmpty ? MVWord("Waiting for an answer") : detail
    case .warning: MVWord("Warning")
    case .fault: MVWord("Error")
    case .crash: detail
    }
  }

  /// As Copy puts it on the pasteboard, and a screen reader reads it.
  var told: String { [title, line, clockWords(at)].filter { !$0.isEmpty }.joined(separator: " · ") }
}

/// The list itself: one row an event, told only what changed.
@MainActor final class EventList {
  let outline = MVOutline()
  var kind = EventKind.all
  /// A person chose one, by a click or a key.
  var onChoose: ((TimelineEvent?) -> Void)?
  /// Newest first, as its rows stand.
  private var listed: [TimelineEvent] = []
  private var byKey: [String: TimelineEvent] = [:]
  /// More than this come or go at once, and the list is told again.
  private static let few = 64

  init() {
    outline.inColumn = true
    outline.plain = true
    outline.rowHeight = activityRowHeight()
    outline.setAccessibilityLabel(MVWord("What happened on this device"))
    outline.setContentHuggingPriority(.init(1), for: .vertical)
    outline.viewFor = { [weak self] row in self?.cell(for: row) ?? NSView() }
    outline.onSelect = { [weak self] row in self?.onChoose?(row.flatMap { self?.byKey[$0.key] }) }
  }

  var isEmpty: Bool { listed.isEmpty }
  var chosen: TimelineEvent? { outline.selected.flatMap { byKey[$0.key] } }

  func event(at row: Int) -> TimelineEvent? {
    let view = outline.outlineView
    guard row >= 0, row < view.numberOfRows else { return nil }
    return (view.item(atRow: row) as? MVOutlineRow).flatMap { byKey[$0.key] }
  }

  /// The events as the timeline has them, oldest first.
  func list(_ events: [TimelineEvent]) {
    let now = Array(events.lazy.filter(kind.holds).reversed())
    let moved = now.map(\.key).difference(from: listed.map(\.key))
    let was = byKey
    byKey = Dictionary(now.map { ($0.key, $0) }) { $1 }
    listed = now
    outline.keepPlace {
      if moved.count > Self.few || was.isEmpty {
        outline.rows = now.map(row)
        return
      }
      let gone: [String] = moved.removals.map { change in
        if case let .remove(_, key, _) = change { key } else { "" }
      }
      if !gone.isEmpty { outline.removeRowsKeyed(gone) }
      let came = IndexSet(moved.insertions.map { change in if case let .insert(at, _, _) = change { at } else { 0 } })
      if !came.isEmpty { outline.insertRows(came.map { row(now[$0]) }, at: came, under: nil) }
      // a request answered since it was listed, and a call whose app was named
      for event in now where was[event.key].map({ $0 != event }) == true {
        guard let row = outline.rowKeyed(event.key) else { continue }
        (row.title, row.detail) = (event.title, event.line)
        outline.reloadRowKeyed(event.key)
      }
    }
  }

  /// The one looked at on the timeline, chosen here with no word of it back.
  func mark(_ key: String?) {
    if outline.selected?.key != key { outline.selectKey(key.flatMap { byKey[$0] == nil ? nil : $0 }) }
  }

  private func row(_ event: TimelineEvent) -> MVOutlineRow {
    let row = MVOutlineRow(keyed: event.key, title: event.title, detail: event.line, symbol: nil)
    row.content = true
    return row
  }

  private func cell(for row: MVOutlineRow) -> NSView? {
    guard let event = byKey[row.key] else { return nil }
    let view = outline.outlineView
    let cell = view.makeView(withIdentifier: .init("activityRow"), owner: nil) as? MVActivityCell ?? MVActivityCell()
    cell.onPress = nil
    cell.showTitle(event.title, line: event.line, end: clockWords(event.at), mark: event.mark, heading: false)
    cell.says = event.told
    return cell
  }

  func sized() {
    outline.rowHeight = activityRowHeight()
    outline.redrawRows()
  }
}

extension MVOutline {
  /// Each row in sight drawn again, as the size of its words changes.
  final func redrawRows() {
    outlineView.enumerateAvailableRowViews { row, _ in
      for cell in row.subviews { cell.needsDisplay = true }
    }
  }

  final func key(at row: Int) -> String? {
    row >= 0 && row < outlineView.numberOfRows ? (outlineView.item(atRow: row) as? MVOutlineRow)?.key : nil
  }

  /// Rows told anew with the row at the top of a list scrolled down still there: what comes stands above it, and would
  /// push what a person reads away.
  final func keepPlace(_ tell: () -> Void) {
    let view = outlineView, seen = view.visibleRect
    let top = seen.minY > 0 ? view.row(at: NSPoint(x: seen.midX, y: seen.minY + 1)) : -1
    let kept = key(at: top), into = kept == nil ? 0 : seen.minY - view.rect(ofRow: top).minY
    tell()
    guard let kept else { return }
    // what came stands above it: it is at the row it was or after
    let rows = view.numberOfRows
    guard let at = (0..<rows).lazy.map({ (top + $0) % rows }).first(where: { key(at: $0) == kept }) else { return }
    view.scroll(NSPoint(x: 0, y: view.rect(ofRow: at).minY + into))
  }
}

@objc(Events) @implementation extension MVActivityPane {
  /// An AI client's own work is listed by its runs, which open to each step; the rest by time alone.
  final var showsRuns: Bool { timeline == nil || events.kind == .client }

  func showClient() { show(.client) }
  func showProblems() { show(.problems) }
  func showAll() { show(.all) }
  var eventList: MVOutline { events.outline }
  func chooseRow(_ row: Int) { eventList.outlineView.selectRowIndexes([row], byExtendingSelection: false) }

  @nonobjc final func show(_ kind: EventKind) {
    kinds.selectItem(at: kind.rawValue)
    kindChosen()
  }

  /// The choice beside the search, as wide as what it says.
  final func setUpKinds() {
    for kind in EventKind.allCases { kinds.addItem(withTitle: MVWord(kind.title)) }
    kinds.identifier = .init("eventKind")
    kinds.toolTip = MVWord("What is listed")
    kinds.setAccessibilityLabel(kinds.toolTip)
    kinds.target = self
    kinds.action = #selector(kindChosen)
    kinds.setContentHuggingPriority(.required, for: .horizontal)
    events.onChoose = { [weak self] event in
      guard let self else { return }
      timeline?.choose(event?.key)
      showState()
    }
    events.outline.outlineView.target = self
    events.outline.outlineView.doubleAction = #selector(openRequest)
  }

  @objc private final func kindChosen() {
    events.kind = EventKind(rawValue: kinds.indexOfSelectedItem) ?? .all
    isStale = true
    search.stringValue = ""
    searched()
    listEvents()
  }

  /// The timeline this pane lists: each thing told there is listed here, a few times a second at most.
  final func follow() {
    timeline?.onTold = { [weak self] in self?.eventsCame() }
    timeline?.onLooked = { [weak self] in self?.looked() }
    isStale = true
    listEvents()
  }

  private final func eventsCame() {
    isStale = true
    if isListing { return }
    isListing = true
    DispatchQueue.main.asyncAfter(deadline: .now() + (events.isEmpty ? 0 : 0.2)) { [weak self] in
      self?.isListing = false
      self?.listEvents()
    }
  }

  private final func looked() {
    if showsRuns { return }
    events.mark(timeline?.chosen)
    showState()
  }

  /// Listed while a person sees it alone: what came meanwhile is listed as the pane is shown again.
  final func listEvents() {
    guard isStale, let timeline, window != nil, !isHiddenOrHasHiddenAncestor else {
      showState()
      return
    }
    isStale = false
    if !showsRuns {
      events.list(timeline.told)
      events.mark(timeline.chosen)
    }
    showState()
  }

  /// The request of the row chosen, or of the one a menu opened on.
  @objc final func openRequest(_ sender: Any?) {
    let event = events.event(at: row(for: sender as? NSMenuItem))
    if let number = event?.request { timeline?.onRequest?(number) }
  }

  /// Esc, with the list at the keyboard: the device as it is now.
  override open func cancelOperation(_ sender: Any?) {
    if !showsRuns, events.chosen != nil {
      timeline?.goLive()
    } else {
      nextResponder?.tryToPerform(#selector(cancelOperation), with: sender)
    }
  }

  /// How many are listed, and how many of them failed.
  final var eventsSaid: String {
    guard let timeline, timeline.events > 0 else { return "" }
    let many = Int(timeline.events), failed = Int(timeline.problems)
    let all = many == 1 ? MVWord("1 event") : MVFormat("%@ events", [MVCount(UInt(many))])
    if failed == 0 { return all }
    return "\(all) · \(MVFormat(failed == 1 ? "%@ problem" : "%@ problems", [MVCount(UInt(failed))]))"
  }
}
