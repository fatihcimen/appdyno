// The first page of Tests: what it works on, the bug to catch, what there is to record, run and measure, and what came
// of it last.
import AppKit

private let tileSide = 44.0, appLeast = 120.0, leadInset = 16.0

@MainActor final class TestsFront: NSObject, NSTextFieldDelegate {
  let page: NSScrollView
  private let subject: TestsSubject, runs: TestsRuns, goals: TestsGoals
  private let app = NSTextField(string: ""), asks = quietParagraph("")
  private var apps: [String] = []
  private var device = NSPopUpButton(), plate = NSView(), record: NSButton?
  private let runsRow = MVRowButton(
    name: "testsRun", symbol: "play", title: "Run My Tests", says: "On this device, or on several at once.")
  private let slowerRow = MVRowButton(
    name: "testsSlower", symbol: "stopwatch", title: "Did the App Get Slower?",
    says: "Measures two builds the same way and says the difference.")
  private let results = MVPageRows([], 32), all: NSButton, failed = quietParagraph("")
  private var section = NSView()
  /// The bug to catch, which another page may lead to.
  private(set) var bug = NSView()
  /// What the dashboard's writing said last.
  private var said = ""

  init(_ subject: TestsSubject, _ runs: TestsRuns, _ goals: TestsGoals) {
    (self.subject, self.runs, self.goals) = (subject, runs, goals)
    all = MVPlaceButton("Show All", "resultsAll", NSNull(), #selector(showAll))
    let column = MVPlaceColumn([], MVPageApart)
    page = MVPlacePage(column)
    super.init()
    let head = MVPageHead("Tests", "Record, measure and replay on the device chosen here.")
    for part in [head, choices(), asks, lead(), jobs(), newest()] { column.addArrangedSubview(part) }
    // the names in it are an app's and a device's own
    MVHoldContent(asks)
    for (part, gap) in [(head, 16.0), (column.arrangedSubviews[1], 8)] { column.setCustomSpacing(gap, after: part) }
    column.setCustomSpacing(16, after: asks)
    // what stands at its top comes with the page, and the rest a part a pass after
    MVPlaceLater(column, 4)
    runsRow.onPress = { [weak self] in self?.subject.onOpen?(.run) }
    slowerRow.onPress = { [weak self] in self?.subject.onOpen?(.slower) }
  }

  // MARK: its parts

  /// The device and the app, once for all that Tests does.
  private func choices() -> NSView {
    device = MVDeviceChoice(self, #selector(deviceChosen))
    device.setContentCompressionResistancePriority(.dragThatCannotResizeWindow - 1, for: .horizontal)
    app.identifier = .init("app")
    app.placeholderString = MVWord("Choose an app, or type its id")
    // heard by the name beside it, as the placeholder is gone once an app is in it
    app.setAccessibilityLabel(MVWord("App"))
    app.delegate = self
    plate = appPlate(app, "appList", self, #selector(listApps))
    plate.setContentHuggingPriority(.init(1), for: .horizontal)
    plate.widthAnchor.constraint(greaterThanOrEqualToConstant: appLeast).isActive = true
    let row = NSStackView(views: [quietLabel("Device"), device, quietLabel("App"), plate])
    row.spacing = 8
    row.setCustomSpacing(MVPageApart, after: device)
    return MVCard(row, 10)
  }

  private func quietLabel(_ word: String) -> NSTextField {
    let label = MVText(word, .body)
    label.textColor = MVQuietColor()
    label.setContentHuggingPriority(.required, for: .horizontal)
    return label
  }

  /// What a person comes here for first, on a card of its own.
  private func lead() -> NSView {
    let act = goals.act(.bug) { name, owner, press in MVPlaceBegin("Start Recording", name, owner, press) }
    act.button.tall = true
    let about = "Make it happen once. The steps, the log and the last seconds go into one folder."
    let words = MVPlaceColumn([MVParagraph("Catch a Bug", .title), quietParagraph(about, .body)], 4)
    let named = NSStackView(views: [MVTile("ladybug.fill", MVFill(), tileSide), words])
    named.spacing = 12
    bug = MVCardInset(MVPlaceColumn([MVPlaceRow(named, [act.button]), act.note], 12), leadInset, leadInset)
    return bug
  }

  private func jobs() -> NSView {
    let record = MVPlaceButton("Record", "testsRecord", self, #selector(recordPressed))
    self.record = record
    let says = "Use the app as you would. What you do becomes a test that runs again."
    return MVPageSection(
      "Measure and Test", [rowsCard([actingRow("record.circle", "Record a Test", says, record), runsRow, slowerRow])])
  }

  private func newest() -> NSView {
    all.target = self
    failed.isHidden = true
    MVHoldContent(failed)
    let head = MVPlaceRow(MVText("Recent Results", .title), [all])
    section = MVPlaceColumn([head, MVCard(results, 0), failed], 8)
    section.isHidden = true
    return section
  }

  // MARK: what it shows

  func refresh() {
    if app.stringValue != subject.app { app.stringValue = subject.app }
    let said = subject.asks
    asks.stringValue = said ?? ""
    asks.isHidden = said == nil
    record?.isEnabled = subject.isShown
    record?.toolTip = subject.isShown ? nil : MVWord("Needs a running device")
    let busy = !runs.underWay.isDisjoint(with: ["flows", "lanes"])
    runsRow.tells = busy ? MVWord("Running…") : subject.told.flows.map(flowsSaid) ?? ""
    slowerRow.tells = subject.told.compared?.stands ?? ""
    listResults()
  }

  func fillDevices() { MVFillDeviceChoice(device, subject.devices, subject.device, nil) }

  /// The apps measured on this Mac; the first of them where none is chosen and none is in front.
  func showApps(_ apps: [String]) {
    self.apps = apps
    if subject.app.isEmpty, let first = apps.first {
      subject.app = first
      subject.onChange?()
    }
  }

  private func listResults() {
    let rows = subject.told.rows.compactMap { TestsResult($0, subject.name(of:)) }.enumerated().map { at, one in
      TestsResultRow(one, "result:\(at)", self, #selector(resultPressed))
    }
    section.isHidden = rows.isEmpty
    MVFillPageRows(results, rows, 32)
  }

  // MARK: what is pressed

  @objc private func deviceChosen(_ sender: NSPopUpButton) {
    if let chosen = sender.selectedItem?.representedObject as? [AnyHashable: Any] { subject.onDevice?(chosen) }
  }

  func controlTextDidChange(_: Notification) {
    subject.app = app.stringValue.trimmingCharacters(in: .whitespaces)
    subject.onType?()
  }

  func controlTextDidEndEditing(_: Notification) { subject.onChange?() }

  /// Under a click: a menu takes the screen, which a window kept behind never does.
  @objc private func listApps(_: NSButton) {
    popMenu(appMenu(), under: plate)
  }

  func appMenu() -> NSMenu {
    let menu = NSMenu(title: "")
    for one in apps {
      let item = menu.addItem(withTitle: one, action: #selector(appPicked), keyEquivalent: "")
      item.target = self
      item.state = one == subject.app ? .on : .off
    }
    return menu
  }

  @objc private func appPicked(_ item: NSMenuItem) {
    subject.app = item.title
    subject.onChange?()
  }

  @objc private func recordPressed(_: Any?) { subject.onRecord?() }

  @objc private func resultPressed(_ sender: NSButton) {
    guard let result = (sender as? TestsResultRow)?.result else { return }
    if let file = result.file { MVOpenPage(file) } else { write(of: result.app) }
  }

  @objc private func showAll(_: Any?) { write(of: nil) }

  /// The dashboard, one at a time.
  private func write(of app: String?) {
    if runs.underWay.contains("dashboard") { return }
    failed.isHidden = true
    runs.writeDashboard(of: app)
  }

  /// How the dashboard's writing goes, where no row of its own says it.
  func heard(_ run: [AnyHashable: Any]) {
    guard run["name"] as? String == "dashboard" else { return }
    let writing = run["code"] == nil
    all.title = MVWord(writing ? "Opening…" : "Show All")
    all.isEnabled = !writing
    if let text = run["text"] as? String { said = text }
    guard let code = (run["code"] as? NSNumber)?.intValue, code != 0 else { return }
    let last = said.split(separator: "\n").last.map(String.init) ?? ""
    failed.stringValue = MVFormat("The results page was not written. %@", [last])
    failed.isHidden = false
  }
}
