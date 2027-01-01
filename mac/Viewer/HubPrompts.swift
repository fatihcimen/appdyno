// What a person can ask their AI client, on AI Clients. A request is filled with the device last shown and the app in
// front of it, and copied as it is read; a client's own notes on it are the parent's, as a client's name is written
// nowhere here.
import AppKit

private let rowTall = 10.0, underGoal = 2.0

@objc @implementation extension MVFilled {
  let device: String
  let ofApp: String
  let within: String
  let object: String
  let sampleOn: String?
  let sampleSerial: String?

  init(device: [AnyHashable: Any]?, app: String?) {
    let name = device.map { MVDeviceRow($0).title } ?? ""
    let app = app.flatMap { $0.isEmpty ? nil : $0 }
    let say = { (named: String, own: String) in app.map { MVFormat(named, [$0]) } ?? MVWord(own) }
    self.device = name.isEmpty ? MVWord("On my device") : MVFormat("On %@", [name])
    ofApp = say("of %@", "of my app")
    within = say("in %@", "in my app")
    object = say("the app %@", "my app")
    let told = Told(device)
    let isAndroid = told.words("platform") == "android"
    let isWatch = device.map(MVDeviceSymbol) == "applewatch"
    let takes = told.words("state") == "running" && (isAndroid || told.words("kind") != "phone") && !isWatch
    sampleSerial = takes ? told.words("serial") ?? told.words("id") : nil
    sampleOn = sampleSerial == nil ? nil : name
    super.init()
  }
}

/// A request: what it is for, and what it does to the device where that is not plain.
@MainActor private struct Ask {
  let goal: String
  var does = ""
  let says: (MVFilled) -> String
}

/// The three a person begins with, which stand open.
@MainActor private let first = [
  Ask(goal: "Find what breaks", does: "Changes the device: it taps and types as you would.") {
    MVFormat("%@, open %@, go through its main screens and tell me what breaks.", [$0.device, $0.object])
  },
  Ask(goal: "Ask why a request failed", does: "Changes the device: it taps and types as you would.") {
    MVFormat(
      "%@, sign in and watch the requests %@. If one fails, tell me what the server said.", [$0.device, $0.ofApp])
  },
  Ask(goal: "Keep it as a test", does: "Changes the device: it does those steps once more.") { _ in
    MVWord("Record what you just did as a test, and run it once.")
  }
]

@MainActor private let more = [
  Ask(goal: "Check a screen", does: "Reads only: it looks at the screen and changes nothing.") {
    MVFormat(
      "%@, what is on the screen? Check it for accessibility problems and list the three worst.", [$0.device])
  },
  Ask(
    goal: "Test a flow", does: "Changes the device: it taps and types as you would."
  ) {
    MVFormat("%@, try sign-in %@. Stop at the first failure and show me a screenshot.", [$0.device, $0.within])
  },
  Ask(goal: "Measure launch", does: "Restarts the app: a cold launch starts from closed.") {
    MVFormat("%@, measure a cold launch %@ and tell me how long it takes.", [$0.device, $0.ofApp])
  },
  Ask(
    goal: "Find why it got slower",
    does: "Restarts the app: it measures again, then looks at where the time went."
  ) {
    MVFormat("%@, compare %@ with its baseline. If anything got worse, tell me why.", [$0.device, $0.object])
  },
  Ask(
    goal: "Compare two builds",
    does: "Changes the device: it installs each build, and restarts the app to measure it."
  ) {
    MVFormat(
      "%@, install the two builds %@ that I give you, measure each and tell me which is faster.",
      [$0.device, $0.ofApp])
  }
]

/// One of them on the page: what it is for over the request itself, and Copy at its end.
@MainActor private final class AskRow: NSObject {
  let ask: Ask
  private let quoted = MVParagraph("", .callout)
  private(set) var words = ""
  private(set) var copy: NSButton?

  init(_ ask: Ask) {
    self.ask = ask
    super.init()
    // said whole where it is made, with the device's and the app's names as they are
    MVHoldContent(quoted)
    quoted.isSelectable = true
    quoted.textColor = MVInkColor()
  }

  func row(_ name: String) -> NSView {
    let copy = MVPlaceButton("Copy", name, self, #selector(copyPressed))
    self.copy = copy
    let does = ask.does.isEmpty ? [] : [MVParagraph(ask.does, .note)]
    let text = MVPlaceColumn([MVText(ask.goal, .strong), quoted] + does, underGoal)
    let row = MVPlaceRow(text, [MVSaidOf(copy, MVWord(ask.goal))])
    return MVInsetIn(NSView(), row, NSEdgeInsets(top: rowTall, left: 0, bottom: rowTall, right: 0))
  }

  func fill(_ filled: MVFilled) {
    words = ask.says(filled)
    quoted.stringValue = "“\(words)”"
  }

  @objc private func copyPressed(_ sender: NSButton) {
    MVCopyText(words, MVPlaceBoard())
    MVSayCopied(sender)
  }
}

@objc @implementation extension MVWelcomeAsks {
  let view: NSView
  @nonobjc private final let rows: [AskRow]
  @nonobjc private final let sample = MVSampleRow()
  var main: NSButton? { rows.first?.copy }

  override init() {
    rows = first.map(AskRow.init)
    view = MVPlaceColumn([MVPageRows(rows.enumerated().map { $1.row("welcomeCopy:\($0)") }, 0), sample.view], 0)
    super.init()
    fill(MVFilled(device: nil, app: nil))
  }

  func fill(_ words: MVFilled) {
    for row in rows { row.fill(words) }
    sample.fill(words)
  }

  func heardRun(_ run: [AnyHashable: Any]) { sample.heardRun(run) }
}

@objc @implementation extension MVPromptsPart {
  let view: NSView
  @nonobjc private final let rows: [AskRow]
  /// What the clients a person has say of requests like these, each once: under every request it touches, one stood
  /// there word for word three times.
  @nonobjc private final let notes = MVPlaceColumn([], 4)
  @nonobjc private final let sample = MVSampleRow()
  private final var told: [NSDictionary] = []

  override init() {
    rows = (first + more).map(AskRow.init)
    let made = rows.enumerated().map { $1.row("copyPrompt:\($0)") }
    let fold = MVRowButton(fold: "foldMore", title: "More Examples", says: "")
    let rest = MVPageRows(Array(made[first.count...]), 0)
    let about = MVParagraph("Copy one, and paste it into your AI client.", .callout)
    about.textColor = MVQuietColor()
    view = MVPageSection(
      "What You Can Ask",
      [
        about,
        MVFormBox([
          MVPlaceColumn([MVPageRows(Array(made[..<first.count]), 0), sample.view], 0),
          fold.over(MVPlaceColumn([rest, notes], 8))
        ])
      ])
    super.init()
    fill(MVFilled(device: nil, app: nil))
    notes.isHidden = true
  }

  func fill(_ words: MVFilled) {
    for row in rows { row.fill(words) }
    sample.fill(words)
  }

  func heardRun(_ run: [AnyHashable: Any]) { sample.heardRun(run) }

  func showNotes(_ all: [[AnyHashable: Any]]) {
    let now = all.map { $0 as NSDictionary }
    if now == told { return }
    told = now
    for old in notes.arrangedSubviews { old.removeFromSuperview() }
    for note in all.map(Told.init) {
      let name = note.words("client") ?? ""
      let client = MVSaid(["en": name, "tr": note.words("clientTr") ?? name])
      notes.addArrangedSubview(MVNoteText(MVFormat("In %@: %@", [client, note.said])))
    }
    notes.isHidden = all.isEmpty
  }
}
