// The Performance pane, top down: how the app in front runs in one line, three figures with a minute of each, the
// measures, and what they came to, now and before. All of it is of the app: the rate of the picture beside it is the
// stream's, and stands in the numbers by the device. The measures are the ones an agent calls, run by the parent and
// kept with every other run: this draws what it is told.
import AppKit

private let mostKept = 20
private let newsGrows = 1.02, firstFrom = 14.0, leastAway = 160.0, underAway = 12.0
private let between = 14.0, waitingAlpha = 0.6
/// The Inspector's width, less what it leaves at its sides.
private let wordsWide = 288.0

/// The pane's column, top down, in what room the Inspector has.
private final class PerfPage: NSView {
  override var isFlipped: Bool { true }
}

@objc @implementation extension MVPerfPane {
  /// The line of how the app runs now, and what a refusal of a measure says to do next, in the band under it. No
  /// Refresh: its readings come by themselves, each second, and a measure has buttons of its own.
  let head: MVPaneHead
  @objc(_sentence) final let sentence = MVText("Waiting for the first readings", .callout)
  private final let page = NSScrollView()
  lazy var column = MVPaneFrame(in: self, segments: nil, head: head, narrows: [], shows: [page], adds: [], acts: [])
  @objc(_trends) final let cards = paneTrends()
  /// In the third card's place where the app runs with nothing that counts its frames: what would, in a number's place.
  @nonobjc private lazy final var uncounted = PerfPart(in: stack, under: cards.last?.view, gap: between) { [counting] in
    uncountedRow(counting)
  }
  @objc(_uncounted) private final var uncountedView: NSView { uncounted.view }
  private lazy final var counting = MVPlaceButton("Measure Scroll", "countFrames", self, #selector(measureScroll))
  /// Nothing of the person's in front: what to open, and its buttons, where each reading's card said a dash.
  @nonobjc private lazy final var away = PerfPart(in: stack, under: cards.last?.view, gap: between) { [weak owner] in
    awayRoom(owner ?? NSNull())
  }
  @objc(_away) private final var awayView: NSView { away.view }
  @objc(_app) final let app = MVPaneNote("Open an app, then measure it. Measuring restarts the app.")
  @nonobjc private final let measures: [PerfMeasure]
  /// A measure under way, how far it is and how long it has taken, under the measures it greys.
  @objc(_progress) final let progress = MVNewWait(.callout, wordsWide)
  private final let none = MVPaneNote("No results yet. A measure gives you a number to compare against.")
  @objc(_results) final let results = MVList()
  private lazy final var fit = results.heightAnchor.constraint(equalToConstant: 0)
  /// The page of what was measured stands with what was measured, on the line of its heading: at the pane's foot, under
  /// the slack, it was a scroll away from the results it shows.
  private final let dashboard: NSButton
  /// One more go of the journey the gate could not decide, offered only while that could decide it.
  @nonobjc private lazy final var againCard = PerfPart(in: stack, under: results, gap: nil) { [measures] in
    perfGrouped(measures.suffix(1).map(\.row))
  }
  @objc(_againCard) private final var againView: NSView { againCard.view }
  /// The pane's parts, one under another, and who hears its buttons.
  private final let stack = NSStackView()
  @nonobjc private final weak var owner: AnyObject?
  private final var hasStood = false

  /// This session's results, newest first, and those kept on the Mac.
  @nonobjc private final var kept: [PerfResult] = []
  @nonobjc private final var past: [PerfResult] = []
  private final var isNews = false
  /// It is said as the Mac lists it, which comes next.
  private final var isSaidListed = false
  private final var isMeasuring = false
  private final var shownApp: String?
  /// The app in front, by its id, where it is none of the person's.
  private final var notYours: String?
  /// The id of the app `shownApp` names, and of the one the cards' lines are of.
  private final var shownId: String?
  private final var readApp: String?
  /// Says each row's "… ago" again while the pane shows: said once, it stood at "1 second ago" for minutes.
  @objc(_ago) private final var ago: Timer?

  init(frame: NSRect, target: Any) {
    head = MVPaneHead(line: sentence, refresh: nil, target: nil, action: nil)
    measures = ["measureLaunch", "measureScroll", "journey", "measureAgain"].map { PerfMeasure($0, target) }
    dashboard = MVPlaceButton("Open Dashboard", "dashboard", target, #selector(MVWindow.control))
    owner = target as AnyObject
    super.init(frame: frame)
    // each names an app, whose name is its own in any language
    for words in [sentence, app] { MVHoldContent(words) }
    // at the pane's width, or a wider one left an empty line under what stands on one there
    MVWrapsAtItsWidth(app, MVInspectorMostWidth - 32)
    progress.isHidden = true
    // every measure here runs under the parent's Stop, which ends it at its next call to the device
    progress.stop(with: "Stop", name: "measureStop", target: self, action: #selector(stopMeasure))
    none.maximumNumberOfLines = 0
    dashboard.toolTip = MVWord("Write one page of what was measured, and open it.")
    setUpResults()
    fillStack()
    stand(stack)
    // its figures change in place
    column.head.line.font = .monospacedDigitSystemFont(ofSize: sentence.font?.pointSize ?? 0, weight: .regular)
    listResults()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  private final func setUpResults() {
    results.inColumn = true
    results.setAccessibilityLabel(MVWord("Results"))
    results.letRowsArrive()
    results.onHeights = { [weak self] in self?.fitResults() }
    results.setContentHuggingPriority(.init(1), for: .vertical)
    // as tall as its rows, where the slack under it would take the room as well as it; and shorter, its rows scrolling,
    // before anything over it gives way
    fit.priority = .init(300)
    fit.isActive = true
  }

  private final func fillStack() {
    let slack = NSView(), rows = perfGrouped(measures.dropLast().map(\.row))
    slack.setContentHuggingPriority(.init(1), for: .vertical)
    // what a measure does to the app is read before one is pressed
    let measure = MVPaneStack([MVPaneHeading("Measure"), app, rows, progress], 8)
    for line in [app, rows, progress] { line.widthAnchor.constraint(equalTo: measure.widthAnchor).isActive = true }
    let readings = cards.map(\.view)
    let came = [MVPlaceRow(MVPaneHeading("Results"), [dashboard]), none, results, slack]
    for part in readings + [measure] + came { stack.addArrangedSubview(part) }
    stack.orientation = .vertical
    stack.alignment = .leading
    stack.spacing = 8
    for line in stack.arrangedSubviews { line.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true }
    for part in readings.suffix(1) + [measure] { stack.setCustomSpacing(between, after: part) }
  }

  /// The pane scrolls where its parts run past the Inspector, as a short window's did: they gave way before, and the
  /// results were cut to half a row.
  private final func stand(_ stack: NSStackView) {
    let sheet = PerfPage(), clip = page.contentView
    page.drawsBackground = false
    page.hasVerticalScroller = true
    page.autohidesScrollers = true
    for view in [page, sheet, stack] { view.translatesAutoresizingMaskIntoConstraints = false }
    sheet.addSubview(stack)
    page.documentView = sheet
    NSLayoutConstraint.activate([
      sheet.topAnchor.constraint(equalTo: clip.topAnchor),
      sheet.leadingAnchor.constraint(equalTo: clip.leadingAnchor),
      sheet.widthAnchor.constraint(equalTo: clip.widthAnchor),
      // as tall as the pane at least, so that what the results leave of it stands under them
      sheet.heightAnchor.constraint(greaterThanOrEqualTo: clip.heightAnchor),
      stack.topAnchor.constraint(equalTo: sheet.topAnchor),
      stack.leadingAnchor.constraint(equalTo: sheet.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: sheet.trailingAnchor),
      stack.bottomAnchor.constraint(equalTo: sheet.bottomAnchor)
    ])
  }

  /// The app the cards' numbers are of. Its name is known a moment after it comes to the front: until then it is its
  /// id, and never the last one's name.
  private final func named(_ app: String?) -> String? { shownId == nil || shownId == app ? shownApp ?? app : app }

  func show(_ message: [AnyHashable: Any]) {
    // a reading sent as a measure began is of before it, and the measure has the device to itself
    if isMeasuring { return }
    let sample = message["sample"] as? [AnyHashable: Any] ?? [:], front = Told(sample).words("app")
    // another app's lines are its own
    if front != readApp {
      for card in cards { card.clear() }
    }
    readApp = front
    // the system's own screen in front, as the home screen, or none the device names: no numbers are of the person's
    // app
    let isNone = front == nil && missing("fps", in: Told(sample)) == "Waiting for the app in front"
    let isOthers = isNone || (front != nil && front == notYours)
    sentence.stringValue = isOthers ? MVWord("No app of yours is in front") : named(front) ?? MVWord("Not measured")
    away.isHidden = !isOthers
    for card in cards {
      card.view.isHidden = isOthers
      show(sample, in: card, isOthers: isOthers)
    }
    // nothing counts its frames until a measure starts it so: what does stands there, not a dash and two lines of why
    let isUncounted = !isOthers && isUnprobed(Told(sample))
    uncounted.isHidden = !isUncounted
    for card in cards where isUncounted && card.field == "fps" { card.view.isHidden = true }
  }

  private final func show(_ sample: [AnyHashable: Any], in card: MVTrend, isOthers: Bool) {
    let isRate = card.field == "fps", read = isOthers ? nil : MVReadingOf(sample, card.field, nil)
    let value = read?.doubleValue.finite
    let said = isOthers ? "" : missing(card.field, in: Told(sample))
    card.why.stringValue = said
    card.reason.isHidden = said.isEmpty
    // a reading not given is no 0: a dash, and why, read where the device says it, and under the pointer that it was
    // not measured
    card.reads = value != nil
    let none = said.isEmpty && value == nil && !isOthers ? MVWord("Not measured") : nil
    card.now.toolTip = none
    card.view.toolTip = [none, card.about].compactMap { $0 }.joined(separator: "\n")
    guard let value else { return }
    card.now.stringValue = isRate && value <= 0 ? "Still" : MVReadingWords(value, card.unit)
    // a rate the device counts with a note beside it is its display's, as an iPhone's is, and is no app's
    if isRate { card.title.stringValue = said.isEmpty ? "App frame rate" : "Frame rate" }
    card.line.pass()
    card.line.add(value)
    card.judge(value, sample: sample)
  }

  /// What it is at, as the capsule says it, under the measures that wait for it: a bar where its line counts, and its
  /// time from its first line, as every line after is the same measure further on.
  func showMeasuring(_ line: String) {
    if !isMeasuring {
      progress.since = Date()
      progress.stop?.isEnabled = true
    }
    var part = 0.0
    progress.words = MVMeasuringWords(line, &part).map(MVSentence) ?? MVWord("Measuring…")
    progress.part = part
    progress.isHidden = false
    head.clear()
    // nothing is read while it runs, so nothing read before stands as now
    isMeasuring = true
    sentence.stringValue = MVWord("Readings wait while a measure runs")
    for card in cards {
      card.reads = false
      card.reason.isHidden = true
    }
    offer(false)
  }

  private final func offer(_ can: Bool) {
    for (row, button) in measures.map({ ($0.row, $0.button) }) + [(counting, counting)] {
      button.isEnabled = can
      row.alphaValue = can ? 1 : waitingAlpha
    }
  }

  /// Newest first, by when each was measured: a refusal of this session stood over a measure the Mac kept after it.
  @nonobjc private final var allResults: [PerfResult] { (kept + past).sorted { $0.at > $1.at } }

  override open func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    ago?.invalidate()
    ago = window == nil ? nil : .scheduledTimer(withTimeInterval: 10, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.sayAgo() }
    }
    if window != nil, !hasStood { makePartsAhead() }
  }

  private final func makePartsAhead() {
    hasStood = true
    let steps: [@convention(block) () -> Void] = [
      { [weak self] in _ = self?.away.view },
      { [weak self] in _ = self?.uncounted.view },
      { [weak self] in _ = self?.againCard.view }
    ]
    MVInPasses(steps)
  }

  /// The rows again, where what one says of when has moved on since it was drawn.
  private final func sayAgo() {
    if zip(allResults, results.rows).contains(where: { $0.says != $1.detail }) { listResults() }
  }

  /// The card as tall as its rows and no taller: what is left stands under it, not empty inside it. Its style keeps a
  /// margin over the first row, and as much under the last. Each row is measured first, where one below what showed was
  /// guessed, and the card is made again as their words wrap anew at a new width: rows listed before the pane stood
  /// were measured as one line each, and a judged journey's second line was cut.
  private final func fitResults() { fit.constant = results.rowsHigh }

  private final func listResults() {
    let isFirst = results.isHidden, rows = allResults.map(\.row)
    results.rows = rows
    none.isHidden = !rows.isEmpty
    // with no result there is no page to open: the Measure menu keeps its own
    for part in [results, dashboard] { part.isHidden = rows.isEmpty }
    fitResults()
    // only what was just measured is news: a window opening on old results shows them
    if isFirst, !rows.isEmpty, isNews { MVSlideIn(results, firstFrom) }
  }

  /// The measure under way stops at its next call to the device: the parent says when it has, and the measures come
  /// back.
  private func stopMeasure(_ sender: NSButton) {
    sender.isEnabled = false
    MVEmitFrom(self, ["op": "control", "name": "measureStop"])
  }

  /// The measure that starts the app with its frames counted, as its row under the readings asks for it.
  private func measureScroll(_: Any?) { MVEmitFrom(self, ["op": "control", "name": "measureScroll"]) }

  func showMeasured(_ message: [AnyHashable: Any]) {
    let result = PerfResult(Told(message), came: Date())
    progress.isHidden = true
    offer(true)
    // one stopped measured nothing: the results stay as they were, and the note says so, a person's own doing and no
    // alarm
    if !result.isStopped {
      // the number a person waited for: one the Mac keeps is said as it lists it, with what it makes of it, and what to
      // do in place of one is said by the band
      isSaidListed = result.isKept
      if !isSaidListed, result.hint == nil { MVAnnounce(result.spoken) }
      kept = [result] + kept.prefix(mostKept - 1)
      againCard.isHidden = !result.isAgain
      isNews = true
    }
    isMeasuring = false
    sentence.stringValue = MVWord("Waiting for the first readings")
    // what a refusal says to do next, in the band a person reads before the next measure: a stop in no alarm's colour
    if result.isStopped {
      head.tell(MVWord("Measure stopped"), what: "", tone: .note)
    } else if let hint = result.hint {
      head.tell(MVWord(hint.prefix(1).uppercased() + hint.dropFirst()), what: "", tone: .caution)
    } else {
      head.clear()
    }
    // what to do next is said once: the note under the measures says it of no app as well
    app.isHidden = result.isStopped || result.hint != nil
    listResults()
  }

  var measuring: Bool { isMeasuring }
  func offersAgain() -> Bool { !againCard.isHidden && !isMeasuring }

  /// What was measured here before, newest first: what is kept on the Mac stands in for this session's own lines of the
  /// same.
  func showHistory(_ message: [AnyHashable: Any]) {
    let told = Told(message), front = told.words("app")
    past = told.list("results").map { PerfResult(Told($0)) }
    // its readings are not shown as the person's
    notYours = told.words("notYours")
    // what was measured of the app before stays with it: another app in front starts from its own
    if front != shownApp {
      kept = []
      head.clear()
      againCard.isHidden = true
      app.isHidden = false
    }
    shownApp = front
    shownId = told.words("appId")
    // a line the Mac kept stands in for this session's own: one it has no number of to keep stays
    kept.removeAll(where: \.isKept)
    // the app's name is its own, in any language
    app.stringValue = front.map { MVFormat("Measuring restarts %@, or the app a flow names.", [$0]) }
      ?? MVWord("Open an app, then measure it. Measuring restarts the app.")
    if let front { MVNoteFrontApp(front, told.words("appId")) }
    listResults()
    // only a measure just made is news: a window opening on an old regression has nothing to announce
    if isNews, let newest = past.first {
      if isSaidListed { MVAnnounce(newest.spoken) }
      if newest.isSlower { MVPulse(results, newsGrows) }
    }
    isNews = false
  }

  func journeyAsks() -> String {
    guard let shownApp else { return MVWord("Choose a flow to measure. It restarts the app it names.") }
    return MVFormat("Choose a flow to measure. It restarts the app it names, or %@ where it names none.", [shownApp])
  }

  func shown(for field: String) -> String { cards.first { $0.field == field }?.now.stringValue ?? "" }
  func lastMarked() -> Bool { results.rows.first?.symbol != "chart.bar" }
  func lastResult() -> String { results.rows.first?.title ?? "" }
}

/// What to open where no app of the person's is in front, and its buttons.
@MainActor private func awayRoom(_ target: Any) -> NSView {
  let acts = NSStackView(views: [
    MVPlaceMain("Open Apps", "pane:Apps", target, #selector(MVWindow.control)),
    MVPlaceButton("Install App…", "install", target, #selector(MVWindow.control))
  ])
  acts.spacing = 8
  let open = MVEmptyState(name: "perfNone", symbol: "app.dashed", acts: [acts], inPane: true)
  open.say(MVWord("Open one of your apps"), words: MVWord("Its frame rate, CPU and memory show here."))
  let room = open.room()
  // its title where every pane's stands, and no taller than that takes: the measures and their results stand under it
  let under = room.bottomAnchor.constraint(equalTo: open.bottomAnchor, constant: underAway)
  under.priority = .defaultHigh
  NSLayoutConstraint.activate([under, room.heightAnchor.constraint(greaterThanOrEqualToConstant: leastAway)])
  return room
}

/// The app's frame rate as one row, a measure in place of its number.
@MainActor private func uncountedRow(_ measure: NSButton) -> NSView {
  measure.toolTip = MVWord("Restarts the app to count its frames")
  return paneTrendRow("fps", "App frame rate", measure)
}
