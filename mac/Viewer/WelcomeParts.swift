// This Mac's AI clients in the welcome's second step: a line for each, its Add at the end, and one press for all of
// them. What else can be done with a client is on AI Clients, a click away.
import AppKit

private let lineTall = 4.0, lineIcon = 20.0, lookingWide = 360.0
/// So many clients to add are added at one press; one is at its own.
private let many = 2
private let addName = "welcomeAdd:"

@objc @implementation extension MVWelcomeClients {
  let view: NSView
  var main: NSButton? { led }
  @nonobjc private final var led: NSButton?
  @nonobjc private final let rest: MVAccentButton
  @nonobjc private final let lines = MVPageRows([], 0)
  @nonobjc private final let wait = MVNewWait(.callout, lookingWide)
  /// What a change that failed says of itself.
  @nonobjc private final let failed = MVParagraph("", .callout)
  @nonobjc private final let foot = MVPageButtons([])
  private lazy final var addAll = MVPlaceBegin("Add to All", "welcomeAddAll", self, #selector(allPressed))
  @nonobjc private final var open: [String] = []
  @nonobjc private final var drawn: [String]?

  init(rest: MVAccentButton) {
    self.rest = rest
    view = MVPlaceColumn([wait, lines, failed, foot], 8)
    super.init()
    wait.words = MVWord("Looking for AI clients on this Mac…")
    // a tool's own words
    MVHoldContent(failed)
    failed.isHidden = true
    lines.isHidden = true
    foot.addArrangedSubview(addAll)
    foot.addArrangedSubview(rest)
    addAll.isHidden = true
    lead(nil)
  }

  func show(_ message: [AnyHashable: Any]) {
    let told = Told(message)
    if message["done"] != nil {
      failed.isHidden = true
      MVAnnounce(ClientNews.changed(told["done"], last: nil).line.map { MVWord($0) } ?? "")
    }
    if message["tested"] != nil, told["tested"].words("line") != nil { fail(told["tested"].words("said") ?? "") }
    if message["rows"] == nil { return }
    let browsers = Set(told.list("browser").compactMap { $0 as? String })
    let clients = told.list("rows").map { Client(Told($0), browsers: browsers) }
    draw(clients.filter { $0.state != "absent" && !$0.isBrowser })
  }

  @nonobjc private final func fail(_ words: String) {
    failed.stringValue = words
    failed.isHidden = words.isEmpty
    MVAnnounce(words)
  }

  /// Lines are made again only when what they say changed: a look at the parent must not take a button from under a
  /// pointer.
  @nonobjc private final func draw(_ clients: [Client]) {
    let now = clients.map { "\($0.name)=\($0.state)" }
    if now == drawn { return }
    drawn = now
    open = clients.filter { $0.state == "open" }.map(\.name)
    var adds: [MVAccentButton] = []
    MVFillPageRows(
      lines,
      clients.map { client in
        let add = client.state == "open" ? button(client) : nil
        if let add { adds.append(add) }
        return line(client, add)
      }, lineIcon + 8)
    wait.isHidden = true
    lines.isHidden = false
    if clients.isEmpty { MVFillPageRows(lines, [MVParagraph("No AI client found on this Mac.", .callout)], 0) }
    addAll.isHidden = open.count < many
    lead(open.count >= many ? addAll : adds.first ?? rest, over: adds)
  }

  /// One button of the step is filled and has Return: what adds every client, or the one there is, or the way to them.
  @nonobjc private final func lead(_ button: MVAccentButton?, over adds: [MVAccentButton] = []) {
    led = button
    for one in adds + [addAll, rest] {
      one.quiet = one !== button
      one.keyEquivalent = one === button ? "\r" : ""
    }
  }

  @nonobjc private final func button(_ client: Client) -> MVAccentButton {
    let add = MVPlaceBegin("Add", addName + client.name, self, #selector(addPressed))
    _ = MVSaidOf(add, client.shown)
    return add
  }

  @nonobjc private final func line(_ client: Client, _ add: MVAccentButton?) -> NSView {
    let words = NSStackView(views: [client.icon(lineIcon), MVContentText(client.shown, .strong)])
    words.spacing = 8
    let row = MVPlaceRow(words, add.map { [$0] } ?? [stands(client)])
    return MVInsetIn(NSView(), row, NSEdgeInsets(top: lineTall, left: 0, bottom: lineTall, right: 0))
  }

  @nonobjc private final func stands(_ client: Client) -> NSView {
    let mark = client.mark.map { MVInk(symbol: $0.symbol, color: $0.color, size: 12) }
    let line = NSStackView(views: (mark.map { [$0] } ?? []) + [MVText(client.stands, .callout)])
    line.spacing = 4
    return line
  }

  private func addPressed(_ sender: NSButton) {
    add(String((sender.identifier?.rawValue ?? "").dropFirst(addName.count)))
  }

  private func allPressed(_: NSButton) {
    for name in open { add(name) }
  }

  @nonobjc private final func add(_ name: String) {
    MVAskClients("change", ["client": name, "remove": false])
  }
}
