// The sample app: a small shop with a bug left in, put on the device a person looks at for their agent to find it. One
// row among what they can ask: Install Sample, then its wait, then the request to paste, in the same place.
import AppKit

private let waitWide = 360.0, rowTall = 10.0, underGoal = 2.0
/// So many of the last lines a command said are its reason: what failed, and what to do.
private let reasonLines = 2

@objc @implementation extension MVSampleRow {
  let view: NSView
  @nonobjc private final let words = MVParagraph("", .callout)
  @nonobjc private final let failed = MVParagraph("", .callout)
  @nonobjc private final let wait = MVNewWait(.callout, waitWide)
  private lazy final var install = MVPlaceButton("Install Sample", "sample:install", self, #selector(installPressed))
  private lazy final var copy = MVPlaceButton("Copy", "sample:copy", self, #selector(copyPressed))
  @nonobjc private final var near = MVFilled(device: nil, app: nil)
  /// Where it goes or went: the device a person looks at may be another by then.
  @nonobjc private final var target: MVFilled?
  /// What the command said so far; nil while none runs.
  @nonobjc private final var said: String?
  @nonobjc private final var prompt: String?

  override init() {
    let row = NSView()
    view = MVPlaceColumn([MVSeparator(), row], 0)
    super.init()
    // each is said whole where it is made: a device's name, a tool's own words
    for (name, one) in [("sample:words", words), ("sample:failed", failed)] {
      one.identifier = NSUserInterfaceItemIdentifier(name)
      MVHoldContent(one)
      one.isSelectable = true
    }
    wait.identifier = NSUserInterfaceItemIdentifier("sample:wait")
    wait.stop(with: "Stop", name: "sample:stop", target: self, action: #selector(stopPressed))
    let title = MVText("Try it on a sample app", .strong)
    let text = MVPlaceColumn([title, words, wait, failed], underGoal)
    let ends = [MVSaidOf(install, MVWord("Try it on a sample app")), MVSaidOf(copy, MVWord("Try it on a sample app"))]
    _ = MVInsetIn(row, MVPlaceRow(text, ends), NSEdgeInsets(top: rowTall, left: 0, bottom: rowTall, right: 0))
    draw()
  }

  func fill(_ words: MVFilled) {
    near = words
    // what to paste names the device it went on: at another, the sample can go there too
    if said == nil, let target, let serial = words.sampleSerial, serial != target.sampleSerial { prompt = nil }
    draw()
  }

  func heardRun(_ run: [AnyHashable: Any]) {
    let told = Told(run)
    if told.words("name") != "demo" { return }
    if told.flag("started") == true {
      said = ""
      prompt = nil
      failed.stringValue = ""
      wait.since = Date()
    }
    if let text = run["text"] as? String { said? += text }
    if let code = told.number("code") { ended(told, code == 0) }
    draw()
  }

  @nonobjc private final func ended(_ told: Told, _ isDone: Bool) {
    prompt = isDone ? told.words("prompt") : nil
    let lines = (said ?? "").split(whereSeparator: \.isNewline).suffix(reasonLines)
    let why = told.words("line") ?? lines.joined(separator: "\n")
    failed.stringValue = isDone || told.flag("stopped") == true ? "" : why
    said = nil
    MVAnnounce(prompt.map { _ in MVWord("The sample is open. Copy what to paste.") } ?? failed.stringValue)
  }

  @nonobjc private final func draw() {
    let isGoing = said != nil
    view.isHidden = !isGoing && prompt == nil && near.sampleOn == nil
    wait.isHidden = !isGoing
    if isGoing { wait.words = MVFormat("Installing the sample on %@…", [(target ?? near).sampleOn ?? ""]) }
    words.isHidden = isGoing
    words.textColor = prompt == nil ? MVQuietColor() : MVInkColor()
    words.stringValue =
      prompt.map { "“\(MVSentence($0))”" }
      ?? MVFormat("A small shop with a bug left in. Your agent finds it. It goes on %@.", [near.sampleOn ?? ""])
    failed.isHidden = isGoing || failed.stringValue.isEmpty
    install.isHidden = isGoing || prompt != nil
    copy.isHidden = isGoing || prompt == nil
  }

  private func installPressed(_: NSButton) {
    guard let serial = near.sampleSerial else { return }
    target = near
    MVAskClients("run", ["name": "demo", "device": serial])
  }

  private func stopPressed(_: NSButton) { MVAskClients("run", ["name": "demo", "stop": true]) }

  private func copyPressed(_ sender: NSButton) {
    guard let prompt else { return }
    MVCopyText(MVSentence(prompt), MVPlaceBoard())
    MVSayCopied(sender)
  }
}
