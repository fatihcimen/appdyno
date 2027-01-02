// Run My Tests: a folder of flows, run on the device chosen or on several at once, all in one card. Under it two folds:
// the pool, where several devices are what it is for, and a flow made a regression test, as few come for either.
import AppKit

private let controlWide = 320.0, inset = 4.0

@MainActor final class TestsRunPage: NSObject, NSTextFieldDelegate {
  let page: NSScrollView, choice: TestsChoice
  /// Its tests run on several devices, where the pool stands.
  private(set) var isSeveral = false
  /// The part that has the pool came or went.
  var onSeveral: (() -> Void)?
  private let subject: TestsSubject, runs: TestsRuns, goals: TestsGoals
  private let about = quietParagraph("", .body), folder = NSTextField(string: "")
  private let places = MVSegments(names: ["on:one", "on:several"], titles: ["This Device", "Several Devices"])
  private let missing = quietParagraph("", .body), file = MVParagraph("", .sub)
  private var record: NSButton?
  private var none = NSView(), one = NSView(), several = NSView(), pool = NSView()
  private lazy var poolFold = MVRowButton(fold: "testsPool", title: "Pool: devices made for tests", says: "")
  /// A run waited for one of the pool's devices when it was last told, and the fold was opened for it.
  private var isAwaited = false, isOpened = false
  private lazy var fold = MVRowButton(fold: "testsRegression", title: "Turn a flow into a regression test", says: "")

  init(_ subject: TestsSubject, _ runs: TestsRuns, _ goals: TestsGoals, _ back: (NSObject, Selector)) {
    (self.subject, self.runs, self.goals, choice) = (subject, runs, goals, TestsChoice(subject))
    let column = MVPlaceColumn([], MVPageApart)
    page = MVPlacePage(column)
    super.init()
    none = nothing()
    one = under(runs.row(["flows", "", "Each test runs in turn.", "df", "Run"], main: true))
    let shared = "The tests are shared out. One page opens at the end."
    several = under(runs.row(["lanes", "", shared, "", "Run…"], main: true))
    let head = testsHead("Run My Tests", about, back.0, back.1)
    column.addArrangedSubview(head)
    choice.stand(in: column, under: head)
    for part in [choices(), none] { column.addArrangedSubview(part) }
    // its head, what it runs and Run come with the page, and the folds are made a pass after
    MVPlaceMadeLater(column) { [weak self] in self?.folds() ?? NSView() }
    places.onChoose = { [weak self] at in self?.choose(several: at == 1) }
  }

  // MARK: its parts

  /// A row of a card that comes and goes, with the line over it.
  private func under(_ row: NSView) -> NSView { MVPlaceColumn([MVSeparator(), row], 0) }

  private func choices() -> NSView {
    folder.identifier = .init("folder")
    folder.placeholderString = MVWord("A folder of .flow files")
    folder.setAccessibilityLabel(MVWord("Folder"))
    folder.delegate = self
    let plate = MVFieldPlate(folder, nil)
    plate.setContentHuggingPriority(.init(1), for: .horizontal)
    let choose = MVPlaceButton("Choose…", "chooseFolder", self, #selector(chooseFolder))
    let row = NSStackView(views: [plate, choose])
    places.setAccessibilityLabel(MVWord("Runs on"))
    for wide in [row, places] { wide.widthAnchor.constraint(equalToConstant: controlWide).isActive = true }
    let rows = MVPageRows([MVFormRow("Folder", [row]), MVFormRow("Runs on", [places])], 0)
    for run in [one, several] { rows.addArrangedSubview(run) }
    return MVCard(rows, inset)
  }

  /// In Run's place while there is nothing to run: how a person comes by a first test.
  private func nothing() -> NSView {
    let record = MVPlacePrimary("Record", "testsRecord", self, #selector(recordPressed))
    self.record = record
    return MVCard(MVPlaceRow(MVPlaceColumn([MVParagraph("No tests yet", .strong), missing], 4), [record]), 12)
  }

  private func folds() -> NSView {
    pool = MVPlaceColumn([poolPart(), MVSeparator()], 0)
    let turn = poolFold.onPress
    poolFold.onPress = { [weak self] in
      // from here it stands as the person left it
      self?.isOpened = false
      turn?()
    }
    pool.isHidden = !isSeveral
    poolTold()
    let card = MVCard(MVPlaceColumn([pool, regression()], 0), inset)
    // what each of them lacks first
    runs.refresh()
    goals.refresh()
    return card
  }

  /// The pool, whose devices a run on several may have: how many are ready, and under that what it holds and its rows.
  private func poolPart() -> NSView {
    let boot = "Bring each kind up to its target: the pool's own devices first, then new copies."
    let down = "Shut down what the pool booted, and keep its copies to boot again."
    let remove = "Delete the pool's devices and what their apps hold, after you say yes."
    let rows = MVPageRows(
      [
        runs.row(["pool-up", "Boot the Pool", boot, "t", "Boot"]),
        runs.row(["pool-down", "Shut Down the Pool", down, "p", "Shut Down"]),
        runs.row(["pool-remove", "Remove the Pool", remove, "p", "Remove…"])
      ], MVPageWords)
    let what = quietParagraph(
      "Appdyno's own simulators and emulators, copies made to run tests side by side. Your devices stay as they are.")
    let holds = MVPlaceColumn([what, runs.pool.view, rows], 8)
    holds.setCustomSpacing(16, after: runs.pool.view)
    return poolFold.over(holds)
  }

  /// The pool was told anew: its fold says how many are ready, and opens by itself while a run waits for one, as a
  /// person then asks who has them.
  func poolTold() {
    poolFold.tells = runs.pool.stands
    let waits = runs.pool.isAwaited
    if waits == isAwaited { return }
    isAwaited = waits
    if waits ? poolFold.open : !isOpened { return }
    poolFold.open = waits
    poolFold.onPress?()
    isOpened = waits
  }

  private func regression() -> NSView {
    let says =
      "Add the flow to your project, remove sensitive values, fix unreliable steps and end with a check. "
      + "Then confirm that the test passes twice in a row, and copy its command for CI."
    let act = goals.act(.test) { name, owner, press in
      let button = MVPlacePrimary("Make the Test", name, owner, press)
      button.quiet = true
      return button
    }
    let choose = MVPlaceButton("Choose Flow…", "flow:" + TestsGoal.test.rawValue, self, #selector(chooseFlow))
    // a file's path is a person's own
    MVHoldContent(file)
    file.lineBreakMode = .byTruncatingMiddle
    return fold.over(MVPlaceColumn([quietParagraph(says), MVPageButtons([choose, act.button]), file, act.note], 8))
  }

  // MARK: what it shows

  func refresh() {
    if folder.stringValue != subject.folder { folder.stringValue = subject.folder }
    // a test names its app itself, and a run on several devices needs none of the one chosen
    choice.refresh(isSeveral ? nil : subject.asksOfDevice)
    about.stringValue = MVWord(
      isSeveral ? "Runs on the devices you pick, side by side." : "Runs on the device chosen here.")
    let isEmpty = subject.folder.isEmpty || subject.told.flows == 0
    let away = "This folder has no .flow file. Record a test, or choose another folder."
    let start = "Record one on the device, or choose a folder of .flow files."
    missing.stringValue = MVWord(subject.folder.isEmpty ? start : away)
    none.isHidden = !isEmpty || runs.underWay.contains(isSeveral ? "lanes" : "flows")
    one.isHidden = isSeveral || !none.isHidden
    self.several.isHidden = !isSeveral || !none.isHidden
    pool.isHidden = !isSeveral
    record?.isEnabled = subject.isShown
    record?.toolTip = subject.isShown ? nil : MVWord("Needs a running device")
    file.stringValue = goals.flow ?? MVWord("No flow chosen")
    file.toolTip = goals.flow
  }

  func choose(several: Bool) {
    places.chosen = several ? 1 : 0
    if several == isSeveral { return }
    isSeveral = several
    refresh()
    onSeveral?()
  }

  // MARK: what is pressed

  func controlTextDidChange(_: Notification) {
    subject.folder = folder.stringValue.trimmingCharacters(in: .whitespaces)
    subject.onType?()
  }

  func controlTextDidEndEditing(_: Notification) { subject.onChange?() }

  @objc private func recordPressed(_: Any?) { subject.onRecord?() }

  @objc private func chooseFlow(_: Any?) { goals.pickFlow(for: .test, in: page.window) }

  /// A panel takes the keyboard, which a window kept behind never does.
  @objc private func chooseFolder(_: Any?) {
    if MVPlaceIsBehind() { MVOpenOutside("folder panel") }
    guard let window = page.window, !MVPlaceIsBehind() else { return }
    let panel = NSOpenPanel()
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.beginSheetModal(for: window) { [weak self] answer in
      guard answer == .OK, let path = panel.url?.path else { return }
      self?.subject.folder = path
      self?.subject.onChange?()
    }
  }
}
