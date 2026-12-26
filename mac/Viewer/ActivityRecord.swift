// The AI Client pane's Record Flow, as the toolbar's, worded for what comes: what the client does on this device from
// now on, and a person's clicks with it, written as a flow. What it ran before is no flow: no screen or selector of it
// was kept. While it records, what it records, its steps and its time stand beside Stop.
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
  /// Its button, and beside it while it records what it records; else what it does is under the pointer.
  final func makeRecord() -> NSView {
    // its time ticks in place
    recorded.font = .monospacedDigitSystemFont(ofSize: recorded.font?.pointSize ?? 0, weight: .regular)
    recorded.maximumNumberOfLines = 0
    // its lines at the width Record Flow leaves it: measured at none, it stood one line high and was cut
    MVWrapsAtItsWidth(recorded, MVInspectorMostWidth)
    showRecording([:])
    return MVPlaceRow(recorded, [record])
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
    recorded.stringValue = recording.says
    keepTime()
  }

  /// Its time is counted only while the pane is in a window: one let go of, or another pane shown, counts none.
  final func keepTime() {
    tick = MVEverySecond(tick, recording.isTimed && window != nil) { [weak self] in
      guard let self else { return }
      recorded.stringValue = recording.says
    }
  }
}
