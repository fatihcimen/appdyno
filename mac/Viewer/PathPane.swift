// A goal's steps beside the device it is followed on. Each ticks by what the parent reads on the device and in the
// goal's folder, never by a click here: a step's button asks the parent to do it, as an agent would, and another opens
// the pane a person does it in.
import AppKit

private let margin = 14.0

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
  /// The step that would not be done, as it was said last.
  @nonobjc private final var failed: String?

  override init(frame: NSRect) {
    super.init(frame: frame)
    shows.target = self
    let buttons = NSStackView(views: [shows, MVPlaceButton("Close", "closeGoal", self, #selector(closeGoal))])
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
    shown = goal.isRecording ? recording(goal) : items(of: goal)
    steps.showItems(shown)
    for step in goal.steps where step.id == "bundle" { openPage(step, in: goal) }
    if goal.failed != failed, let why = goal.why { MVAnnounce(why) }
    failed = goal.failed
  }

  /// Every step, one after the other.
  @nonobjc private final func items(of goal: GoalTold) -> [[AnyHashable: Any]] {
    // the first not done is the one to do now; one that may be left out never is
    let now = goal.steps.firstIndex { !$0.isDone && !$0.isOptional }
    return goal.steps.enumerated().map { item($1, isNow: $0 == now, in: goal) }
  }

  /// A bug while it is recorded: what was done is one line, the two that end the recording are the buttons of the one a
  /// person is at, and what comes after waits under it.
  @nonobjc private final func recording(_ goal: GoalTold) -> [[AnyHashable: Any]] {
    let all = Dictionary(goal.steps.map { ($0.id, $0) }) { first, _ in first }
    let ends = [
      MVPlacePrimary("It Happened", "step:happened", self, #selector(stepClicked)),
      MVPlaceButton("Stop", "step:save", self, #selector(stepClicked))
    ]
    let row = NSStackView(views: ends)
    row.spacing = 6
    var now: [AnyHashable: Any] = [
      "title": MVWord(all["do"]?.title ?? ""), "state": "now", "below": row,
      "detail": ["do", "happened"].compactMap { all[$0].map { MVSentence($0.why) } }.joined(separator: "\n")
    ]
    now["wrong"] = goal.why
    let after = ["replay", "bundle"].compactMap { all[$0] }
      .map { ["title": MVWord($0.title), "state": "later"] as [AnyHashable: Any] }
    return [["title": goal.recorded, "state": "done"] as [AnyHashable: Any], now] + after
  }

  /// A step as the list of steps takes one.
  @nonobjc private final func item(_ step: GoalStep, isNow: Bool, in goal: GoalTold) -> [AnyHashable: Any] {
    let isDoing = step.id == goal.doing, title = MVWord(step.title)
    // while one is under way that is where the goal stands, and none waits for a press
    let isNow = isNow && goal.doing == nil
    var item: [AnyHashable: Any] = [
      "title": step.isOptional ? MVFormat("%@ (optional)", [title]) : title,
      "state": isDoing ? "runs" : step.isDone ? "done" : isNow ? "now" : "later",
      "detail": step.lines(isNow: isNow || isDoing, doing: isDoing ? goal.underWay : nil)
    ]
    if step.id == goal.failed {
      item["wrong"] = goal.why
      if !isDoing { item["state"] = "failed" }
    }
    // a bug's steps go in their order: one still to come has nothing to press
    let has = goal.doing == nil && (!goal.isBug || isNow || step.isDone || step.id == goal.failed)
    let buttons = has ? buttons(of: step, isNow: isNow) : []
    if !buttons.isEmpty {
      let row = NSStackView(views: buttons)
      row.spacing = 6
      item["below"] = row
    }
    return item
  }

  /// The one that does it, and the one that opens the pane it is done in.
  @nonobjc private final func buttons(of step: GoalStep, isNow: Bool) -> [NSButton] {
    var buttons: [NSButton] = []
    if let act = step.act, !step.isDone || step.isAgain {
      let name = "step:" + step.id
      buttons.append(
        isNow
          ? MVPlacePrimary(act, name, self, #selector(stepClicked))
          : MVPlaceButton(act, name, self, #selector(stepClicked)))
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
