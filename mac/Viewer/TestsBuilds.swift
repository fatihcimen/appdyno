// The card of Did the App Get Slower? that compares two builds in one go: a row for each, which takes a file dropped on
// it, the one button that installs and measures both, and how far that is while it goes on.
import AppKit

private let ringWide = 2.0, ringRound = 8.0, markSize = 16.0, underAct = 8.0
/// How often each build is measured, as the parent does it.
private let runsEach = 3

/// A build's row: what it is called, where it comes from or why it cannot be compared, and what chooses another.
private final class BuildRow: NSView {
  let side: TestsSide, choose: NSButton
  /// Puts the build on the device back in an old one's place.
  let onDevice: NSButton
  var onDrop: ((String) -> Void)?
  private let name = MVContentText("", .strong), line = MVParagraph("", .note)

  init(_ side: TestsSide, _ target: AnyObject, _ press: Selector, _ back: Selector) {
    self.side = side
    let isOld = side == .old
    choose = MVSaidOf(
      MVPlaceButton("Choose…", isOld ? "testsOldBuild" : "testsNewBuild", target, press),
      MVWord(isOld ? "Old build" : "New build"))
    onDevice = MVPlaceButton("Use the One on the Device", "testsOnDevice", target, back)
    super.init(frame: .zero)
    for field in [name, line] { MVHoldContent(field) }
    name.lineBreakMode = .byTruncatingTail
    name.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    let mark = MVInk(symbol: isOld ? "clock.arrow.circlepath" : "shippingbox", color: MVAccent(), size: markSize)
    let row = cardRow(mark, MVPlaceColumn([name, line], 1), onDevice, choose)
    row.translatesAutoresizingMaskIntoConstraints = false
    addSubview(row)
    NSLayoutConstraint.activate([
      row.leadingAnchor.constraint(equalTo: leadingAnchor), row.trailingAnchor.constraint(equalTo: trailingAnchor),
      row.topAnchor.constraint(equalTo: topAnchor), row.bottomAnchor.constraint(equalTo: bottomAnchor)
    ])
    wantsLayer = true
    registerForDraggedTypes([.fileURL])
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func say(_ title: String, _ about: String, isWrong: Bool) {
    (name.stringValue, line.stringValue) = (title, about)
    name.toolTip = title
    line.textColor = isWrong ? MVRed() : MVQuietColor()
  }

  // MARK: a file dropped on it

  /// Ringed while a drop would land on it, as the system's own drop targets are.
  private func ring(_ isOn: Bool) {
    layer?.borderColor = MVColorIn(self, MVAccent()).cgColor
    layer?.borderWidth = isOn ? ringWide : 0
    layer?.cornerRadius = isOn ? ringRound : 0
  }

  override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
    let isTaken = choose.isEnabled && MVPackageIn(sender.draggingPasteboard) != nil
    ring(isTaken)
    return isTaken ? .copy : []
  }

  override func draggingExited(_: NSDraggingInfo?) { ring(false) }

  override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
    ring(false)
    guard choose.isEnabled, let file = MVPackageIn(sender.draggingPasteboard) else { return false }
    onDrop?(file)
    return true
  }
}

@MainActor final class TestsBuildsCard: NSObject {
  private(set) var view = NSView()
  let chosen: TestsChosen
  private let subject: TestsSubject, goals: TestsGoals, steps = MVNewStepper()
  private var rows: [BuildRow] = []
  private let ended = quietParagraph("", .callout)
  private var compare = MVAccentButton(), stop = NSButton()
  /// The steps as they stand, while there are any.
  private(set) var shown: [[AnyHashable: Any]] = []
  /// A stop was pressed, and the parent has not said so yet; and both were being compared as it last told.
  private var isStopping = false, wasUnder = false

  init(_ subject: TestsSubject, _ goals: TestsGoals) {
    (self.subject, self.goals, chosen) = (subject, goals, TestsChosen(subject))
    super.init()
    rows = TestsSide.allCases.map { BuildRow($0, self, #selector(choosePressed), #selector(onDevicePressed)) }
    for row in rows { row.onDrop = { [weak self] in self?.choose($0, for: row.side) } }
    compare = MVPlacePrimary("Compare", "testsCompare", self, #selector(comparePressed))
    stop = MVPlaceButton("Stop", "testsCompareStop", self, #selector(stopPressed))
    MVHoldContent(ended)
    let says = quietParagraph("Takes a few minutes. The app restarts. Its data stays, and so does the new build.")
    let under = MVPlaceColumn([steps, ended, MVPlaceRow(says, [stop, compare]), goals.bothNote], 12)
    // the rows have room of their own over and under them
    let foot = MVInsetIn(NSView(), under, NSEdgeInsets(top: 0, left: 0, bottom: underAct, right: 0))
    view = MVCard(MVPlaceColumn([MVPageRows(rows, cardWords), foot], 12), 4)
    (view.identifier, ended.isHidden, steps.isHidden, stop.isHidden) = (.init("testsBuilds"), true, true, true)
  }

  /// Nothing is under way, and both can be compared.
  private var isUnder: Bool { goals.comparing != nil && goals.isWhole }

  // MARK: what it shows

  /// `isAnswered`: an answer stands over it, and what comes next is not what the page is for.
  func refresh(isAnswered: Bool) {
    let goal = goals.comparison, isUnder = isUnder
    if !isUnder { isStopping = false }
    if wasUnder, !isUnder, goal?.failed == nil, goal?.isDone("verdict") == true { chosen.forgetNew() }
    wasUnder = isUnder
    chosen.ask([isUnder, goal?.isDone("install") == true, isAnswered].map { $0 ? "1" : "0" }.joined())
    for row in rows { fill(row, isUnder ? goal : nil) }
    shown = isUnder || (goal?.builds != nil && goal?.failed != nil && goal?.isStopped == false) ? items(goal) : []
    steps.isHidden = shown.isEmpty
    steps.showItems(shown)
    ended.stringValue = goal?.isStopped == true && !isUnder ? goal?.why ?? "" : ""
    ended.isHidden = ended.stringValue.isEmpty
    (stop.isHidden, compare.isHidden) = (!isUnder, isUnder)
    let isEnding = isStopping || goal?.isStopping == true
    stop.title = MVWord(isEnding ? "Stopping…" : "Stop")
    stop.isEnabled = !isEnding
    compare.quiet = isAnswered
    compare.isEnabled = goals.comparing == nil && chosen.isReady
    compare.toolTip = chosen.lacks.map(MVWord)
  }

  /// What a build is called, and under it its file or where it is; while it is compared, as the comparison has it.
  private func fill(_ row: BuildRow, _ goal: GoalTold?) {
    let isOld = row.side == .old, told = goal?.builds.map { isOld ? $0.old : $0.new }
    let build = told ?? chosen.build(row.side), why = goal == nil ? chosen.why(row.side) : nil
    let file = goal?.builds == nil ? chosen.files[row.side] : goal?.files[row.side.rawValue]
    let title =
      build?.version.map { MVFormat(isOld ? "Old build %@" : "New build %@", [$0]) }
      ?? MVWord(isOld ? "Old build" : "New build")
    let none = isOld ? "The one on the device now" : "Choose its file, or drop it here."
    let isReading = goal == nil && chosen.isReading(row.side)
    let day = isReading ? MVWord("Reading it…") : build?.made.map { daySaid($0, timed: false) }
    let about = file.map { [($0 as NSString).lastPathComponent, day].compactMap { $0 }.joined(separator: " · ") }
    row.say(title, why ?? about ?? MVWord(none), isWrong: why != nil)
    row.choose.isEnabled = goals.comparing == nil
    row.onDevice.isHidden = !isOld || chosen.files[.old] == nil || chosen.now == nil
    row.onDevice.isEnabled = row.choose.isEnabled
  }

  /// Each step done, under way, or later, and the one that failed with why.
  private func items(_ goal: GoalTold?) -> [[AnyHashable: Any]] {
    let runs = String(runsEach)
    var all = [
      ("measure-before", MVFormat("Old build: %@ runs", [runs])), ("install", MVWord("New build: install")),
      ("measure-after", MVFormat("New build: %@ runs", [runs])), ("verdict", MVWord("The result"))
    ]
    let hasOldFile = (goal?.builds == nil ? chosen.files[.old] : goal?.files["old"]) != nil
    if hasOldFile { all.insert(("before", MVWord("Old build: install")), at: 0) }
    let doing = goals.comparing, failed = doing == nil ? goal?.failed : nil
    let now = all.firstIndex { $0.0 == doing ?? failed } ?? 0
    return all.enumerated().map { at, step in
      var item: [AnyHashable: Any] = [
        "title": step.1, "state": at < now ? "done" : at > now ? "later" : doing == nil ? "now" : "runs"
      ]
      if at == now, doing != nil { item["detail"] = goal?.underWay ?? MVWord("Under way…") }
      if step.0 == failed { (item["wrong"], item["state"]) = (goal?.why, "failed") }
      return item
    }
  }

  // MARK: what is pressed

  func choose(_ file: String?, for side: TestsSide) {
    chosen.choose(file, for: side)
    subject.onType?()
  }

  @objc private func choosePressed(_ sender: NSButton) {
    guard let row = rows.first(where: { $0.choose === sender }), let window = view.window else { return }
    MVChoosePackage(window) { [weak self] in self?.choose($0, for: row.side) }
  }

  @objc private func onDevicePressed(_: Any?) { choose(nil, for: .old) }

  @objc private func comparePressed(_: Any?) { if chosen.isReady { goals.compare(chosen.asks) } }

  @objc private func stopPressed(_: Any?) {
    isStopping = true
    goals.stop()
    subject.onType?()
  }
}
