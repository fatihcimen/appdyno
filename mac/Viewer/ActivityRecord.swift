// The AI Client pane's Record Flow, as the toolbar's, worded for what comes: what the client does on this device from
// now on, and a person's clicks with it, written as a flow. What it ran before is no flow: no screen or selector of it
// was kept. While it records, its steps and its time stand on the line of state, over Stop.
import AppKit

/// A recording as the parent tells it: whether it runs, its steps and when it began.
struct ActivityRecording {
  let isOn, isStarting: Bool
  private let steps: NSArray
  /// In ms since 1970.
  private let since: Double?

  init(_ told: Told) {
    isOn = told.flag("on") == true
    isStarting = told.flag("starting") == true
    steps = told.list("steps")
    since = isOn ? told.number("since") : nil
  }

  var isTimed: Bool { since != nil }
  var says: String {
    let began = since.map { Date(timeIntervalSince1970: $0 / 1000) }
    return isOn ? MVRecordingSaid(steps as? [Any] ?? [], began) : ""
  }
}

@objc(Record) @implementation extension MVActivityPane {
  /// What it records, its steps and its time, or how many calls are listed.
  final func sayState() {
    let calls = count == 1 ? MVWord("1 call") : MVFormat("%@ calls", [MVCount(UInt(count))])
    head.say(recording.isOn ? recording.says : !showsRuns ? eventsSaid : hasCalls ? calls : "")
  }

  /// As the toolbar's Record Flow asks it: the parent starts the recording, or stops and saves it.
  @objc final func recordFlow() { MVEmitFrom(self, ["op": "control", "name": "recordFlow"]) }

  func showRecording(_ message: [AnyHashable: Any]) {
    recording = ActivityRecording(Told(message))
    let isOn = recording.isOn
    record.title = isOn ? MVWord("Stop") : recording.isStarting ? MVWord("Starting") : MVWord("Record Flow")
    record.isEnabled = !recording.isStarting
    record.hasDestructiveAction = isOn
    record.toolTip = isOn
      ? MVWord("Stops the recording and saves the flow") : MVWord("Records what the client does next on this device")
    sayState()
    keepTime()
  }

  /// Its time is counted only while the pane is in a window: one let go of, or another pane shown, counts none.
  final func keepTime() {
    tick = MVEverySecond(tick, recording.isTimed && window != nil) { [weak self] in self?.sayState() }
  }
}
