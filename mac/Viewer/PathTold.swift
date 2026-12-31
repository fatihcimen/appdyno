// A goal on a device as the parent tells it: its steps, which is under way, which would not be done and why, and since
// when what a person does is recorded for it.
import AppKit

/// A pane of the Inspector a step opens, by the parent's name for it, with the words on its button.
enum StepPane: String {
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
struct GoalStep {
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
struct GoalTold {
  let path: String, title: String, folder: String?, doing: String?
  let steps: [GoalStep]

  init(_ told: Any) {
    let goal = Told(told)
    (path, title) = (goal.words("path") ?? "", goal.words("title") ?? "")
    (folder, doing) = (goal.words("dir"), goal.words("doing"))
    steps = goal.list("steps").filter { $0 is NSDictionary }.map(GoalStep.init)
  }
}
