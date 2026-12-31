// The commands the rows of Tests run, on what its head chose, and the pool of devices some of them run on. Each is a
// command of the parent's own table, run as a person at a terminal would run it.
import AppKit

@MainActor final class TestsRuns: NSObject {
  let rows = MVToolRows(), pool = MVPoolPane()
  /// The window a sheet comes up in.
  var window: (() -> NSWindow?)?
  /// A run began, said something or ended.
  var onHeard: ((_ name: String, _ ended: Bool) -> Void)?
  /// The person's own tests are about to run on the device.
  var onFree: (() -> Void)?
  /// The step a test failed at is asked for, on a device.
  var onStep: ((_ device: [AnyHashable: Any], _ step: [AnyHashable: Any]) -> Void)?
  /// What failed in the last run of a folder's flows, by the run's command.
  private var failed: [String: TestsFailed] = [:]
  /// The runs under way, by name: a page says so of one whose row it has not made yet.
  private(set) var underWay: Set<String> = []
  /// The device measured now around the tests of another runner.
  var measured: String? { underWay.contains("measure") ? measuredOn : nil }
  private var measuredOn: String?
  private let subject: TestsSubject
  private var sheet: MVRunSheet?
  /// What the run in lanes last asked, for Run Anyway.
  private var lanesAsked: [AnyHashable: Any] = [:]

  init(_ subject: TestsSubject) {
    self.subject = subject
    super.init()
    rows.onRun = { [weak self] row in self?.ask(row) }
    pool.onCount = { [weak self] in self?.refresh() }
  }

  /// A row by what it says of itself: its command, title, sentence, what it cannot run without and its button.
  /// `main`: what its page is for.
  func row(_ about: [String], main: Bool = false) -> NSView {
    let row = rows.add(about)
    row.main = main
    if ["flows", "lanes"].contains(row.name) {
      let failed = TestsFailed(subject, of: row.name)
      failed.onStep = { [weak self] in self?.onStep?($0, $1) }
      self.failed[row.name] = failed
      row.putUnder(failed.view)
    }
    return row.view
  }

  /// What a row lacks first, in a word.
  private func lack(of row: MVToolRow) -> String? {
    if row.needs.contains("a"), subject.app.isEmpty { return "Needs an app" }
    if row.needs.contains("d"), !subject.runs {
      return subject.device == nil ? "Needs a device" : "Needs a running device"
    }
    if row.needs.contains("f"), subject.folder.isEmpty { return "Needs a folder" }
    if row.needs.contains("p"), pool.size == 0 { return "Needs a pool" }
    return row.needs.contains("t") ? pool.lacks : nil
  }

  func refresh() {
    pool.chosen = subject.device?["id"] as? String
    for row in rows.all { row.needs(row.running == nil ? lack(of: row) : nil) }
    for each in failed.values { each.refresh() }
  }

  /// What a row's run asks with; nil where it lacks something, or a sheet asks first.
  private func ask(_ row: MVToolRow) -> [AnyHashable: Any]? {
    if lack(of: row) != nil { return nil }
    switch row.name {
    case "pool-remove":
      askRemove()
      return nil
    case "lanes":
      // asked in a sheet of its own; past this Mac's room, the same again goes past it
      if row.armed { runLanes(lanesAsked, forced: true) } else { askLanes() }
      return nil
    case "pool-up": return chosen.merging(pool.asked()) { $1 }.merging(row.armed ? ["force": true] : [:]) { $1 }
    case "timeline": return chosen.merging(["seconds": "30"]) { $1 }
    case "measure":
      onFree?()
      measuredOn = subject.serial
      return chosen
    default: return chosen
    }
  }

  /// What the head chose, as a command takes it.
  private var chosen: [AnyHashable: Any] {
    var asked: [AnyHashable: Any] = [:]
    if !subject.app.isEmpty { asked["app"] = subject.app }
    if let serial = subject.serial { asked["device"] = serial }
    if !subject.folder.isEmpty { asked["folder"] = subject.folder }
    return asked
  }

  /// One page of what was measured, of every app or of one; it opens as it is written.
  func writeDashboard(of app: String?) {
    var asked: [AnyHashable: Any] = ["name": "dashboard"]
    if let app { asked["app"] = app }
    MVAskClients("run", asked)
  }

  /// The pool's devices go only on the person's yes, in a sheet that says how many and what goes with them.
  private func askRemove() {
    guard let window = window?() else { return }
    let alert = NSAlert()
    alert.messageText = MVWord("Remove the Pool?")
    let one = "Its one device is shut down and deleted, with what its apps hold. Nothing else is touched."
    let all = "Its %@ devices are shut down and deleted, with what their apps hold. Nothing else is touched."
    alert.informativeText = pool.size == 1 ? MVWord(one) : MVFormat(all, [String(pool.size)])
    let remove = alert.addButton(withTitle: MVWord("Remove"))
    remove.identifier = .init("poolRemoveGo")
    // Return deletes nothing: only a click on Remove does
    remove.keyEquivalent = ""
    MVAlertCancel(alert, "poolRemoveCancel")
    alert.beginSheetModal(for: window) { answer in
      if answer == .alertFirstButtonReturn { MVAskClients("run", ["name": "pool-remove", "yes": true]) }
    }
  }

  private func askLanes() {
    guard let window = window?() else { return }
    let sheet = MVRunSheet()
    self.sheet = sheet
    sheet.ask(in: window, folder: subject.folder, pool: pool.pool) { [weak self] asked in
      self?.runLanes(asked, forced: false)
    }
  }

  private func runLanes(_ asked: [AnyHashable: Any], forced: Bool) {
    lanesAsked = asked
    MVAskClients("run", forced ? asked.merging(["force": true]) { $1 } : asked)
  }

  func heard(_ run: [AnyHashable: Any]) {
    let name = run["name"] as? String ?? "", ended = run["code"] != nil
    if run["started"] != nil { underWay.insert(name) }
    if ended { underWay.remove(name) }
    // the pool's rows run on devices of their own, not on the one chosen
    let pooled = name.hasPrefix("pool-") || name == "lanes"
    if name == "lanes" { pool.heard(run) }
    let row = rows.heard(run, on: pooled ? nil : subject.name)
    failed[name]?.heard(run)
    if ended {
      refresh()
      let good = (run["code"] as? NSNumber)?.intValue == 0
      // past this Mac's room the command said its numbers, which Show Details shows, and the same button goes past it
      if let row, !good, pooled, row.said.contains("--force goes past it") {
        row.arm(as: name == "lanes" ? "Run Anyway" : "Boot Anyway")
      }
      if let file = run["file"] as? String, !file.isEmpty { open(file, of: name, good, hasRow: row != nil) }
    }
    onHeard?(name, ended)
  }

  /// A page asked for by name opens as it is done, and a run's in lanes as it ends, failed or not; any other waits for
  /// a click.
  private func open(_ file: String, of name: String, _ good: Bool, hasRow: Bool) {
    if name == "lanes" { MVOpenPage(file) }
    if name != "dashboard" || !good { return }
    // written from the first page, whose button is no row
    if !hasRow { MVRecentFiles.opened(file) }
    MVOpenOutside(file)
  }
}
