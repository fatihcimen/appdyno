// Did the App Get Slower?: what to measure two builds by, what they came to once both are measured, the steps of a
// comparison and what begins one; and in a fold every other measure there is, each a command.
import AppKit

private let choiceWide = 360.0

/// A step of a page that comes in passes, as `MVInPasses` takes one: plain closures in an array are not blocks.
private typealias TestsPass = @convention(block) () -> Void

@MainActor final class TestsSlowerPage: NSObject {
  let page: NSScrollView
  private let subject: TestsSubject, runs: TestsRuns, goals: TestsGoals
  private let about = quietParagraph("", .body)
  private let measures = MVSegments(
    names: ["measure:launch", "measure:scroll", "measure:flow"], titles: ["Launch Time", "Scrolling", "A Flow…"])
  private let file = MVParagraph("", .sub), answer = MVPlaceColumn([], 0), next = MVText("Steps", .title)
  private let steps = MVNewStepper()
  private var flow = NSView(), begin = NSView(), act: TestsGoalAct?, answered: TestsAnswer?
  private let fold = MVRowButton(fold: "testsMeasures", title: "Other measurements", says: "")
  private let others = MVPlaceColumn([], 0)

  init(_ subject: TestsSubject, _ runs: TestsRuns, _ goals: TestsGoals, _ back: (NSObject, Selector)) {
    (self.subject, self.runs, self.goals) = (subject, runs, goals)
    let column = MVPlaceColumn([], MVPageApart)
    page = MVPlacePage(column)
    super.init()
    // an app's id and a device's name are their own
    MVHoldContent(about)
    let head = testsHead("Did the App Get Slower?", about, back.0, back.1)
    begin = comparison()
    let folded = fold.over(others)
    for part in [head, choice(), answer, begin, folded] { column.addArrangedSubview(part) }
    column.setCustomSpacing(16, after: head)
    MVPlaceLater(column, 4)
    measures.onChoose = { [weak self] at in self?.measure(at) }
    // its rows are made as it is first opened: few come for them, and all of them at once are a long pass
    let turned = fold.onPress
    fold.onPress = { [weak self] in
      turned?()
      self?.fill()
    }
  }

  // MARK: its parts

  private func choice() -> NSView {
    measures.setAccessibilityLabel(MVWord("What to measure"))
    measures.widthAnchor.constraint(equalToConstant: choiceWide).isActive = true
    let choose = MVPlaceButton("Choose Flow…", "flow:" + TestsGoal.slower.rawValue, self, #selector(chooseFlow))
    MVHoldContent(file)
    file.lineBreakMode = .byTruncatingMiddle
    file.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    flow = MVPageButtons([choose, file])
    return MVPlaceColumn([MVPageButtons([measures]), flow], 8)
  }

  private func comparison() -> NSView {
    let act = goals.act(.slower) { name, owner, press in
      MVPlacePrimary("Measure Launch Time", name, owner, press)
    }
    self.act = act
    let says = quietParagraph("The steps stand beside the device, each ticked once it is done.")
    let card = MVCardInset(MVPlaceColumn([steps, MVPlaceRow(says, [act.button]), act.note], 12), 12, 16)
    return MVPlaceColumn([next, card], 8)
  }

  /// Every other measure, a command a row, two a pass; `then` once they all stand.
  private func fill(then: @escaping TestsPass = {}) {
    if !fold.open || !others.arrangedSubviews.isEmpty {
      MVInPasses([then])
      return
    }
    let about = [
      [
        "survey", "Measure Everything",
        "Run each performance measure on the device in turn, then gather the results in one report page. "
          + "The app restarts.", "ad", "Start"
      ],
      [
        "measure", "Measure While I Test",
        "Watch the app while you run your own tests elsewhere, until you stop it.", "ad", "Start"
      ],
      ["baseline", "Save as Baseline", "Keep the newest runs as what later ones are compared with.", "a", "Save"],
      ["compare", "Compare with Baseline", "Say whether the newest runs got worse.", "a", "Compare"],
      ["why", "Find Out Why", "Find a regression's cause on the device.", "a", "Find Out"],
      ["timeline", "Timeline", "Keep video, touches, frames and requests on one clock for 30 s.", "ad", "Record"],
      [
        "flight", "Flight Recorder",
        "Keep the last seconds of the app, saved on a crash or a stall, until you stop it.", "ad", "Start"
      ],
      ["dashboard", "Dashboard", "Write one page of what was measured, and open it.", "", "Create"]
    ]
    let rows = MVPageRows([], MVPageWords)
    others.addArrangedSubview(rows)
    let steps: [TestsPass] = stride(from: 0, to: about.count, by: 2).map { from in
      { [weak self, weak rows] in
        guard let self, let rows else { return }
        for one in about[from..<min(from + 2, about.count)] {
          if !rows.arrangedSubviews.isEmpty { rows.addArrangedSubview(MVIndented(MVSeparator(), MVPageWords)) }
          rows.addArrangedSubview(runs.row(one))
        }
        runs.refresh()
      }
    }
    MVInPasses(steps + [then])
  }

  // MARK: what it shows

  func refresh() {
    let isFlow = subject.measure.hasSuffix(".flow"), measure = TestsMeasure(of: subject.measure)
    measures.chosen = isFlow ? 2 : subject.measure == "scroll" ? 1 : 0
    file.stringValue = isFlow ? subject.measure : ""
    file.toolTip = file.stringValue
    flow.isHidden = !isFlow
    act?.button.title = MVWord(measure.begins)
    about.stringValue = subject.measured
    let compared = subject.told.compared.flatMap { $0.asked == subject.measure ? $0 : nil }
    let isAnswered = compared?.isAnswered == true
    showAnswer(isAnswered ? compared : nil)
    act?.button.quiet = isAnswered
    next.stringValue = MVWord(isAnswered ? "Compare Another Build" : "Steps")
    let (old, new) = compared == nil ? ("now", "later") : ("done", "now")
    steps.showItems([
      item("Measure the old build", "Three runs make the baseline that the new build is compared with.", old),
      item("Install the new build", "Install it yourself, or give your agent the file.", new),
      item("Measure the new build", "The same measure on the same device.", "later"),
      item("The result", "Says whether the app got slower, or why that cannot be decided.", "later")
    ])
  }

  private func item(_ title: String, _ detail: String, _ state: String) -> [AnyHashable: Any] {
    ["title": MVWord(title), "detail": MVWord(detail), "state": state]
  }

  /// Made anew only as what it says changes: a run tells the page often, and its buttons keep the keyboard.
  private func showAnswer(_ compared: TestsCompared?) {
    if let compared, answered?.says(compared) == true { return }
    for old in answer.arrangedSubviews { old.removeFromSuperview() }
    answer.isHidden = compared == nil
    answered = compared.map { TestsAnswer($0, self, why: #selector(findWhy), again: #selector(again)) }
    if let answered { answer.addArrangedSubview(answered.view) }
  }

  /// The goal's own part, in sight; nil till it has come.
  func goal() -> NSView? { begin.window == nil ? nil : begin }

  // MARK: what is pressed

  private func measure(_ at: Int) {
    if at < 2 {
      subject.measure = at == 1 ? "scroll" : "launch"
      subject.onChange?()
    } else {
      // the choice stands where it stood until a file is picked
      refresh()
      goals.pickFlow(for: .slower, in: page.window)
    }
  }

  @objc private func chooseFlow(_: Any?) { goals.pickFlow(for: .slower, in: page.window) }

  /// The command that finds a cause, run by its own row, where what it says and its page then stand.
  @objc private func findWhy(_: Any?) {
    fold.open = true
    others.superview?.isHidden = false
    fill { [weak self] in self?.runWhy() }
  }

  private func runWhy() {
    guard let row = runs.rows.rowNamed("why") else { return }
    page.layoutSubtreeIfNeeded()
    row.view.scrollToVisible(row.view.bounds)
    MVPointOut(row.view)
    if row.running == nil { row.button.performClick(nil) }
  }

  @objc private func again(_: Any?) { subject.onMeasure?() }
}
