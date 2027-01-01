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

  /// Its lines under its title: `isNow`, the one to do now; `doing`, how far it is where it is under way.
  func lines(isNow: Bool, doing: String?) -> String {
    [
      doing, said.map(MVSentence) ?? (isNow ? MVSentence(why) : nil),
      // a command is the person's own words to take: said as it is
      isNow ? seenLine : nil, isDone ? nil : command
    ].compactMap { $0 }.joined(separator: "\n")
  }
}

/// A time of day that something goes on since: in Turkish with the ending its last number is read with, as 14.02'den.
func sinceSaid(_ at: Date) -> String {
  if !MVTurkish() { return DateFormatter.localizedString(from: at, dateStyle: .none, timeStyle: .short) }
  let time = Calendar.current.dateComponents([.hour, .minute], from: at), minute = time.minute ?? 0
  // on the hour the minutes are not read
  let read = minute == 0 ? time.hour ?? 0 : minute, isTens = read.isMultiple(of: 10)
  let ending =
    switch isTens ? read : read % 10 {
    case 3, 4, 5: "ten"
    case 40: "tan"
    case 0, 6, 9, 10, 30: "dan"
    default: "den"
    }
  return String(format: "%02d.%02d'%@", time.hour ?? 0, minute, ending)
}

/// What went wrong, and after it what to do where that is known, each a sentence with one full stop.
func whySaid(_ said: String, _ fix: String?) -> String {
  guard let fix else { return MVSentence(said) }
  return [said, fix].map(MVSentence).map { $0.hasSuffix(".") ? $0 : $0 + "." }.joined(separator: " ")
}

/// The goal as the parent says it stands.
struct GoalTold {
  let path: String, title: String, folder: String?, doing: String?
  /// When it was opened, which tells it from another of its kind.
  let began: String
  /// The app it is about, and what a comparison is measured by.
  let app: String?, measure: String?
  let steps: [GoalStep]
  /// The step that would not be done, and why, with what to do about it where that is known.
  let failed: String?, why: String?
  /// It was ended there by its person, who is no wrong; and it is to end, once what cannot be left half done is over.
  let isStopped: Bool, isStopping: Bool
  /// The two builds a comparison installs by itself: the old one's file is none where it was on the device.
  let builds: (old: TestsBuild, new: TestsBuild)?, files: [String: String]
  /// What a person does is recorded since then, and how many of the last seconds are kept.
  let since: NSDate?, last: Int?
  private let run: Told

  init(_ told: Any) {
    let goal = Told(told)
    (path, title) = (goal.words("path") ?? "", goal.words("title") ?? "")
    (folder, doing, began) = (goal.words("dir"), goal.words("doing"), goal.words("began") ?? "")
    (app, measure, run) = (goal.words("app"), goal.words("measure"), goal["run"])
    steps = goal.list("steps").filter { $0 is NSDictionary }.map(GoalStep.init)
    let failed = goal["failed"], recording = goal["recording"]
    self.failed = failed.words("step")
    (isStopped, isStopping) = (failed.flag("stopped") == true, goal.flag("stopping") == true)
    let two = goal["builds"], old = TestsBuild.under("old", of: two), new = TestsBuild.under("new", of: two)
    builds = old.flatMap { old in new.map { (old, $0) } }
    files = ["old", "new"].reduce(into: [:]) { $0[$1] = two[$1].words("file") }
    why = failed.words("said").map { whySaid($0, failed.words("fix")) }
    since = recording.words("since").flatMap { try? Date($0, strategy: .iso8601) as NSDate }
    last = recording.number("last").map { Int($0) }
  }

  var isBug: Bool { path == "reproduce_bug" }
  func isDone(_ step: String) -> Bool { steps.contains { $0.id == step && $0.isDone } }

  /// How far the step under way is: which of its runs, where it takes several, and that the run waits for this Mac.
  var underWay: String {
    if run.count("of") == 0 { return MVWord("Under way…") }
    let said = MVFormat("Run %@ of %@", [String(run.count("at")), String(run.count("of"))])
    return run.flag("waits") == true ? MVFormat("%@, once this Mac is less busy", [said]) : said
  }
  /// A bug is being recorded, and nothing of it is under way: a person makes it happen.
  var isRecording: Bool { isBug && since != nil && doing == nil }

  /// What was done to record a bug, in one line.
  var recorded: String {
    let from = since.map { sinceSaid($0 as Date) } ?? ""
    guard let last else { return MVFormat("Recording since %@. The steps are kept.", [from]) }
    return MVFormat("Recording since %@. Steps, log and last %@ seconds.", [from, String(last)])
  }
}
