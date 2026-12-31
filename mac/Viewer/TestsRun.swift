// Run My Tests: a folder of flows, run on the device chosen or on several at once. The pool stands here alone, where
// several devices are what it is for; and a flow is made a regression test in a fold, as few come for that.
import AppKit

private let controlWide = 320.0

@MainActor final class TestsRunPage: NSObject, NSTextFieldDelegate {
  let page: NSScrollView
  /// Its tests run on several devices, where the pool stands.
  private(set) var isSeveral = false
  /// The part that has the pool came or went.
  var onSeveral: (() -> Void)?
  private let subject: TestsSubject, runs: TestsRuns, goals: TestsGoals
  private let about = quietParagraph("", .body), folder = NSTextField(string: "")
  private let places = MVSegments(names: ["on:one", "on:several"], titles: ["This Device", "Several Devices"])
  private let missing = quietParagraph("", .body), file = MVParagraph("", .sub)
  private var record: NSButton?
  private var none = NSView(), one = NSView(), several = NSView()
  private let fold = MVRowButton(fold: "testsRegression", title: "Turn a flow into a regression test", says: "")
  private var test = NSView()

  init(_ subject: TestsSubject, _ runs: TestsRuns, _ goals: TestsGoals, _ back: (NSObject, Selector)) {
    (self.subject, self.runs, self.goals) = (subject, runs, goals)
    let column = MVPlaceColumn([], MVPageApart)
    page = MVPlacePage(column)
    super.init()
    // the device's name is its own
    MVHoldContent(about)
    none = nothing()
    one = rowsCard([
      runs.row(["flows", "Run Flows", "Replay every flow in the folder on the device.", "df", "Run"], main: true)
    ])
    several = lanes()
    let head = testsHead("Run My Tests", about, back.0, back.1)
    for part in [head, choices(), none, one, several, regression()] { column.addArrangedSubview(part) }
    column.setCustomSpacing(16, after: head)
    // its head, what it runs and Run come with the page, and the rest a part a pass after
    MVPlaceLater(column, 4)
    places.onChoose = { [weak self] at in self?.choose(several: at == 1) }
  }

  // MARK: its parts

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
    return MVFormBox([MVFormRow("Folder", [row]), MVFormRow("Runs on", [places])])
  }

  /// In Run's place while there is nothing to run: how a person comes by a first test.
  private func nothing() -> NSView {
    let record = MVPlacePrimary("Record a Test", "testsRecord", self, #selector(recordPressed))
    self.record = record
    return MVCard(MVPlaceRow(MVPlaceColumn([MVParagraph("No tests yet", .strong), missing], 4), [record]), 12)
  }

  /// A run on several devices, asked in its sheet, and the pool whose devices it may run on.
  private func lanes() -> NSView {
    let share = "Share the folder's flows among the devices you pick, and open one page at the end."
    let run = rowsCard([runs.row(["lanes", "Run on Several Devices", share, "", "Run…"], main: true)])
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
      "appdyno's own simulators and emulators, copies made to run tests side by side. Your devices stay as they are.")
    let pool = MVPageSection("Pool", [what, runs.pool.view, rows])
    pool.setCustomSpacing(16, after: runs.pool.view)
    return MVPlaceColumn([run, pool], MVPageApart)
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
    test = MVPlaceColumn([quietParagraph(says), MVPageButtons([choose, act.button]), file, act.note], 8)
    return fold.over(test)
  }

  // MARK: what it shows

  func refresh() {
    if folder.stringValue != subject.folder { folder.stringValue = subject.folder }
    let runsOn = subject.name.map { MVFormat("Runs on %@, the device chosen in Tests.", [$0]) }
    let several = MVWord("Runs on the devices you pick, side by side.")
    about.stringValue = isSeveral ? several : runsOn ?? MVWord("Choose a device in Tests first.")
    let isEmpty = subject.folder.isEmpty || subject.told.flows == 0
    let away = "This folder has no .flow file. Record a test, or choose another folder."
    let start = "Record one on the device, or choose a folder of .flow files."
    missing.stringValue = MVWord(subject.folder.isEmpty ? start : away)
    none.isHidden = isSeveral || !isEmpty || runs.underWay.contains("flows")
    one.isHidden = isSeveral || !none.isHidden
    self.several.isHidden = !isSeveral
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

  /// The fold's own goal, in sight; nil till it has come.
  func unfold() -> NSView? {
    if !fold.open { fold.performClick(nil) }
    return fold.window == nil ? nil : test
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
