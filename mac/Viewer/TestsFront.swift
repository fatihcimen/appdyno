// The first page of Tests: what it works on, the bug to catch, what there is to record, run and measure, and what came
// of it last.
import AppKit

private let tileSide = 40.0, leadTall = 14.0

@MainActor final class TestsFront: NSObject {
  let page: NSScrollView, choice: TestsChoice
  private let subject: TestsSubject, runs: TestsRuns, goals: TestsGoals
  private var record: NSButton?
  private let runsRow = MVRowButton(
    name: "testsRun", symbol: "play", title: "Run My Tests", says: "On this device, or on several at once.")
  private let slowerRow = MVRowButton(
    name: "testsSlower", symbol: "stopwatch", title: "Did the App Get Slower?",
    says: "Measures two builds the same way and says the difference.")
  private let results = MVPageRows([], 32), all: NSButton, failed = quietParagraph("")
  private var section = NSView()
  /// What the dashboard's writing said last.
  private var said = ""

  init(_ subject: TestsSubject, _ runs: TestsRuns, _ goals: TestsGoals) {
    (self.subject, self.runs, self.goals, choice) = (subject, runs, goals, TestsChoice(subject))
    all = MVPlaceButton("Show All", "resultsAll", NSNull(), #selector(showAll))
    let column = MVPlaceColumn([], MVPageApart)
    page = MVPlacePage(column)
    super.init()
    let head = MVPageHead("Tests", "Record, measure and replay on the device chosen here.")
    column.addArrangedSubview(head)
    choice.stand(in: column, under: head)
    for part in [lead(), jobs(), newest()] { column.addArrangedSubview(part) }
    // what stands at its top comes with the page, and the rest a part a pass after
    MVPlaceLater(column, 4)
    runsRow.onPress = { [weak self] in self?.subject.onOpen?(.run) }
    slowerRow.onPress = { [weak self] in self?.subject.onOpen?(.slower) }
  }

  // MARK: its parts

  /// What a person comes here for first, on a card of its own.
  private func lead() -> NSView {
    let act = goals.act(.bug) { name, owner, press in MVPlacePrimary("Start Recording", name, owner, press) }
    act.button.tall = true
    let about = "Make it happen once. The steps, the log and the last seconds go into one folder."
    let words = MVPlaceColumn([MVParagraph("Catch a Bug", .title), quietParagraph(about, .body)], 4)
    let named = NSStackView(views: [MVTile("ladybug.fill", MVFill(), tileSide), words])
    named.spacing = 12
    return MVCard(MVPlaceColumn([MVPlaceRow(named, [act.button]), act.note], 12), leadTall)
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

  /// The results on its rows, and how long ago each was.
  private var listed: ([TestsResult], [String]) = ([], [])

  func refresh() {
    choice.refresh(subject.asks)
    record?.isEnabled = subject.isShown
    record?.toolTip = subject.isShown ? nil : MVWord("Needs a running device")
    let busy = !runs.underWay.isDisjoint(with: ["flows", "lanes"])
    runsRow.tells = busy ? MVWord("Running…") : subject.told.flows.map(flowsSaid) ?? ""
    slowerRow.tells = subject.told.compared?.stands ?? ""
    listResults()
  }

  /// Made anew only as what its rows say changes: the page is told often, and the row at the keyboard keeps it.
  private func listResults() {
    let came = subject.told.rows.compactMap { TestsResult($0, subject.name(of:)) }, ago = came.map { saidAgo($0.at) }
    if (came, ago) == listed { return }
    listed = (came, ago)
    let rows = came.enumerated().map { at, one in
      TestsResultRow(one, "result:\(at)", self, #selector(resultPressed))
    }
    section.isHidden = rows.isEmpty
    MVFillPageRows(results, rows, 32)
  }

  // MARK: what is pressed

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
