// Help: what to do when something fails, and what each thing in the app means, each topic a row that opens in place. It
// needs no network. What to ask an AI client for is on AI Clients, beside the client it is pasted into.
import AppKit

private let shows = 0.2
private let markWide = 18.0, markSize = 13.0
private let lines = 6.0, parts = 12.0

/// Each a word, beside what it means.
@MainActor private func pairs(_ all: [[String]]) -> NSView {
  MVPageRows(all.map { MVPairRow($0[0], $0[1]) }, 0)
}

@MainActor private func said(_ words: String...) -> NSView {
  MVPlaceColumn(words.map { MVParagraph($0, .body) }, lines)
}

/// What a check found, whole and as it was said: a line cut at its end lost what is wrong, which stands there.
@MainActor private func foundRow(_ check: Told) -> NSView {
  let isFine = check.flag("ok") == true, warns = check.flag("warn") == true
  let mark = MVInk(
    symbol: isFine ? "checkmark.circle.fill" : warns ? "exclamationmark.triangle.fill" : "xmark.octagon.fill",
    color: isFine ? MVGreen() : warns ? MVMarkAmber() : MVRed(), size: markSize)
  mark.widthAnchor.constraint(equalToConstant: markWide).isActive = true
  let found = MVParagraph("", .callout)
  MVHoldContent(found)
  let detail = check.words("detail") ?? ""
  // the one thing it says in words of ours alone; the rest is a tool's own, with its version and its path
  let what = detail == "not found" ? MVWord("not found") : detail
  found.stringValue = "\(check.words("name") ?? ""): \(what)"
  let fix = check.words("fix") ?? ""
  let row = NSStackView(views: [mark, MVPlaceColumn(fix.isEmpty ? [found] : [found, MVParagraph(fix, .callout)], 1)])
  row.spacing = lines
  row.alignment = .top
  return row
}

@objc @implementation extension MVHelpPane {
  /// The Inspector's pane a person had open, with what it is for and one thing to ask of it.
  @nonobjc private final let open = MVPlaceColumn([], 8)
  /// The request in the quotes AI Clients has round one, and as it is copied.
  @nonobjc private final let asked = MVParagraph("", .callout)
  private final var request = "" { didSet { asked.stringValue = "“\(request)”" } }
  @nonobjc private final let found = MVPlaceColumn([], lines)
  private lazy final var check = MVPlacePrimary("Check the Connection", "runDoctor", self, #selector(checkPressed))
  private final var pane = -1
  private final var filled = MVFilled(device: nil, app: nil)

  override init(frame: NSRect) {
    super.init(frame: frame)
    open.identifier = NSUserInterfaceItemIdentifier("helpOpen")
    open.isHidden = true
    MVHoldContent(asked)
    asked.isSelectable = true
    found.isHidden = true
    let head = MVPageHead("Help", "What to do when something fails, and what each thing means.")
    let column = MVPlaceColumn([head, open, failing(), about()], MVPageApart)
    // its head and what fails stand in the pass that shows it, and the rest a pass after
    MVPlaceLater(column, 1)
    let page = MVPlacePage(column)
    page.frame = bounds
    page.autoresizingMask = [.width, .height]
    addSubview(page)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  /// A topic by its name, closed. What it holds is made the first time it opens: made with the page, some fifty lines
  /// that nobody had asked for held the pass that showed it.
  @nonobjc private final func topic(_ name: String, _ title: String, _ make: @escaping () -> [NSView]) -> NSView {
    let holds = MVPlaceColumn([], parts)
    let fold = MVRowButton(fold: name, title: title, says: "")
    let whole = fold.over(holds)
    let turn = fold.onPress
    fold.onPress = { [weak holds] in
      if let holds, holds.arrangedSubviews.isEmpty { make().forEach(holds.addArrangedSubview) }
      turn?()
    }
    return whole
  }

  /// A topic's first line, with the way to the page that does what it says.
  @nonobjc private final func way(_ words: String, _ title: String, _ name: String, _ act: Selector) -> NSView {
    MVPlaceRow(MVParagraph(words, .body), [MVPlaceButton(title, name, self, act)])
  }

  @nonobjc private final func failing() -> NSView {
    let about = MVParagraph("Looks at this Mac's tools and its devices, and says what is missing.", .callout)
    about.textColor = MVQuietColor()
    let topics = [
      topic("helpPhone", "My phone is not in the list") { [weak self] in
        guard let self else { return [] }
        return [
          way(
            "Connect a Phone looks at the phone as you plug it in, and shows the next step.", "Connect a Phone",
            "helpConnect", #selector(connectPressed))
        ]
      },
      topic("helpDrops", "The connection drops") {
        [
          said(
            "Appdyno connects again by itself once the device is back.",
            "If a phone keeps dropping, try another cable, or another port of this Mac.",
            "Over Wi-Fi, the phone and this Mac have to be on the same network.")
        ]
      },
      topic("helpRequests", "Requests do not show") { [pairs(MVHelpUnseen())] },
      topic("helpClient", "The AI does not see the device") { [weak self] in
        guard let self else { return [] }
        return [
          way(
            "AI Clients tests a client step by step, and says where it stops.", "Open AI Clients", "helpClients",
            #selector(clientsPressed)),
          pairs(MVHelpFailures())
        ]
      }
    ]
    return MVPageSection("When Something Fails", [MVPlaceRow(about, [check]), found, MVFormBox(topics)])
  }

  @nonobjc private final func about() -> NSView {
    let topics = [
      topic("helpPanels", "What each panel shows") { [pairs(MVHelpPanels())] },
      topic("helpNumbers", "What the numbers mean") { [said(MVHelpReal()), pairs(MVHelpNumbers())] },
      topic("helpKeys", "Keyboard shortcuts") { [pairs(MVHelpKeys())] },
      topic("helpApp", "What Appdyno does") { [said(MVHelpApp())] }
    ]
    return MVPageSection("About the App", [MVFormBox(topics)])
  }

  func fillDevice(_ device: [AnyHashable: Any]?, app: String?) {
    filled = MVFilled(device: device, app: app)
    if pane >= 0 { request = MVHelpAsked(pane, filled) ?? "" }
  }

  func fillOpen(_ pane: Int) {
    self.pane = pane
    for view in open.arrangedSubviews { view.removeFromSuperview() }
    open.isHidden = pane < 0
    if pane < 0 { return }
    let title = MVWord(MVPaneTitle(pane))
    let ask = MVHelpAsked(pane, filled)
    request = ask ?? ""
    let copy = MVSaidOf(MVPlaceButton("Copy", "copyPrompt:open", self, #selector(copyPressed)), title)
    var words: [NSView] = [MVPlaceRow(MVText(title, .strong), ask == nil ? [] : [copy])]
    words += MVHelpPanels().filter { $0[0] == title }.map { MVParagraph($0[1], .body) }
    if ask != nil { words.append(MVPlaceColumn([MVText("To ask your AI client:", .note), asked], 1)) }
    open.addArrangedSubview(MVText("What You Have Open", .title))
    open.addArrangedSubview(MVCard(MVPlaceColumn(words, lines), parts))
  }

  func showDoctor(_ checks: [[AnyHashable: Any]]) {
    check.isEnabled = true
    check.title = MVWord("Check the Connection")
    for view in found.arrangedSubviews { view.removeFromSuperview() }
    let all = checks.map(Told.init)
    let fine = all.filter { $0.flag("ok") == true }, wrong = all.filter { $0.flag("ok") != true }
    // what stops a person first, then what may
    for one in wrong.filter({ $0.flag("warn") != true }) + wrong.filter({ $0.flag("warn") == true }) {
      found.addArrangedSubview(foundRow(one))
    }
    if wrong.isEmpty { found.addArrangedSubview(MVText("Nothing is missing.", .strong)) }
    if !fine.isEmpty {
      let names = fine.compactMap { $0.words("name") }.joined(separator: ", ")
      let fold = MVRowButton(fold: "foldFine", title: "What is fine", says: names)
      found.addArrangedSubview(fold.over(MVPlaceColumn(fine.map(foundRow), lines)))
    }
    found.isHidden = false
    found.wantsLayer = true
    if let layer = found.layer { MVFade(layer, 0, 1, shows) }
    MVAnnounce("The check has finished")
  }

  private func checkPressed(_: NSButton) {
    check.isEnabled = false
    check.title = MVWord("Checking…")
    MVAskClients("doctor", [:])
  }

  private func copyPressed(_ sender: NSButton) {
    MVCopyText(request, MVPlaceBoard())
    MVSayCopied(sender)
  }

  private func connectPressed(_: NSButton) { onPlace?("Connect a Phone") }
  private func clientsPressed(_: NSButton) { onPlace?("AI Clients") }
  var onPlace: ((String) -> Void)?
}
