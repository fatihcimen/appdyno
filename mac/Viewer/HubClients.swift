// AI Clients: what to ask of one, every client of the parent's list as it truly stands, and a way to connect one from
// a browser. All that a row knows comes from the parent, and so do the words a client alone has: its name, and how to
// check it.
import AppKit

// while this place shows, for a client that connects with nobody touching the window; nothing runs while it does not
private let listSeconds = 2.0
/// So many clients to add are added at one press; one is at its own.
private let many = 2
private let lookingWide = 480.0
private let install = "Install one of those under Not on This Mac and open it once. It comes up here."

@objc @implementation extension MVClientsPane {
  var onDoctor: (([[AnyHashable: Any]]) -> Void)?
  @nonobjc private final let prompts = MVPromptsPart()
  @nonobjc private final let server = MVServerPart()
  /// The requests and the clients, in the order a person needs them: a client first while none is connected.
  @nonobjc private final let upper = MVPlaceColumn([], 0)
  @nonobjc private final let lower = MVPlaceColumn([], 0)
  @nonobjc private final let here = MVPageRows([], clientWords)
  @nonobjc private final let browser = MVPageRows([], clientWords)
  @nonobjc private final let none = MVParagraph("No AI client found on this Mac.", .body)
  /// What to do with none: where there is a list to take one from.
  @nonobjc private final let installs = MVParagraph(install, .callout)
  @nonobjc private final let wait = MVNewWait(.body, lookingWide)
  @nonobjc private final let awayNames = MVParagraph("", .body)
  @nonobjc private final let awayFold = MVRowButton(fold: "foldAway", title: "Not on This Mac", says: "")
  @nonobjc private final let browserFold = MVRowButton(fold: "foldBrowser", title: "Connect from a Browser", says: "")
  private lazy final var addAll = MVPlaceButton("Add to All", "addAll", self, #selector(allPressed))
  private lazy final var card = MVCard(here, 4)
  private lazy final var clients = MVPlaceColumn(
    [MVPlaceRow(MVText("On This Mac", .title), [addAll]), wait, none, installs, card], 8)
  private lazy final var away = awayFold.over(
    MVPlaceColumn([awayNames, MVParagraph("Open one once, and it comes up above.", .callout)], 4))
  private lazy final var others = MVFormBox([away, browserFold.over(MVPlaceColumn([browser, server.view], 16))])

  @nonobjc private final var tick: Timer?
  /// nil till the parent first answers: a Mac with no client and one not looked at yet are told apart.
  @nonobjc private final var rows: [Client]?
  private final var news: [String: ClientNews] = [:]
  private final var trying: Set<String> = []
  /// Of those, the ones whose entry was changed meanwhile: what the test finds is of the entry as it was.
  private final var passed: Set<String> = []
  /// Those whose changed lines a person has open.
  private final var opened: Set<String> = []
  private final var stands: [String: NSTextField] = [:]
  private final var fresh: String?
  private final var near: String?
  private final var drawn: Data?
  private final var isOrdered = false
  /// Where each client stands among its own, by its name.
  private final var places: [String: Int] = [:]
  private final var isServing = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    wait.words = MVWord("Looking for AI clients on this Mac…")
    // a client's name is its own
    MVHoldContent(awayNames)
    for part in [none, installs, card, others, addAll] { part.isHidden = true }
    upper.addArrangedSubview(clients)
    let head = MVPageHead("AI Clients", "Connect an AI app, and it can see and drive your devices.")
    let column = MVPlaceColumn([head, upper, lower, others], MVPageApart)
    // its head and what a person needs first stand in the pass that shows it, and the rest a part a pass after
    MVPlaceLater(column, 2)
    let page = MVPlacePage(column)
    page.frame = bounds
    page.autoresizingMask = [.width, .height]
    addSubview(page)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override public func viewDidMoveToWindow() { lookedAt() }

  // a page left for another is hidden at once and taken out some passes after: one come back to by then was never out
  override public func viewDidHide() {
    super.viewDidHide()
    lookedAt()
  }

  override public func viewDidUnhide() {
    super.viewDidUnhide()
    lookedAt()
  }

  /// Nothing of the page runs while a person does not have it before them.
  private final func lookedAt() {
    let shows = window != nil && !isHiddenOrHasHiddenAncestor
    if shows == (tick != nil) { return }
    tick?.invalidate()
    tick = nil
    server.hideToken()
    if !shows {
      leave()
      return
    }
    order()
    draw()
    MVAskClients("list", [:])
    tick = .scheduledTimer(
      timeInterval: listSeconds, target: self, selector: #selector(ticked), userInfo: nil, repeats: true)
  }

  private func ticked(_: Timer) { MVAskClients("list", [:]) }

  /// What a person has done with is gone as they come back; what still asks a restart of them stands.
  private final func leave() {
    isOrdered = false
    news = news.filter { trying.contains($0.key) || $0.value.waits }
    opened = []
    draw()
  }

  /// The clients that need a person stand first. The requests lead once a client is connected to paste them into, and
  /// none waits for a person: one whose entry is old or cannot be written was under the fold of a small window. Kept
  /// while the page shows: a client that connects under a person's eyes moves nothing.
  private final func order() {
    guard let rows, !isOrdered else { return }
    isOrdered = true
    let turns = rows.enumerated().sorted { ($0.element.turn, $0.offset) < ($1.element.turn, $1.offset) }
    places = Dictionary(turns.enumerated().map { ($1.element.name, $0) }) { first, _ in first }
    let isConnected = rows.contains { $0.state == "connected" }
    let waits = rows.contains { !$0.isBrowser && $0.needsPerson }
    let parts = isConnected && !waits ? [prompts.view, clients] : [clients, prompts.view]
    for (place, part) in zip([upper, lower], parts) where part.superview !== place { place.addArrangedSubview(part) }
  }

  func show(_ message: [AnyHashable: Any]) {
    let told = Told(message)
    server.heard(message)
    if message["server"] != nil { serving(told["server"].words("address") != nil) }
    if message["rows"] != nil {
      let browsers = Set(told.list("browser").compactMap { $0 as? String })
      rows = told.list("rows").map { Client(Told($0), browsers: browsers) }
      endNews()
    }
    if message["notes"] != nil { note(told.list("notes").compactMap { $0 as? [AnyHashable: Any] }) }
    if message["done"] != nil { changed(told["done"]) }
    if message["tested"] != nil { tested(told["tested"]) }
    if let checks = message["doctor"] as? [[AnyHashable: Any]] { onDoctor?(checks) }
    if window != nil { order() }
    draw()
  }

  func heardRun(_ run: [AnyHashable: Any]) { prompts.heardRun(run) }

  func fillDevice(_ device: [AnyHashable: Any]?, app: String?) {
    near = device?["serial"] as? String
    prompts.fill(MVFilled(device: device, app: app))
  }

  /// A client's note stands on what it touches where a person has that client: those of the rest were most of the page.
  private final func note(_ all: [[AnyHashable: Any]]) {
    let had = Set((rows ?? []).filter(\.isHad).map(\.name))
    prompts.showNotes(all.filter { had.contains($0["client"] as? String ?? "") })
  }

  /// While the server is on, its part is open: whoever gave its address out sees that it still listens.
  private final func serving(_ now: Bool) {
    if now == isServing { return }
    isServing = now
    browserFold.tells = now ? "Server on" : ""
    if now, !browserFold.open {
      browserFold.open = true
      browserFold.onPress?()
    }
  }

  /// A client added here has called since: nothing of it is left to say. One updated may still run as it was.
  private final func endNews() {
    for row in rows ?? [] {
      guard case let .changed(told, last)? = news[row.name], told.words("did") == "added" else { continue }
      if row.state == "open" || row.told.words("last") != last { news[row.name] = nil }
    }
  }

  @nonobjc private final func changed(_ done: Told) {
    let name = done.words("client") ?? ""
    fresh = name
    if trying.contains(name) { passed.insert(name) }
    let now = ClientNews.changed(done, last: rows?.first { $0.name == name }?.told.words("last"))
    news[name] = now
    MVAnnounce(now.line ?? "")
  }

  @nonobjc private final func tested(_ told: Told) {
    let name = told.words("client") ?? "", isGoing = told.flag("going") == true
    // a change that failed says so with a line of its own; a test's words would take the change's place, and its Undo's
    if passed.contains(name), told.words("line") == nil {
      if !isGoing {
        passed.remove(name)
        trying.remove(name)
      }
      return
    }
    if news[name] == nil { fresh = name }
    news[name] = .tested(told)
    // a step found, with more to come: Test stays under way
    if isGoing { return }
    trying.remove(name)
    MVAnnounce(told.words("said") ?? "")
  }

  /// All a drawing depends on. How long ago a call was changes at every look, and goes straight into its label.
  private final var drawing: Data? {
    let still = (rows ?? []).map { row in
      row.told.all.filter { $0.key as? String != "lastSaid" }.map { "\($0)" }.sorted()
    }
    let order = (rows ?? []).map { places[$0.name] ?? -1 }
    let said = news.map { "\($0.key)\($0.value.told.all)\($0.value.isTest)" }.sorted()
    return try? JSONSerialization.data(withJSONObject: [still, order, said, trying.sorted()] as [Any])
  }

  /// Rows are made again only when what they say changed: a look at the parent must not take a button from under a
  /// pointer.
  private final func draw() {
    guard let rows else { return }
    let now = drawing
    if now == drawn {
      for row in rows where news[row.name]?.line == nil { stands[row.name]?.stringValue = MVWord(row.stands) }
      return
    }
    drawn = now
    let held = focused
    stands = [:]
    // one that came since the page did stands last
    let shown = rows.filter { $0.state != "absent" && !$0.isBrowser }
      .sorted { (places[$0.name] ?? rows.count) < (places[$1.name] ?? rows.count) }
    let away = rows.filter { $0.state == "absent" }
    MVFillPageRows(here, shown.map(made), clientWords)
    MVFillPageRows(browser, rows.filter(\.isBrowser).map(made), clientWords)
    awayNames.stringValue = away.map(\.shown).joined(separator: ", ")
    awayFold.says = awayNames.stringValue
    browserFold.says = rows.filter(\.isBrowser).map(\.shown).joined(separator: ", ")
    wait.isHidden = true
    card.isHidden = shown.isEmpty
    none.isHidden = !shown.isEmpty
    installs.isHidden = !shown.isEmpty || away.isEmpty
    self.away.isHidden = away.isEmpty
    others.isHidden = false
    addAll.isHidden = rows.filter { $0.state == "open" }.count < many
    fresh = nil
    if let held { focus(held) }
  }

  @nonobjc private final func made(_ client: Client) -> NSView {
    let name = client.name
    let row = ClientRow(
      client: client, news: news[name], isTrying: trying.contains(name), isOpen: opened.contains(name), target: self,
      action: #selector(rowPressed)
    ) { [weak self] in self?.opened.formSymmetricDifference([name]) }
    let (view, said) = row.made(isFresh: fresh == name)
    stands[name] = said
    return view
  }

  /// The control of a row the keyboard stands on, by its name.
  private final var focused: String? {
    guard let view = window?.firstResponder as? NSView, view.isDescendant(of: self) else { return nil }
    return view.identifier?.rawValue
  }

  /// The keyboard back on the control it stood on, or on what took that one's place in its client's row.
  private final func focus(_ held: String) {
    let client = held.split(separator: ":", maxSplits: 1).last.map(String.init) ?? ""
    let names = [held] + ClientDeed.allCases.map { "\($0.rawValue):\(client)" } + ["more:\(client)"]
    let found = names.lazy.compactMap { MVFindControl(self, $0) }.first { $0.isEnabled }
    if let found, window?.firstResponder !== found { window?.makeFirstResponder(found) }
  }

  private func allPressed(_: NSButton) {
    for row in rows ?? [] where row.state == "open" {
      MVAskClients("change", ["client": row.name, "remove": false])
    }
  }

  /// A row's button, or its item under ⋯, by the same name.
  private func rowPressed(_ sender: NSUserInterfaceItemIdentification) {
    guard let (deed, name) = ClientDeed.named(sender.identifier?.rawValue ?? "") else { return }
    switch deed {
    case .undo: MVAskClients("undo", ["client": name])
    case .add, .remove: MVAskClients("change", ["client": name, "remove": deed == .remove])
    case .show: showFile(name)
    case .test, .read: test(name, reads: deed == .read)
    }
  }

  private final func test(_ name: String, reads: Bool) {
    var asked: [AnyHashable: Any] = ["client": name]
    // the device its button named, whose screen a person asks for; what the test found stands till then
    if reads { asked["read"] = news[name]?.read } else { news[name] = nil }
    if let near { asked["near"] = near }
    trying.insert(name)
    draw()
    MVAskClients("test", asked)
  }

  /// A client's settings file, where Finder shows it, a hidden folder's too.
  private final func showFile(_ name: String) {
    guard let file = rows?.first(where: { $0.name == name })?.file else { return }
    if MVPlaceIsBehind() {
      MVOpenOutside(file)
      return
    }
    NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: file)])
  }
}
