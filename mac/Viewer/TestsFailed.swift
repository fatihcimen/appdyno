// The tests that failed in a run, under what the run came to: each by its name with why and at which step, a few at
// most, and beside each the way to that step in the Flow pane. The others are in the run's report.
import AppKit

private let between = 8.0

/// A test that failed, as the parent read it from the run's folder.
private struct FailedTest {
  let run: String, index: Int, line: String, name: String, device: String
  /// It failed at a step, which can be shown.
  let hasStep: Bool

  init(_ said: Told) {
    (run, index, device) = (said.words("run") ?? "", Int(said.number("case") ?? 0), said.words("device") ?? "")
    name = said.words("name") ?? ""
    let why = MVStepWords(said.all["says"] as? [Any] ?? [])
    guard let step = said.number("step") else {
      (line, hasStep) = ("\(name): \(why)", false)
      return
    }
    let row = said.flag("setup") == true ? "%@: %@, setup step %@" : "%@: %@, step %@"
    (line, hasStep) = (MVFormat(row, [name, why, String(Int(step))]), true)
  }
}

@MainActor final class TestsFailed: NSObject {
  let view = MVPlaceColumn([], between)
  /// A step is asked for, on the device given: with what the parent needs to find it.
  var onStep: ((_ device: [AnyHashable: Any], _ step: [AnyHashable: Any]) -> Void)?
  private let subject: TestsSubject, run: String
  private var failed: [FailedTest] = [], steps: [NSButton] = []
  /// The folder of the run they are of.
  private var folder = ""

  /// Of the runs of one command, `run`.
  init(_ subject: TestsSubject, of run: String) {
    (self.subject, self.run) = (subject, run)
    super.init()
    view.isHidden = true
  }

  /// What the parent says of a run: as one begins, the last one's go, and as it ends its own come.
  func heard(_ said: [AnyHashable: Any]) {
    if said["started"] == nil, said["code"] == nil { return }
    failed = (said["failures"] as? [[AnyHashable: Any]] ?? []).map { FailedTest(Told($0)) }
    folder = ((said["file"] as? String ?? "") as NSString).deletingLastPathComponent
    for old in view.arrangedSubviews { old.removeFromSuperview() }
    steps = []
    for (at, test) in failed.enumerated() { view.addArrangedSubview(row(test, at)) }
    let all = Told(said["count"] ?? [:]).number("failed") ?? 0, more = Int(all) - failed.count
    if !failed.isEmpty, more > 0 { view.addArrangedSubview(quietParagraph(MVFormat("and %@ more", [String(more)]))) }
    view.isHidden = failed.isEmpty
    refresh()
  }

  /// The devices as they are now: a step is shown on one that runs.
  func refresh() {
    for step in steps {
      let isReady = subject.device(ofTestOn: failed[step.tag].device) != nil
      step.isEnabled = isReady
      step.toolTip = isReady ? nil : MVWord("Needs a running device")
    }
  }

  private func row(_ test: FailedTest, _ at: Int) -> NSView {
    let words = MVParagraph("", .body)
    // a test's name and what its step looked for are its own
    MVHoldContent(words)
    words.stringValue = test.line
    if !test.hasStep { return words }
    let step = MVPlaceButton("Show the Step", "step:\(run):\(at)", self, #selector(stepPressed))
    step.tag = at
    step.setAccessibilityLabel(MVWord("Show the Step") + ": " + test.name)
    steps.append(step)
    return MVPlaceRow(words, [step])
  }

  @objc private func stepPressed(_ sender: NSButton) {
    let test = failed[sender.tag]
    guard let device = subject.device(ofTestOn: test.device) else { return }
    onStep?(device, ["folder": folder, "run": test.run, "case": test.index])
  }
}
