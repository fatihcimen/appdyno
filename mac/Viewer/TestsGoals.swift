// The goals Tests opens on the device: the button of each, what it waits for, and the note where another goal is open.
import AppKit
import UniformTypeIdentifiers

/// A goal, by the parent's name for it, with its title there.
enum TestsGoal: String {
  case bug = "reproduce_bug"
  case slower = "check_slowdown"
  case test = "make_regression_test"

  var title: String {
    switch self {
    case .bug: "Reproduce a bug"
    case .slower: "Did this change slow it down?"
    case .test: "Turn this flow into a regression test"
    }
  }
}

/// A goal on its page: what opens it, and under it what is said where another goal is open on the device.
@MainActor final class TestsGoalAct {
  let button: MVAccentButton, note: NSView
  fileprivate let other = MVParagraph("", .callout)

  fileprivate init(_ goal: TestsGoal, _ button: MVAccentButton, _ owner: AnyObject, _ reopen: Selector) {
    self.button = button
    // a goal's title is said before it comes here
    MVHoldContent(other)
    let again = MVPlaceButton("Close It and Open This One", "reopen:" + goal.rawValue, owner, reopen)
    note = MVPlaceColumn([other, MVPageButtons([again])], 8)
    note.isHidden = true
  }
}

@MainActor final class TestsGoals: NSObject {
  var onOpen: (([AnyHashable: Any]) -> Void)?
  /// The flow a regression test is made of.
  private(set) var flow: String?
  private let subject: TestsSubject
  private var acts: [TestsGoal: TestsGoalAct] = [:]
  private var asked: TestsGoal?
  /// The one whose button was pressed, until the parent says how it stands: its button says so, and asks no more.
  private var waits: TestsGoal?
  /// The step a comparison was asked to go on from: the new build's measure, or none for one begun anew.
  private var from: String?
  /// The goal open on each device, as the parent told it last.
  private var told: [String: GoalTold] = [:]

  init(_ subject: TestsSubject) { self.subject = subject }

  typealias Make = (_ name: String, _ owner: AnyObject, _ press: Selector) -> MVAccentButton

  /// What opens a goal, made by its page.
  func act(_ goal: TestsGoal, _ make: Make) -> TestsGoalAct {
    let button = make("goal:" + goal.rawValue, self, #selector(pressed))
    let act = TestsGoalAct(goal, button, self, #selector(reopen))
    acts[goal] = act
    return act
  }

  func refresh() {
    for (goal, act) in acts {
      let lack = subject.isShown ? goal == .test && flow == nil ? "Needs a flow" : nil : "Needs a running device"
      if goal == .slower { continue }
      act.button.isEnabled = lack == nil && goal != waits
      act.button.toolTip = lack.map(MVWord)
      if goal == .bug { act.button.title = MVWord(goal == waits ? "Starting…" : "Start Recording") }
    }
  }

  /// What its page's own button of a comparison does, which is not the same at each step of it.
  var onCompare: (() -> Void)?

  @objc private func pressed(_ sender: NSButton) {
    guard let goal = acts.first(where: { $1.button === sender })?.key else { return }
    if goal == .slower { onCompare?() } else { open(goal) }
  }

  func open(_ goal: TestsGoal) {
    guard subject.isShown, let serial = subject.serial, goal != .test || flow != nil, waits == nil else { return }
    var ask: [AnyHashable: Any] = ["op": "hub", "action": "path", "do": "open", "serial": serial, "path": goal.rawValue]
    // its first steps are done by the press: the app started again and what a person does recorded, or a build measured
    if goal != .test { (ask["do"], waits) = ("begin", goal) }
    // the app its page names; with none, the parent takes the one in front
    if !subject.app.isEmpty { ask["app"] = subject.app }
    subject.keepApp()
    if goal == .slower {
      ask["measure"] = subject.measure
      if let from { ask["step"] = from }
    }
    if goal == .test { ask["flow"] = flow }
    asked = goal
    for act in acts.values { act.note.isHidden = true }
    refresh()
    onOpen?(ask)
  }

  // MARK: a comparison, followed on its own page

  /// The comparison open on the device of the app and the measure chosen; of any app, where none is.
  var comparison: GoalTold? {
    guard let goal = subject.serial.flatMap({ told[$0] }), goal.path == TestsGoal.slower.rawValue else { return nil }
    let isIts = subject.app.isEmpty || goal.app == nil || goal.app == subject.app
    return isIts && goal.measure == subject.measure ? goal : nil
  }

  /// The step of it under way, from the press on.
  var comparing: String? {
    if let doing = comparison?.doing { return doing }
    return waits == .slower ? from ?? "measure-before" : nil
  }

  /// Whether a build is measured on that device now, whatever app and measure the page has chosen since.
  func measures(_ serial: String) -> Bool { told[serial]?.doing?.hasPrefix("measure-") == true }

  /// One begun with the build that is there now, or gone on with by measuring the new one.
  func compare(from step: String?) {
    if comparing != nil { return }
    from = step
    open(.slower)
  }

  func show(_ view: [AnyHashable: Any]?, of serial: String) {
    let goal = view.map(GoalTold.init)
    told[serial] = goal
    // a word that came between the press and its answer is none of that answer
    if waits == .slower, serial == subject.serial, goal?.doing != nil || goal?.failed != nil { waits = nil }
  }

  /// The parent said how a goal stands, or why it does not: what was pressed waits no more.
  func heard() {
    if waits == nil { return }
    waits = nil
    refresh()
  }

  func heardOther(_ path: String) {
    heard()
    guard let asked, let act = acts[asked] else { return }
    let title = TestsGoal(rawValue: path)?.title ?? path
    act.other.stringValue = MVFormat("%@ is open on this device.", [MVWord(title)])
    act.note.isHidden = false
  }

  /// The goal open on the device is closed first: the parent takes the two in the order they are sent.
  @objc private func reopen(_ sender: NSButton) {
    let name = sender.identifier?.rawValue.dropFirst("reopen:".count) ?? ""
    guard let goal = TestsGoal(rawValue: String(name)), subject.isShown, let serial = subject.serial else { return }
    MVEmit(["op": "hub", "action": "path", "do": "close", "serial": serial])
    open(goal)
  }

  // MARK: a goal's flow

  func choose(_ file: String, for goal: TestsGoal) {
    if goal == .slower { subject.measure = file } else { flow = file }
    subject.onChange?()
  }

  /// A panel takes the keyboard, which a window kept behind never does: a test gives the file as a person would pick
  /// it.
  func pickFlow(for goal: TestsGoal, in window: NSWindow?) {
    if MVPlaceIsBehind() { MVOpenOutside("flow panel") }
    guard let window, !MVPlaceIsBehind() else { return }
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [UTType(filenameExtension: "flow")].compactMap { $0 }
    panel.beginSheetModal(for: window) { [weak self] answer in
      if answer == .OK, let file = panel.url?.path { self?.choose(file, for: goal) }
    }
  }
}
