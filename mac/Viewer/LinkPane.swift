// The Links pane: a link a person types goes to the device by `open_link`, the op an agent calls, and the answer comes
// back as it comes, a refusal and what to do about it too. The parent keeps the links opened, for each device.
import AppKit

/// What stands over the list; and the least of it a short panel leaves, two rows, the rest a scroll away.
private let between = 10.0, leastList = 88.0

/// A link the app named opens, as `open_link` lists it.
private struct AppLink {
  let url: String
  private let kind: String, state: String?

  init?(_ told: Any) {
    let link = Told(told)
    guard let url = link.all["url"] as? String else { return nil }
    self.url = url
    kind = link.words("kind") ?? ""
    state = link.all["state"] as? String
  }

  /// Its kind, and an App Link's verification as Android names it, in words: a verified one opens in the app.
  var detail: String {
    switch state {
    case nil: MVWord(kindWords)
    case "verified", "approved", "migrated", "restored", "system_configured": MVWord("Verified: opens in the app")
    case "none": MVWord("Not verified yet: may open in the browser")
    // a failure has a word, or a number of 1024 and up
    case let state? where state == "legacy_failure" || (state as NSString).integerValue >= 1024:
      MVWord("Failed verification: opens in the browser")
    case let state?: MVWord("Verification: \(state)")
    }
  }

  /// The op's word for each kind is no person's: `filter` is one an Android manifest's intent filter names.
  private var kindWords: String {
    switch kind {
    case "scheme": "The app's own scheme"
    case "domain": "A web address the app claims"
    case "filter": "Named in the app's manifest"
    default: kind
    }
  }
}

/// A row a click puts in the field: a filter's `*` stands for what a person writes there.
private func linkRow(_ url: String, _ detail: String, _ symbol: String) -> MVRow {
  let row = MVRow()
  row.title = url
  row.detail = detail
  row.symbol = symbol
  row.key = url.hasSuffix("*") ? String(url.dropLast()) : url
  return row
}

@objc @implementation extension MVLinkPane {
  var onSend: (([AnyHashable: Any]) -> Void)?
  let answer = MVAnswerView()

  @objc(_field) private final let field = MVSendField(
    "linkField", "https://… or yourapp://…", "Link to open", NSNull(), #selector(open))
  // an iPhone opens a web link in Safari when no app is named, any other only in a named app; elsewhere none lets the
  // system choose
  @objc(_app) private final let app = MVSendField(
    "linkApp", "Any app, or one app's id", "App to open it in", NSNull(), #selector(open))
  /// A cold start: the app ends first, so that the link starts it.
  @objc(_fresh) private final let fresh = NSButton(
    checkboxWithTitle: MVWord("Start the app fresh for it"), target: nil, action: nil)
  private final let opens = MVPlacePrimary("Open", "openLinkGo", NSNull(), #selector(open))
  /// Why the device cannot tell an app's links, whole: a row of the list has one line, and cut it.
  private final let reason = MVPaneNote("")
  private final let none = MVPaneNote("Links opened here stay, for this device.")
  @objc(_recent) private final let list = MVList()
  private final let form = NSStackView()
  /// No room is left under the form for a list that is not there.
  private lazy final var overList = list.topAnchor.constraint(equalTo: form.bottomAnchor)
  private lazy final var plate = appPlate(app, "linkApps", self, #selector(listApps))

  @nonobjc private final var apps = OfferedApps()
  private final var recent: [String] = []
  @nonobjc private final var links: [AppLink] = []
  private final var linksWhy = ""

  override init(frame: NSRect) {
    super.init(frame: frame)
    for control in [field, app, opens] { control.target = self }
    for one in [field, app] { one.delegate = self }
    field.usesSingleLineMode = true
    field.lineBreakMode = .byTruncatingMiddle
    fresh.identifier = .init("linkFresh")
    // the least a pointer is sure to land on, as the Apps pane's
    fresh.heightAnchor.constraint(greaterThanOrEqualToConstant: 20).isActive = true
    opens.setAccessibilityLabel(MVControlTitle("openLink"))
    opens.isEnabled = false
    reason.maximumNumberOfLines = 0
    reason.isHidden = true
    none.isHidden = true
    list.inColumn = true
    list.setAccessibilityLabel(MVWord("Recent links"))
    list.isHidden = true
    list.onSelect = { [weak self] row in if let url = row?.key { self?.fill(url, app: nil) } }
    layOut()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  /// The form, and the list in what room is left under it.
  private final func layOut() {
    let any = MVPaneNote("Any scheme: a web link, a universal link or App Link, or the app's own.")
    any.maximumNumberOfLines = 0
    let empty = NSGridCell.emptyContentView
    let grid = NSGridView(views: [
      [MVText("Link", .body), MVFieldPlate(field, nil)], [empty, any], [MVText("App", .body), plate], [empty, fresh],
      [empty, opens]
    ])
    layForm(grid, notes: [any])
    // a note stands close under the field it speaks of
    grid.row(at: 1).topPadding = -3
    grid.cell(for: fresh)?.xPlacement = .leading
    grid.cell(for: opens)?.xPlacement = .trailing
    for part in [grid, answer, reason, none] {
      form.addArrangedSubview(part)
      // each takes the panel's width, as a pane's parts do
      part.widthAnchor.constraint(equalTo: form.widthAnchor).isActive = true
    }
    form.orientation = .vertical
    form.alignment = .width
    form.spacing = 8
    form.setCustomSpacing(between, after: grid)
    form.setCustomSpacing(between, after: answer)
    for part in [form, list] {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
      part.leadingAnchor.constraint(equalTo: leadingAnchor).isActive = true
      part.trailingAnchor.constraint(equalTo: trailingAnchor).isActive = true
    }
    NSLayoutConstraint.activate([
      form.topAnchor.constraint(equalTo: topAnchor),
      overList,
      list.bottomAnchor.constraint(equalTo: bottomAnchor)
    ])
  }

  // as the form would be by itself: in a panel taller than it needs it may stand taller
  var least: Double { formHigh + (list.isHidden ? 0 : between + min(list.rowsHigh, leastList)) }
  var high: Double { formHigh + (list.isHidden ? 0 : between + list.rowsHigh) }
  private final var formHigh: Double { form.fittingSize.height }
  var onHigh: ((Bool) -> Void)?

  var rows: [MVRow] { list.rows }
  var why: String { reason.isHidden ? "" : reason.stringValue }

  /// The recent links, the app in front, and the links the app named opens, asked again each time: the app may have
  /// changed.
  func ask() { MVPaneSend(self, ["op": "control", "name": "links", "app": appNamed]) }

  private var appNamed: String { apps.id(of: app.stringValue) }
  private final func showApp(_ id: String) { app.stringValue = apps.name(of: id) }

  /// The link in the field, without what a paste brings at its ends.
  private final var link: String { field.stringValue.trimmed }
  private final func enableOpen() { opens.isEnabled = !link.isEmpty && !answer.waiting }

  /// All the device lists, as the Apps pane is told them: under the person's own in the chevron's menu.
  func showApps(_ message: [AnyHashable: Any]) {
    apps.listed = OfferedApp.all(message["apps"])
    // the app in front, named by them where the person's own did not
    if let front = apps.front, appNamed == front { showApp(front) }
  }

  /// The device's apps under the chevron, the one in front first: one picked is where the link opens, and its links are
  /// asked.
  private var appMenu: NSMenu { apps.menu(chosen: appNamed, target: self, action: #selector(appPicked)) }
  private func listApps() { popMenu(appMenu, under: plate) }
  private func appPicked(_ item: NSMenuItem) {
    showApp(item.representedObject as? String ?? "")
    ask()
  }

  func focus() { window?.makeFirstResponder(field) }

  func fill(_ url: String, app: String?) {
    field.stringValue = url
    enableOpen()
    if let app { showApp(app) }
    focus()
  }

  /// One at a time: a second would race the first for what the pane says.
  private func open() {
    let url = link
    if url.isEmpty || answer.waiting { return }
    answer.sending(MVFormat("Opening %@", [url]))
    enableOpen()
    onHigh?(false)
    let restart = fresh.state == .on
    MVPaneSend(self, ["op": "control", "name": "openLink", "url": url, "app": appNamed, "restart": restart])
  }

  func show(_ message: [AnyHashable: Any]) {
    // the apps first, which name the one in front
    if message["apps"] is NSArray { apps.own = OfferedApp.all(message["apps"]) }
    // the app in front, unless a person has put another
    if let front = message["app"] as? String, app.stringValue.isEmpty || appNamed == apps.front {
      apps.front = front
      showApp(front)
    }
    if let told = message["recent"] as? NSArray { recent = told.compactMap { $0 as? String } }
    if let told = message["suggested"] as? NSArray { links = told.compactMap(AppLink.init) }
    if message["suggested"] != nil { linksWhy = message["linksWhy"] as? String ?? "" }
    if message["recent"] != nil || message["suggested"] != nil { fillList() }
    answer.show(message)
    enableOpen()
    onHigh?(message["recent"] != nil)
  }

  /// The links opened here, then those the app named opens.
  private final func fillList() {
    let opened = recent.map { linkRow($0, $0.components(separatedBy: ":").first ?? "", "link") }
    let named = links.map { linkRow($0.url, $0.detail, "arrow.up.forward.app") }
    // where the device cannot tell them, it says why, over where they would stand
    reason.stringValue = named.isEmpty && !linksWhy.isEmpty ? MVWord(MVCapitalized(linksWhy)) : ""
    reason.isHidden = reason.stringValue.isEmpty
    let parts = [(MVWord("Recent"), opened), (MVWord("This app's links"), named)]
    list.rows = parts.flatMap { heading, rows in rows.isEmpty ? [] : [MVRow.headerNamed(heading)] + rows }
    list.selectKey(nil)
    list.isHidden = list.rows.isEmpty
    overList.constant = list.isHidden ? 0 : between
    // said of links that are there
    none.isHidden = opened.isEmpty
  }
}

extension MVLinkPane: NSTextFieldDelegate {
  /// Another app named: the links it opens.
  public func controlTextDidEndEditing(_ told: Notification) { if told.object as? NSTextField === app { ask() } }
  public func controlTextDidChange(_ told: Notification) { if told.object as? NSTextField === field { enableOpen() } }
}
