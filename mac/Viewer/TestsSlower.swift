// Did the App Get Slower?: what to measure two builds by, what they came to once both are measured, and what compares
// two in one go; in a fold the same step by step, for who installs each build, and in another every other measure.
import AppKit

private let choiceWide = 360.0, inset = 4.0
/// The parent's name for the step that measures the new build, which its comparison with the old one follows.
private let measuresNew = "measure-after"

/// A step of a page that comes in passes, as `MVInPasses` takes one: plain closures in an array are not blocks.
private typealias TestsPass = @convention(block) () -> Void

@MainActor final class TestsSlowerPage: NSObject {
  let page: NSScrollView, choice: TestsChoice
  private let subject: TestsSubject, runs: TestsRuns, goals: TestsGoals
  private let measures = MVSegments(
    names: ["measure:launch", "measure:scroll", "measure:flow"], titles: ["Launch Time", "Scrolling", "A Flow…"])
  private let file = MVParagraph("", .sub), answer = MVPlaceColumn([], 0), next = MVText("Two Builds", .title)
  private let builds: TestsBuildsCard
  private lazy var byHand = MVRowButton(fold: "testsByHand", title: "Install the builds yourself", says: "")
  /// The comparison the fold was opened for by itself, and whether a step of it was under way then: put away by its
  /// person, it stays so until another step is.
  private var openedFor: String?, wasStepping = false
  private lazy var steps = MVNewStepper()
  /// The steps as they stand.
  private(set) var shown: [[AnyHashable: Any]] = []
  private var flow = NSView(), act: TestsGoalAct?, answered: TestsAnswer?
  private lazy var fold = MVRowButton(fold: "testsMeasures", title: "Other measurements", says: "")
  private let others = MVPlaceColumn([], 0)

  init(_ subject: TestsSubject, _ runs: TestsRuns, _ goals: TestsGoals, _ back: (NSObject, Selector)) {
    (self.subject, self.runs, self.goals, choice) = (subject, runs, goals, TestsChoice(subject))
    builds = TestsBuildsCard(subject, goals)
    let column = MVPlaceColumn([], MVPageApart)
    page = MVPlacePage(column)
    super.init()
    let about = quietParagraph("Measures two builds the same way and says the difference.", .body)
    let head = testsHead("Did the App Get Slower?", about, back.0, back.1)
    column.addArrangedSubview(head)
    choice.stand(in: column, under: head)
    let compares = MVPlaceColumn([next, builds.view], 8)
    for part in [what(), answer, compares] { column.addArrangedSubview(part) }
    // what was found comes with the page, the builds to measure next a pass after, and the folds are made in one more
    MVPlaceLater(column, 5)
    MVPlaceMadeLater(column) { [weak self] in self?.folds() ?? NSView() }
    measures.onChoose = { [weak self] at in self?.measure(at) }
  }

  // MARK: its parts

  /// What two builds are measured by.
  private func what() -> NSView {
    measures.setAccessibilityLabel(MVWord("What to measure"))
    measures.widthAnchor.constraint(equalToConstant: choiceWide).isActive = true
    let choose = MVPlaceButton("Choose Flow…", "flow:" + TestsGoal.slower.rawValue, self, #selector(chooseFlow))
    MVHoldContent(file)
    file.lineBreakMode = .byTruncatingMiddle
    file.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    flow = MVPageButtons([choose, file])
    return MVPlaceColumn([MVPageButtons([measures]), flow], 8)
  }

  private func folds() -> NSView {
    let folded = fold.over(others), turned = fold.onPress
    // its rows are made as it is first opened: few come for them, and all of them at once are a long pass
    fold.onPress = { [weak self] in
      turned?()
      self?.fill()
    }
    let card = MVCard(MVPlaceColumn([byHand.over(comparison()), folded], 0), inset)
    refresh()
    return card
  }

  private func comparison() -> NSView {
    let act = goals.act(.slower) { name, owner, press in
      MVPlacePrimary("Measure Launch Time", name, owner, press)
    }
    act.button.quiet = true
    self.act = act
    goals.onCompare = { [weak self] in
      if let self { goals.compare(from: isNext ? measuresNew : nil) }
    }
    let says = quietParagraph("Measures restart the app.")
    return MVPlaceColumn([steps, MVPlaceRow(says, [act.button]), act.note], 12)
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
    choice.refresh(subject.asks)
    let compared = compared, isAnswered = compared?.isAnswered == true
    showAnswer(isAnswered ? compared : nil)
    next.stringValue = MVWord(isAnswered ? "Compare Another Build" : "Two Builds")
    builds.refresh(isAnswered: isAnswered)
    openByHand()
    shown = items()
    guard let button = act?.button else { return }
    steps.showItems(shown)
    let isReady = !isNext || isInstalled
    button.title = MVWord(isNext ? "Measure the New Build" : measure.begins)
    button.isEnabled = subject.isShown && goals.comparing == nil && isReady
    button.toolTip =
      !subject.isShown ? MVWord("Needs a running device") : isReady ? nil : MVWord("Install the new build first")
  }

  // MARK: how far it is

  /// What was measured before by what is chosen now.
  private var compared: TestsCompared? { subject.told.compared.flatMap { $0.asked == subject.measure ? $0 : nil } }
  /// The comparison followed step by step, and the step of it under way: one that installs both builds has its card.
  private var stepped: GoalTold? { goals.isWhole ? nil : goals.comparison }
  private var stepping: String? { goals.isWhole ? nil : goals.comparing }
  /// Nothing of a comparison is under way or was refused: it stands at its first step, or its answer is there.
  private var isFresh: Bool {
    if stepping != nil || stepped?.failed != nil { return false }
    return compared?.isAnswered == true || !hasOld
  }
  private var hasOld: Bool { compared != nil || stepped?.isDone("measure-before") == true }
  /// The next measure is the new build's.
  private var isNext: Bool { !isFresh && hasOld && stepping != "measure-before" }
  /// The new build is there: as the goal noticed it, or by the person's word where no goal looked for it.
  private var isInstalled: Bool { stepped?.isDone("install") ?? hasOld }

  /// A comparison its person goes through step by step is not hidden from them.
  private func openByHand() {
    let begins = stepping != nil && !wasStepping
    wasStepping = stepping != nil
    guard let stepped, !isFresh, begins || openedFor != stepped.began else { return }
    openedFor = stepped.began
    byHand.open = true
    byHand.onPress?()
  }

  /// The steps, each done, the one to do now, under way or later: after an answer they are another comparison's.
  private func items() -> [[AnyHashable: Any]] {
    let all = [
      ("measure-before", "Measure the old build", "Three runs make the baseline that the new build is compared with."),
      ("install", "Install the new build", "Install it yourself, or give your agent the file."),
      (measuresNew, "Measure the new build", "The same measure on the same device."),
      ("verdict", "The result", "Says whether the app got slower, or why that cannot be decided.")
    ]
    let goal = stepped, doing = stepping, failed = goal?.failed
    let isDone = all.map { id, _, _ in
      if isFresh || id == failed { return false }
      return id == "measure-before" ? hasOld : id == "install" ? hasOld && isInstalled : goal?.isDone(id) == true
    }
    let now = all.firstIndex { $0.0 == doing } ?? isDone.firstIndex(of: false) ?? all.count
    return all.enumerated().map { at, step in
      let isUnder = at == now && doing != nil
      var item: [AnyHashable: Any] = [
        "title": MVWord(step.1), "detail": isUnder ? goal?.underWay ?? MVWord("Under way…") : MVWord(step.2),
        "state": at < now ? "done" : at > now ? "later" : isUnder ? "runs" : "now"
      ]
      if step.0 == failed, doing == nil { (item["wrong"], item["state"]) = (goal?.why, "failed") }
      return item
    }
  }

  /// Made anew only as what it says changes: a run tells the page often, and its buttons keep the keyboard.
  private func showAnswer(_ compared: TestsCompared?) {
    if let compared, answered?.says(compared) == true { return }
    for old in answer.arrangedSubviews { old.removeFromSuperview() }
    answer.isHidden = compared == nil
    answered = compared.map { TestsAnswer($0, self, why: #selector(findWhy), again: #selector(again)) }
    if let answered { answer.addArrangedSubview(answered.view) }
  }

  // MARK: its two builds

  /// Whether what was read of a file chose another app.
  func heardBuilds(_ told: Told) -> Bool { builds.chosen.heard(told) }
  func choose(_ file: String?, for side: TestsSide) { builds.choose(file, for: side) }
  var shownOfBuilds: [[AnyHashable: Any]] { builds.shown }
  /// What is on the device may be another by now.
  func stands() { builds.chosen.forget() }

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

  @objc private func again(_: Any?) { goals.compare(from: measuresNew) }
}
