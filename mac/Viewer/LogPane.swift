// The Logs pane: the log of the app in front as `logs` reads it, as it comes, and the app's crash reports as `crashes`
// gives them. The parent reads only while the pane shows and is not paused; Clear empties this view, never the device's
// log.
import AppKit

/// The most lines made at once on the main thread: a search of one letter over 2,500 held it 150 ms.
private let atOnce = 300
/// How long a search is made before a spinner says so, in seconds: past a hitch.
private let spinAfter = 0.1

/// The parent's `logs`: lines as they come, a new start for another app or level, and what it cannot read.
private struct LogTold {
  let resets: Bool
  let app: String?, note: String?, aside: String?
  /// No log comes here at all.
  let isNone: Bool
  let lines: [LogLine]

  init(_ message: [AnyHashable: Any]) {
    resets = (message["reset"] as? NSNumber)?.boolValue ?? false
    app = message["app"] as? String
    note = message["note"] as? String
    aside = message["aside"] as? String
    isNone = (message["none"] as? NSNumber)?.boolValue ?? false
    lines = (message["lines"] as? NSArray ?? []).compactMap(LogLine.init)
  }
}

@objc @implementation extension MVLogPane {
  var onSend: (([AnyHashable: Any]) -> Void)?
  var watching = false { didSet { say() } }
  /// Whose log it follows and whether it is paused, and nothing before, as the tab says it is a log; and what a device
  /// says of its log, in the band. No Refresh: the log comes as it is written, and Pause, in its place, holds it.
  let head = MVPaneHead(saying: "", refresh: nil, target: nil, action: nil)

  lazy var column = MVPaneFrame(
    in: self, segments: sections, head: head, narrows: [bar.search, bar.level], shows: [logPart, crashes.view],
    adds: [bar.clear], acts: [bar.copies])

  @objc(_sections) private final let sections = MVSegments(
    names: ["logShowLog", "logShowCrashes"], titles: ["Log", "Crashes"])
  @nonobjc private final let bar = LogBar()
  @objc(_text) private final let text: NSTextView
  @objc(_logCard) private final let card: NSView
  /// Over the card while no line stands in it, in a room of its own: the first is waited for, or none holds what is
  /// sought.
  @objc(_none) private final let none = MVEmptyState(name: "logNone", symbol: "magnifyingglass", acts: [], inPane: true)
  private final let room: NSView
  /// In place of the search and the card where the device gives no log at all, or no app is in front: why, in a room of
  /// its own.
  @objc(_away) private final let away = MVEmptyState(name: "logAway", symbol: "text.alignleft", acts: [], inPane: true)
  private final let awayRoom: NSView
  private final let logPart: NSStackView
  private final let crashes = LogCrashes()

  /// How the lines are set.
  @nonobjc private final var look = LogLook(size: MVLogFontSize * MVPaneTextScale())
  @nonobjc private final var kept = LogKept()
  /// How each line kept stands in the text that shows.
  @nonobjc private final var places: [LogPlace] = []
  /// What came while the pane was paused; and while a long log was made off the main thread, which follows it in.
  @nonobjc private final var held: [LogLine] = []
  @nonobjc private final var later: [LogLine] = []
  /// Each making's number, the newest the only one shown; and whether one is under way.
  private final var generation = 0
  @objc(_making) private final var isMaking = false
  private final var app = "", note = "", aside = ""
  /// The level the parent was last told to read at; none where it reads nothing.
  @nonobjc private final var reads: LogLevel?
  private final var isPaused = false

  override init(frame: NSRect) {
    (text, card) = readText("logText", "The app's log")
    room = none.room()
    awayRoom = away.room()
    logPart = MVPaneStack([card, awayRoom], 8)
    super.init(frame: frame)
    bar.act(on: self)
    sections.setAccessibilityLabel(MVWord("Logs"))
    sections.onChoose = { [weak self] at in self?.showSection(crashes: at == 1) }
    MVPinEdges(room, card)
    awayRoom.isHidden = true
    card.setContentHuggingPriority(.init(1), for: .vertical)
    column.head.end([bar.found, bar.searching, bar.pause])
    showSection(crashes: false)
    // the card says what it waits for before the parent's first word, which a slow device keeps for seconds
    showEmpty()
    (text.font, report.font) = (look.font, look.font)
    let told = NotificationCenter.default
    told.addObserver(self, selector: #selector(sayCopy), name: NSTextView.didChangeSelectionNotification, object: text)
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  // what the self test reads of it by name
  @objc(_search) private final var search: NSSearchField { bar.search }
  @objc(_level) private final var level: NSPopUpButton { bar.level }
  @objc(_found) private final var found: NSTextField { bar.found }
  @objc(_searching) private final var searching: NSProgressIndicator { bar.searching }
  @objc(_copy) private final var copies: NSButton { bar.copies }
  @objc(_report) private final var report: NSTextView { crashes.report }
  @objc(_crashNote) private final var crashNote: NSTextField { crashes.note }

  private final var sought: String { bar.search.stringValue }
  private final var isAtEnd: Bool { text.visibleRect.maxY >= text.bounds.maxY - look.size }

  var crashRows: [MVRow] { crashes.list.rows }
  var shownLines: [String] {
    let sought = sought
    return kept.lines.filter { sought.isEmpty || $0.words.count(of: sought) > 0 }.map { $0.words as String }
  }

  /// The size Settings › Text chose: the log made again at it, off the main thread where it is long, as a search makes
  /// it; what was read stays at the top. A line made at the size before is made anew. A log no one sees keeps its size
  /// until it is seen: made with the pane a person reads, 2,500 lines held that one up.
  @objc(takeTextSize) func take() {
    look = LogLook(size: MVLogFontSize * MVPaneTextScale())
    // the log's lines carry their own font, made anew below: the crash report's text is plain
    report.font = look.font
    kept.plain = kept.plain.map { _ in nil }
    render()
  }

  override open func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    MVTextSizeMaySee(self)
  }

  override open func viewDidUnhide() {
    super.viewDidUnhide()
    MVTextSizeMaySee(self)
  }

  /// What the parent reads: the log while the pane shows and runs, at the level chosen; told once for each change.
  private final func say() {
    let runs = watching && !isPaused, level = bar.lowest, now = runs ? level : nil
    if now == reads { return }
    reads = now
    MVPaneWatch(self, "logs", runs, level.rawValue)
  }

  /// The log, or the crash reports, the first `crashes` lists open to its text.
  private final func showSection(crashes shows: Bool) {
    sections.chosen = shows ? 1 : 0
    logPart.isHidden = shows
    crashes.view.isHidden = !shows
    if shows { crashes.openFirst() }
    placeBar()
    sayAbout()
  }

  /// What works on the log stands only over a log: not over the crash reports, nor where the device gives none.
  private final func placeBar() {
    let isLog = !logPart.isHidden && awayRoom.isHidden
    column.hasNarrows = isLog
    column.hasFoot = isLog
    for part in [bar.pause, bar.found, bar.searching] where !isLog { part.isHidden = true }
    if isLog, bar.pause.isHidden {
      bar.pause.isHidden = false
      showEmpty()
    }
  }

  /// What Copy would take now, in its name: the lines a selection touches, else each one that shows.
  private func sayCopy() {
    let chosen = text.selectedRange(), all = chosen.length == 0
    var lines = 0, at = 0
    for place in places where place.length > 0 {
      if all || (at < chosen.upperBound && at + place.length > chosen.location) { lines += 1 }
      at += place.length
    }
    let one = all ? "Copy the one line shown" : "Copy the line chosen"
    let many = all ? "Copy all %@ lines shown" : "Copy the %@ lines chosen"
    bar.copies.title = MVWord(all ? "Copy All" : "Copy Selected")
    bar.copies.toolTip = lines == 1 ? MVWord(one) : MVFormat(many, [MVCount(UInt(lines))])
    bar.copies.setAccessibilityLabel(bar.copies.toolTip)
    bar.copies.isEnabled = lines > 0
  }

  /// What it keeps of the lines goes, as the device's log is not asked to.
  private final func forget() {
    kept = LogKept()
    (held, later) = ([], [])
    // a search under way was of what went
    generation += 1
    isMaking = false
    bar.spin(false)
  }

  /// An empty card says why: the app's first line is awaited, or no line it wrote holds what is sought. Beside the
  /// search, how many times what it holds stands in the lines kept.
  private final func showEmpty() {
    let sought = sought, waits = kept.lines.isEmpty
    bar.count(sought.isEmpty || waits ? nil : places.reduce(0) { $0 + $1.hits })
    none.waits = waits
    room.isHidden = text.textStorage?.length ?? 0 > 0 || !(waits || !sought.isEmpty)
    if waits {
      none.say(MVWord("Waiting for the app's first line"), words: MVWord("Lines show here as the app writes them."))
    } else { none.say(MVFormat("No line holds “%@”", [sought]), words: "") }
    sayCopy()
  }

  /// The line that stands at the top of what shows, by its place in what is kept; none where the end of the log shows,
  /// as one followed as it comes.
  private final func lineAtTop() -> Int? {
    if text.textStorage?.length ?? 0 == 0 || isAtEnd { return nil }
    let seen = text.visibleRect
    let at = text.characterIndexForInsertion(at: NSPoint(x: seen.minX, y: seen.minY + look.size))
    var end = 0
    return places.firstIndex { place in
      end += place.length
      return end > at
    }
  }

  /// That line at the top again, or the first after it that shows now: what a person read stays where they read it as
  /// the search narrows the log or lets it all show again. None, or none after it, and the end shows.
  private final func showLineAtTop(_ line: Int?) {
    let shows = line.flatMap { line in places.indices.dropFirst(line).first { places[$0].length > 0 } }
    if let shows {
      text.showAtTop(places.prefix(shows).reduce(0) { $0 + $1.length })
    } else { text.scrollToEndOfDocument(nil) }
  }

  /// The log made again under the search: a few hundred lines at once, more off the main thread, where a search of one
  /// letter held it 150 ms. Only the newest making shows, and one past a hitch says so with a spinner at the search's
  /// end.
  private final func render() {
    let read = lineAtTop()
    // what came while a making was under way joins the rest, the oldest past what is kept gone
    let gone = kept.take(later, plain: later.map { _ in nil }), top = read.map { max(0, $0 - gone) }
    later = []
    generation += 1
    let work = LogWork(lines: kept.lines, plain: kept.plain, sought: sought, look: look), making = generation
    isMaking = work.lines.count > atOnce
    guard isMaking else {
      show(work.made(in: NSTextStorage()), top: top)
      return
    }
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let made = work.made(in: NSTextStorage())
      DispatchQueue.main.async { [weak self] in
        if let self, making == self.generation { self.show(made, top: top) }
      }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + spinAfter) { [weak self] in
      if let self, making == self.generation, self.isMaking { self.bar.spin(true) }
    }
  }

  /// The log as it was made, the line read before at the top, and what came meanwhile after it.
  @nonobjc private final func show(_ made: LogMade<NSTextStorage>, top: Int?) {
    isMaking = false
    bar.spin(false)
    places = made.places
    kept.plain = made.plain
    // the storage made aside taken whole: set into the one shown, its runs were copied on the main thread, ahead of
    // those that stood, and 2,500 lines held it half a second
    if let content = text.textContentStorage {
      content.textStorage = made.text
    } else { text.layoutManager?.replaceTextStorage(made.text) }
    showLineAtTop(top)
    let came = later
    later = []
    append(came)
  }

  /// New lines at the end, followed there unless a person scrolled up to read; the oldest go past what is kept.
  @nonobjc private final func append(_ lines: [LogLine]) {
    // what comes while the log is made under a search follows it in
    if isMaking {
      later += lines
      return
    }
    let follows = isAtEnd
    // no more than are kept: the oldest of more went by the room of lines not yet in the text, and the window stopped
    let work = LogWork(lines: Array(lines.suffix(LogKept.most)), sought: sought, look: look)
    let more = work.made(in: NSMutableAttributedString()), gone = kept.take(work.lines, plain: more.plain)
    // the oldest go from the text's start by the room each took there: the whole text made anew held a busy app's read
    // three times as long as another, past 100 ms on a busy Mac
    let room = places.prefix(gone).reduce(0) { $0 + $1.length }
    places = Array((places + more.places).dropFirst(gone))
    if more.text.length > 0 || room > 0, let shown = text.textStorage {
      shown.beginEditing()
      shown.deleteCharacters(in: NSRange(location: 0, length: room))
      shown.append(more.text)
      shown.endEditing()
      if follows { text.scrollToEndOfDocument(nil) }
    }
    showEmpty()
  }

  func show(_ message: [AnyHashable: Any]) {
    let told = LogTold(message)
    if told.resets {
      app = told.app ?? ""
      forget()
      render()
    }
    if let said = told.note {
      note = said
      // a device that gives no log at all, or no app to read: why alone, and what works on a log hidden, until another
      // comes
      card.isHidden = told.isNone
      awayRoom.isHidden = !told.isNone
      placeBar()
      if told.isNone { away.say(MVWord("No log to show"), words: MVSentence(note)) }
    }
    if let said = told.aside { aside = said }
    if isPaused { held += told.lines } else { append(told.lines) }
    sayAbout()
  }

  /// The head: whose log it is, and that it comes, or is paused; the crash reports' app by its name alone. And what a
  /// device says of its log, whole, in the band, or in the pane's middle where there is no log to stand over. What is
  /// so of a log with nothing wrong is in the band too, and no alarm.
  private final func sayAbout() {
    // the app's name, and what a device says of its log, keep its words as they are
    let quiet = note.isEmpty
    if app.isEmpty || !awayRoom.isHidden {
      head.say(isPaused ? MVWord("Paused") : "")
    } else if logPart.isHidden || !quiet && !isPaused {
      head.say(app)
    } else { head.say(MVFormat(isPaused ? "%@ · paused" : "%@ · live", [app])) }
    let words = quiet ? (app.isEmpty ? "" : aside) : note
    if words.isEmpty || !awayRoom.isHidden || logPart.isHidden {
      head.clear()
    } else {
      head.tell(MVSentence(words), what: "", tone: quiet ? .note : .caution)
    }
  }

  func showCrashes(_ message: [AnyHashable: Any]) {
    let many = crashes.show(message)
    sections.setCount(many > 0 ? MVCount(UInt(many)) : nil, at: 1)
  }
}

extension MVLogPane: LogActs {
  func levelChosen() {
    bar.level.invalidateIntrinsicContentSize()
    say()
  }

  func searched() { render() }

  /// A pause holds what comes, and the parent stops reading; a resume shows what was held and reads on from there.
  func pauseOrResume() {
    isPaused.toggle()
    bar.pause.paint(isPaused ? "play.fill" : "pause.fill", color: MVInkColor())
    bar.pause.toolTip = MVWord(isPaused ? "Resume" : "Pause")
    bar.pause.setAccessibilityLabel(bar.pause.toolTip)
    if !isPaused {
      let came = held
      held = []
      append(came)
    }
    sayAbout()
    say()
  }

  /// This view only: the device's log is the device's, and nothing here asks it to clear.
  func clear() {
    forget()
    render()
  }

  /// The whole lines a selection touches, else every line that shows.
  func copyLines() {
    let all = text.string as NSString, chosen = text.selectedRange()
    let words = chosen.length > 0 ? all.substring(with: all.lineRange(for: chosen)) : all as String
    if words.isEmpty { return }
    MVCopyText(words, MVPlaceBoard())
    MVSayCopied(bar.copies)
  }
}
