// What happened on a device, as a person would tell it: all of it by time (`ActivityEvents`), or an AI client's work
// alone, runs of it in an outline, each a row that opens to what
// was done, newest first, the newest open. Calls close together by one client are one run. What the device kept before
// stands as the pane opens; a search finds a call among thousands, Copy takes a run or a call, and the keyboard and a
// screen reader reach each row.
import AppKit

private let mostKept = 5000, madeHere = 64
private let pauseMs = 20000.0
private let nothing = "clock.arrow.circlepath"

/// What the parent told, read on another thread: nothing changes it once it came.
private struct ToldCalls: @unchecked Sendable {
  let list: NSArray
  var calls: [ActivityCall] { list.compactMap { ($0 as? NSDictionary).map { ActivityCall(Told($0)) } } }
}

/// One queue, so that tellings are listed in the order they came.
private let saying = DispatchQueue(label: "activity", qos: .userInitiated)

/// What a row of the outline stands for.
private enum ActivityItem {
  case call(ActivityCall), run(ActivityRun)

  @MainActor var text: String {
    switch self {
    case let .call(call): call.text
    case let .run(run): run.text
    }
  }
}

@objc @implementation extension MVActivityPane {
  // no Refresh: its calls are listed as they come
  let head = MVPaneHead(saying: "", refresh: nil, target: nil, action: nil)
  lazy var column = MVPaneFrame(
    in: self, segments: nil, head: head, narrows: [search, kinds], shows: [outline, events.outline, room],
    adds: [request], acts: [record])
  /// What the device's timeline holds, where the pane stands beside one.
  weak var timeline: MVTimeline? { didSet { if timeline !== oldValue { follow() } } }
  @nonobjc final let events = EventList()
  final let kinds: NSPopUpButton = ChosenChoice()
  /// More came than is listed, and a pass that lists it is due.
  final var isStale = false
  final var isListing = false
  lazy final var request = MVPlaceButton("Open Request", "eventRequest", self, #selector(openRequest))
  /// Oldest first.
  @nonobjc private final var runs: [ActivityRun] = []
  final var hasCalls: Bool { !runs.isEmpty }
  final var count: Int { runs.reduce(0) { $0 + $1.calls.count } }
  /// The device's apps by their ids, as the Apps pane is told them: a call names an app by its name.
  private final var names: [String: String] = [:]
  @nonobjc private final var items: [String: ActivityItem] = [:]
  /// What changed since the list was last told: the calls taken, the runs they went to or the oldest went from, and the
  /// keys of what went.
  private final var fresh: Set<String> = []
  @nonobjc private final var touched: [ActivityRun] = []
  private final var gone: [String] = []
  /// The newest run as the list last showed it, and that run again while it stands open because the pane opened it: it
  /// closes as a newer one comes, unless a person closed it and opened it again, or has a row of it chosen.
  private final var newest: String?
  private final var opened: String?
  /// How many calls the pane has taken: each is known by its number among them.
  private final var taken = 0
  @objc(_search) lazy final var search = MVPaneFilter(
    "activitySearch", "Search the events", self, #selector(searched))
  @objc(_outline) private final let outline = MVOutline()
  /// In the list's place while no call is in it, and the room it stands in.
  @objc(_none) private final let none = MVEmptyState(name: "activityNone", symbol: nothing, acts: [], inPane: true)
  private lazy final var room = none.room()
  /// Calls whose words are being made off the main thread, and a pass that lists them is due.
  private final var making = 0
  private final var isDue = false

  /// Record Flow, and while it records its time, counted each second it shows.
  lazy final var record = MVPlaceButton("Record Flow", "recordFlow", self, #selector(recordFlow))
  @nonobjc final var recording = ActivityRecording(Told(nil))
  final var tick: Timer?

  override init(frame: NSRect) {
    super.init(frame: frame)
    outline.inColumn = true
    outline.rowHeight = activityRowHeight()
    NotificationCenter.default.addObserver(
      self, selector: #selector(sizeChosen), name: .MVPaneFontsChanged, object: nil)
    outline.setAccessibilityLabel(MVWord("AI Client"))
    outline.viewFor = { [weak self] row in self?.cell(for: row) ?? NSView() }
    let menu = NSMenu()
    menu.delegate = self
    (outline.outlineView.menu, events.outline.outlineView.menu) = (menu, menu)
    outline.setContentHuggingPriority(.init(1), for: .vertical)
    setUpKinds()
    // its time ticks in place
    column.head.line.font = .monospacedDigitSystemFont(ofSize: column.head.line.font?.pointSize ?? 0, weight: .regular)
    showRecording([:])
    listAll()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  /// Calls the parent told, oldest first: the first telling holds what the device kept before. Many are said off the
  /// main thread, as two thousand of them said here held it; a few are said here, in the pass they came in.
  func add(_ message: [AnyHashable: Any]) {
    let told = ToldCalls(list: message["calls"] as? NSArray ?? [])
    if told.list.count <= madeHere, making == 0 {
      take(told.calls)
      return
    }
    making += 1
    // held by neither block: a pane let go of meanwhile must not go on the queue's thread
    saying.async { [weak self] in
      let calls = told.calls
      DispatchQueue.main.async { [weak self] in
        guard let self else { return }
        making -= 1
        take(calls)
      }
    }
  }

  @nonobjc private final func take(_ calls: [ActivityCall]) {
    for var call in calls {
      taken += 1
      call.key = String(taken)
      if !names.isEmpty { call.name(names) }
      join(call)
    }
    trim()
    if isDue { return }
    // the calls of a pass are listed once, after it: many at once by telling the list again, a few each where it goes
    isDue = true
    DispatchQueue.main.async { [self] in
      isDue = false
      if fresh.count > madeHere { listAll() } else { listFresh() }
    }
  }

  /// A call to its run: the newest, or a run of its own where it comes a pause after that one ended, or from another
  /// client.
  @nonobjc private final func join(_ call: ActivityCall) {
    if let last = runs.last, last.takes(call, within: pauseMs) {
      last.add(call)
      touch(last)
    } else {
      let run = ActivityRun(call)
      runs.append(run)
      touch(run)
    }
    fresh.insert(call.key)
  }

  @nonobjc private final func touch(_ run: ActivityRun) {
    if touched.last !== run, !touched.contains(where: { $0 === run }) { touched.append(run) }
  }

  /// A session of hours keeps its newest calls: the oldest go, and a run left with none goes with them.
  private final func trim() {
    var over = count - mostKept
    while over > 0, let oldest = runs.first {
      let old = oldest.dropOldest(over)
      gone += old
      over -= old.count
      touch(oldest)
      if !oldest.calls.isEmpty { return }
      gone.append(oldest.key)
      runs.removeFirst()
    }
  }

  @objc(searched) final func searched() {
    shownList.filter = search.stringValue.trimmingCharacters(in: .whitespaces)
    showState()
  }

  /// The runs on the outline's rows, newest first, each over its calls, newest first: a search finds a call by its
  /// title or its line, and a run whole by its client. All told again, as at first and as the device names its apps.
  private final func listAll() {
    (fresh, touched, gone) = ([], [], [])
    items = [:]
    items.reserveCapacity(count + runs.count)
    let rows = runs.reversed().map { run in heading(of: run, over: run.calls.reversed().map(row)) }
    outline.keepPlace {
      outline.rows = rows
      openNewest()
    }
    showState()
  }

  /// What came since the list was told, each where it goes, and what went taken off: no row told again, as telling all
  /// 5,000 again for one call took the most of a frame.
  private final func listFresh() {
    let (came, runs, old) = (fresh, touched, gone)
    (fresh, touched, gone) = ([], [], [])
    outline.keepPlace {
      if !old.isEmpty { outline.removeRowsKeyed(old) }
      for key in old { items[key] = nil }
      for run in runs where !run.calls.isEmpty { put(run, fresh: came) }
      openNewest()
    }
    showState()
  }

  /// A run's calls new to the list, newest first: a run new to it at the top with them; else over its others, its
  /// heading's count and times said again.
  @nonobjc private final func put(_ run: ActivityRun, fresh: Set<String>) {
    let rows = run.calls.reversed().prefix { fresh.contains($0.key) }.map(row)
    guard let heading = run.row else {
      outline.insertRows([self.heading(of: run, over: rows)], at: [0], under: nil)
      return
    }
    if !rows.isEmpty { outline.insertRows(rows, at: IndexSet(rows.indices), under: run.key) }
    heading.detail = run.line
    outline.reloadRowKeyed(run.key)
  }

  @nonobjc private final func row(of call: ActivityCall) -> MVOutlineRow {
    items[call.key] = .call(call)
    return MVOutlineRow(keyed: call.key, title: call.title, detail: call.line, symbol: nil)
  }

  @nonobjc private final func heading(of run: ActivityRun, over calls: [MVOutlineRow]) -> MVOutlineRow {
    items[run.key] = .run(run)
    let row = MVOutlineRow(keyed: run.key, title: run.title, detail: run.line, symbol: nil)
    row.children = calls
    run.row = row
    return row
  }

  /// The newest run opens as it comes, and the one that stood open before it, if the pane opened it, closes: unless a
  /// row of it is chosen, or a person closed it and opened it again, which makes it theirs. Each by its triangle, as a
  /// person opens it; under a search, where every row stands open, by what stands open after it.
  private final func openNewest() {
    let last = runs.last
    var open = outline.expanded
    if let opened, !open.contains(opened) { self.opened = nil }
    if last?.key == newest { return }
    let closing = opened.flatMap(run).flatMap { isChosen(in: $0) ? nil : $0.row }
    let opening = last.flatMap { open.contains($0.key) ? nil : $0.row }
    newest = last?.key
    opened = opening?.key
    if outline.filter?.isEmpty != false {
      if let closing { outline.outlineView.collapseItem(closing) }
      if let opening { outline.outlineView.expandItem(opening) }
      return
    }
    if let closing { open.remove(closing.key) }
    if let opening { open.insert(opening.key) }
    if closing != nil || opening != nil { outline.expanded = open }
  }

  @nonobjc private final func run(_ key: String) -> ActivityRun? {
    if case let .run(run) = items[key] { run } else { nil }
  }

  @nonobjc private final func isChosen(in run: ActivityRun) -> Bool {
    guard let chosen = outline.selected?.key else { return false }
    return chosen == run.key || run.calls.contains { $0.key == chosen }
  }

  /// The text's size a person chose: each row as tall as its lines then, and drawn again at once.
  private func sizeChosen() {
    outline.rowHeight = activityRowHeight()
    outline.redrawRows()
    events.sized()
  }

  final func showState() {
    let isRuns = showsRuns
    let isAny = isRuns ? !runs.isEmpty : !events.isEmpty, isShown = shownList.shown > 0
    // what narrows an empty list is there only to choose another
    column.hasNarrows = isAny || timeline != nil && events.kind != .all
    search.isHidden = !isAny
    kinds.isHidden = timeline == nil
    request.isHidden = isRuns || events.chosen?.request == nil
    sayState()
    outline.isHidden = !isRuns || !isShown
    events.outline.isHidden = isRuns || !isShown
    room.isHidden = isShown
    if isShown { return }
    none.mark(isAny ? "magnifyingglass" : nothing, color: MVQuietColor())
    if isAny {
      none.say(MVFormat(isRuns ? "No call matches “%@”" : "Nothing matches “%@”", [search.stringValue]), words: "")
    } else if timeline == nil {
      let how = MVWord("Ask an AI client to use this device. Each thing it does is listed here, newest first.")
      none.say(MVWord("Nothing yet"), words: how)
    } else {
      let (title, words) = events.kind.nothing
      none.say(MVWord(title), words: MVWord(words))
    }
  }

  /// A row as it is drawn: a call, its mark where it failed; or the heading of a run, which a screen reader presses to
  /// open or close it, as the triangle does.
  private final func cell(for row: MVOutlineRow) -> NSView? {
    let view = outline.outlineView
    guard let item = items[row.key] else { return nil }
    let cell = view.makeView(withIdentifier: .init("activityRow"), owner: nil) as? MVActivityCell ?? MVActivityCell()
    cell.onPress = nil
    switch item {
    case let .call(call):
      let mark = call.isFailed ? MVSymbol("xmark.octagon.fill", MVRed(), 13, .regular) : nil
      cell.showTitle(call.title, line: call.line, end: nil, mark: mark, heading: false)
      cell.says = call.says
    case let .run(run):
      let (title, line, count) = (run.title, run.line, run.count)
      cell.showTitle(title, line: line, end: count, mark: nil, heading: true)
      cell.says = [title, count, line].joined(separator: ", ")
      cell.onPress = { [weak cell, weak view] in
        guard let cell, let view, let item = view.item(atRow: view.row(for: cell)) else { return }
        if view.isItemExpanded(item) { view.collapseItem(item) } else { view.expandItem(item) }
      }
    }
    return cell
  }

  /// The row an item is for: the one its menu opened on, or in the menu bar the one chosen.
  final func row(for item: NSMenuItem?) -> Int {
    let view = shownList.outlineView, isOwn = item?.menu == view.menu && view.clickedRow >= 0
    return isOwn ? view.clickedRow : view.selectedRow
  }

  /// What Copy is called on a row, and what it copies.
  @nonobjc private final func copied(at row: Int) -> (title: String, text: String)? {
    if !showsRuns { return events.event(at: row).map { ("Copy Event", $0.told) } }
    return outline.key(at: row).flatMap { items[$0] }.map { item in
      if case .run = item { ("Copy Run", item.text) } else { ("Copy Call", item.text) }
    }
  }

  final func canCopy(for item: NSMenuItem) -> Bool { copied(at: row(for: item)) != nil }

  /// What Copy is called on the row its menu opens on.
  final var copyTitle: String? { copied(at: shownList.outlineView.clickedRow).map { MVWord($0.title) } }

  /// A run with its calls, a call or an event, as its rows say them, to paste in a note or a report.
  @objc(copy:) final func copyTold(_ sender: Any?) {
    guard let told = copied(at: row(for: sender as? NSMenuItem)) else { return }
    MVCopyText(told.text, MVPlaceBoard())
    _ = MVToast(self, MVWord("Copied"), nil, nil)
  }

  override open func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    keepTime()
    listEvents()
  }

  override open func viewDidUnhide() {
    super.viewDidUnhide()
    listEvents()
  }

  private final var shownList: MVOutline { showsRuns ? outline : events.outline }
  func lines() -> UInt { shownList.shown }

  func firstLinePoint() -> NSPoint {
    let view = outline.outlineView
    let triangle = view.numberOfRows > 0 ? view.frameOfOutlineCell(atRow: 0) : .zero
    return view.convert(NSPoint(x: triangle.midX, y: triangle.midY), to: nil)
  }

  func firstLine() -> String { seen(0)?.components(separatedBy: "\n").first ?? "" }

  final func seen(_ row: Int) -> String? {
    let view = shownList.outlineView
    if row >= view.numberOfRows { return nil }
    return (view.view(atColumn: 0, row: row, makeIfNecessary: true) as? MVActivityCell)?.shownWords
  }

  final var rowsSeenNow: [String] { (0..<shownList.outlineView.numberOfRows).compactMap(seen) }

  /// The apps the device lists, by their ids: the calls listed before it named them are named again.
  final func name(_ apps: [String: String]) {
    if apps == names { return }
    names = apps
    for run in runs { run.name(apps) }
    listAll()
  }
}

@objc(Apps) @implementation extension MVActivityPane {
  func showApps(_ message: [AnyHashable: Any]) {
    name(appNames(message))
  }
}

@objc(Seen) @implementation extension MVActivityPane {
  func rowsSeen() -> [String] { rowsSeenNow }
}

extension MVActivityPane: NSMenuDelegate, NSMenuItemValidation {
  /// The menu of the row it opens on: a request's first opens it, and each has Edit › Copy's twin.
  public func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    guard let title = copyTitle else { return }
    if !showsRuns, events.event(at: events.outline.outlineView.clickedRow)?.request != nil {
      menu.addItem(withTitle: MVWord("Open Request"), action: #selector(openRequest), keyEquivalent: "").target = self
    }
    let copy = NSMenuItem(title: title, action: #selector(copyTold), keyEquivalent: "c")
    copy.target = self
    menu.addItem(copy)
  }

  public func validateMenuItem(_ item: NSMenuItem) -> Bool {
    item.action != #selector(copyTold) || canCopy(for: item)
  }
}
