// A goal's steps beside the device it is followed on. Each ticks by what the parent reads on the device and in the
// goal's folder, never by a click here: a step's button asks the parent to do it, as an agent would, and another opens
// the pane a person does it in.
import AppKit

private let margin = 14.0

/// A pane of the Inspector a step opens, by the parent's name for it, with the words on its button.
private enum StepPane: String {
  case apps, flow, perf

  var index: Int {
    switch self {
    case .apps: MVPaneApps
    case .flow: MVPaneFlow
    case .perf: MVPanePerf
    }
  }
  var opens: String {
    switch self {
    case .apps: "Open Apps"
    case .flow: "Open Recording"
    case .perf: "Open Performance"
    }
  }
}

/// A step as the parent tells it.
private struct GoalStep {
  let id: String
  /// What stands in its line, in English: what was read of it once done, and why it is asked before that.
  let title: String, why: String, said: String?
  /// The words on its button; and a command, the person's own to take.
  let act: String?, command: String?
  let pane: StepPane?
  let isDone: Bool, isOptional: Bool
  /// Whether what it names is seen on this kind of device in a run that is written down, and when.
  private let seen: Told?

  init(_ told: Any) {
    let step = Told(told)
    (id, title, why) = (step.words("id") ?? "", step.words("title") ?? "", step.words("why") ?? "")
    (said, act, command) = (step.words("said"), step.words("act"), step.words("command"))
    pane = step.words("pane").flatMap(StepPane.init)
    (isDone, isOptional) = (step.flag("done") ?? false, step.flag("optional") ?? false)
    seen = step.all["seen"] is NSDictionary ? step["seen"] : nil
  }

  /// Done again by its button once done: a replay, two runs, the page written anew and opened.
  var isAgain: Bool { ["replay", "twice", "bundle"].contains(id) }

  var seenLine: String? {
    guard let seen else { return nil }
    let what = MVWord(seen.words("what") ?? "")
    if seen.flag("verified") != true { return MVFormat("%@: supported, not yet run on this kind of device", [what]) }
    return MVFormat("%@: verified on this kind of device, %@", [what, seen.words("date") ?? ""])
  }

  /// Its lines under its title: `isNow`, the one to do now; `isDoing`, under way.
  func lines(isNow: Bool, isDoing: Bool) -> [String] {
    [
      isDoing ? MVWord("Under way…") : nil, said.map(MVSentence) ?? (isNow ? MVSentence(why) : nil),
      // a command is the person's own words to take: said as it is
      isNow ? seenLine : nil, isDone ? nil : command
    ].compactMap { $0 }
  }
}

/// The goal as the parent says it stands.
private struct GoalTold {
  let path: String, title: String, folder: String?, doing: String?
  let steps: [GoalStep]

  init(_ told: Any) {
    let goal = Told(told)
    (path, title) = (goal.words("path") ?? "", goal.words("title") ?? "")
    (folder, doing) = (goal.words("dir"), goal.words("doing"))
    steps = goal.list("steps").filter { $0 is NSDictionary }.map(GoalStep.init)
  }
}

/// Its page starts at its top.
private final class PathPage: NSView {
  override var isFlipped: Bool { true }
}

/// The page a step writes opens once that step has been under way and is done.
private enum PageOpening { case notAsked, asked, underWay }

@objc @implementation extension MVPathPane {
  var onPane: ((Int) -> Void)?
  var items: [[AnyHashable: Any]] { shown }

  private final let title = MVParagraph("", .title), folder = MVCodeText("")
  private final let shows = MVPlaceButton("Show Folder", "goalFolder", NSNull(), #selector(showFolder))
  private final let steps = MVNewStepper()
  private final var shown: [[AnyHashable: Any]] = []
  @nonobjc private final var goal: GoalTold?
  private final var serial = ""
  @nonobjc private final var opening = PageOpening.notAsked

  override init(frame: NSRect) {
    super.init(frame: frame)
    shows.target = self
    let buttons = NSStackView(views: [shows, MVPlaceButton("Close Goal", "closeGoal", self, #selector(closeGoal))])
    buttons.spacing = 8
    let column = MVPlaceColumn([title, folder, buttons, MVCard(steps, 6)], 10), scroll = NSScrollView()
    scroll.drawsBackground = false
    scroll.hasVerticalScroller = true
    scroll.autohidesScrollers = true
    let page = PathPage(), clip = scroll.contentView
    for part in [scroll, page, column] { part.translatesAutoresizingMaskIntoConstraints = false }
    page.addSubview(column)
    scroll.documentView = page
    addSubview(scroll)
    NSLayoutConstraint.activate([
      scroll.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor),
      scroll.leadingAnchor.constraint(equalTo: leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
      scroll.bottomAnchor.constraint(equalTo: bottomAnchor),
      page.topAnchor.constraint(equalTo: clip.topAnchor),
      page.leadingAnchor.constraint(equalTo: clip.leadingAnchor),
      page.trailingAnchor.constraint(equalTo: clip.trailingAnchor),
      column.topAnchor.constraint(equalTo: page.topAnchor, constant: margin),
      column.leadingAnchor.constraint(equalTo: page.leadingAnchor, constant: margin),
      column.trailingAnchor.constraint(equalTo: page.trailingAnchor, constant: -margin),
      column.bottomAnchor.constraint(equalTo: page.bottomAnchor, constant: -margin)
    ])
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func show(_ view: [AnyHashable: Any]?, serial: String) {
    self.serial = serial
    goal = view.map(GoalTold.init)
    guard let goal else { return }
    title.stringValue = goal.title
    let folder = goal.folder ?? ""
    self.folder.stringValue = (folder as NSString).abbreviatingWithTildeInPath
    // the folder is made by the first step that writes in it
    shows.isHidden = !FileManager.default.fileExists(atPath: folder)
    // the first not done is the one to do now; one that may be left out never is
    let now = goal.steps.firstIndex { !$0.isDone && !$0.isOptional }
    shown = goal.steps.enumerated().map { item($1, isNow: $0 == now, in: goal) }
    steps.showItems(shown)
    for step in goal.steps where step.id == "bundle" { openPage(step, in: goal) }
  }

  /// A step as the list of steps takes one.
  @nonobjc private final func item(_ step: GoalStep, isNow: Bool, in goal: GoalTold) -> [AnyHashable: Any] {
    let lines = step.lines(isNow: isNow, isDoing: step.id == goal.doing), title = MVWord(step.title)
    var item: [AnyHashable: Any] = [
      "title": step.isOptional ? MVFormat("%@ (optional)", [title]) : title,
      "state": step.isDone ? "done" : isNow ? "now" : "later", "detail": lines.joined(separator: "\n")
    ]
    let buttons = buttons(of: step, isNow: isNow, waits: goal.doing != nil)
    if !buttons.isEmpty {
      let row = NSStackView(views: buttons)
      row.spacing = 6
      item["below"] = row
    }
    return item
  }

  /// The one that does it, and the one that opens the pane it is done in.
  @nonobjc private final func buttons(of step: GoalStep, isNow: Bool, waits: Bool) -> [NSButton] {
    var buttons: [NSButton] = []
    if let act = step.act, !step.isDone || step.isAgain {
      let name = "step:" + step.id
      let does = isNow
        ? MVPlacePrimary(act, name, self, #selector(stepClicked))
        : MVPlaceButton(act, name, self, #selector(stepClicked))
      does.isEnabled = !waits
      buttons.append(does)
    }
    if let pane = step.pane, !step.isDone {
      buttons.append(MVPlaceButton(pane.opens, "pane:" + step.id, self, #selector(paneClicked)))
    }
    return buttons
  }

  /// The page asked for opens as the step that writes it is done.
  @nonobjc private final func openPage(_ step: GoalStep, in goal: GoalTold) {
    if opening == .notAsked { return }
    if step.id == goal.doing {
      opening = .underWay
    } else if opening == .underWay {
      opening = .notAsked
      if step.isDone, let folder = goal.folder { MVOpenPage((folder as NSString).appendingPathComponent("index.html")) }
    }
  }

  @nonobjc private final func step(of button: NSButton) -> GoalStep? {
    let id = button.identifier?.rawValue.split(separator: ":", maxSplits: 1).last.map(String.init)
    return goal?.steps.first { $0.id == id }
  }

  /// The parent does the step; a command is copied as it is taken, to a board of its own where the window is kept
  /// behind.
  private func stepClicked(_ sender: NSButton) {
    guard let goal, let step = step(of: sender) else { return }
    if let command = step.command { MVCopyText(command, MVPlaceBoard()) }
    if step.id == "bundle" { opening = .asked }
    MVEmit(["op": "hub", "action": "path", "do": "step", "serial": serial, "path": goal.path, "step": step.id])
  }

  private func paneClicked(_ sender: NSButton) { if let pane = step(of: sender)?.pane { onPane?(pane.index) } }
  private func showFolder() { if let folder = goal?.folder { MVOpenOutside(folder) } }
  private func closeGoal() { MVEmit(["op": "hub", "action": "path", "do": "close", "serial": serial]) }
}
