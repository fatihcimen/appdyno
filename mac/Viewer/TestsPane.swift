// The place of the sidebar a person tests an app from: which of its pages stands, and what the hub tells it.
import AppKit

@objc @implementation extension MVTestsPane {
  var devices: [[AnyHashable: Any]] = [] {
    didSet { tell(devices) }
  }
  var onDevice: (([AnyHashable: Any]) -> Void)?
  var onOpen: (([AnyHashable: Any]) -> Void)?
  var onRecord: (([AnyHashable: Any]) -> Void)?
  var onFree: (() -> Void)?

  @nonobjc private final let subject = TestsSubject()
  @nonobjc private final let goals: TestsGoals
  @nonobjc private final let runs: TestsRuns
  @nonobjc private final let front: TestsFront
  @nonobjc private final var shown = TestsPageName.front

  override init(frame: NSRect) {
    goals = TestsGoals(subject)
    runs = TestsRuns(subject)
    front = TestsFront(subject, runs, goals)
    super.init(frame: frame)
    wire()
    stand(front.page)
    refresh()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  @nonobjc private final func wire() {
    subject.onChange = { [weak self] in
      self?.refresh()
      self?.ask()
    }
    subject.onType = { [weak self] in self?.refresh() }
    subject.onDevice = { [weak self] in self?.onDevice?($0) }
    subject.onOpen = { [weak self] in self?.show($0) }
    subject.onRecord = { [weak self] in
      if let self, let device = subject.device { onRecord?(device) }
    }
    goals.onOpen = { [weak self] in self?.onOpen?($0) }
    runs.window = { [weak self] in self?.window }
    runs.onFree = { [weak self] in self?.onFree?() }
    runs.onHeard = { [weak self] _, ended in
      self?.refresh()
      if ended { self?.ask() }
    }
  }

  @nonobjc private final func stand(_ page: NSView) {
    page.frame = bounds
    page.autoresizingMask = [.width, .height]
    addSubview(page)
  }

  /// Every page made so far, as things now are.
  @nonobjc private final func refresh() {
    runs.refresh()
    goals.refresh()
    front.refresh()
  }

  /// What was done before is read again while a person looks: as the page comes, as a run ends and as a choice is made.
  @nonobjc private final func ask() {
    if window != nil, !isHidden { subject.ask() }
  }

  // MARK: as it comes and goes

  override public func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    if window == nil || isHidden { return }
    MVAskClients("apps", [:])
    ask()
  }

  /// Chosen again while it still stands in the window, hidden, as a page left a moment ago does (`MVRoomView.gone`).
  override public func viewDidUnhide() {
    super.viewDidUnhide()
    viewDidMoveToWindow()
  }

  // MARK: what the hub tells it

  func fillDevice(_ device: [AnyHashable: Any]?) {
    let was = subject.serial
    subject.device = device
    front.fillDevices()
    refresh()
    if was != subject.serial { ask() }
  }

  @nonobjc private final func tell(_ devices: [[AnyHashable: Any]]) {
    subject.devices = devices
    // the device chosen, as the list says it is now
    let id = subject.device?["id"] as? String
    subject.device = devices.first { $0["id"] as? String == id }
    front.fillDevices()
    refresh()
  }

  func heard(_ run: [AnyHashable: Any]) {
    front.heard(run)
    runs.heard(run)
  }

  func showApps(_ message: [AnyHashable: Any]) { front.showApps(message["apps"] as? [String] ?? []) }

  func showPool(_ pool: [AnyHashable: Any]) {
    runs.pool.show(pool)
    runs.refresh()
  }

  func showResults(_ results: [AnyHashable: Any]) {
    subject.told = TestsTold(results)
    refresh()
  }

  func heardOther(_ path: String) { goals.heardOther(path) }

  // MARK: its pages

  var page: String { shown.rawValue }

  func openPage(_ name: String) {
    if let page = TestsPageName(rawValue: name) { show(page) }
  }

  @nonobjc private final func show(_ name: TestsPageName) {
    if name == shown { return }
    shown = name
  }

  func goBack() -> Bool {
    if shown == .front { return false }
    show(.front)
    return true
  }

  func showGoal(_ path: String) {
    guard let goal = TestsGoal(rawValue: path) else { return }
    show(goal.page)
  }

  // MARK: for a test

  func chooseApp(_ app: String, folder: String) {
    (subject.app, subject.folder) = (app, folder)
    subject.onChange?()
  }

  func chooseFlow(_ file: String, for goal: String) {
    if let goal = TestsGoal(rawValue: goal) { goals.choose(file, for: goal) }
  }

  var appMenu: NSMenu { front.appMenu() }
  var poolPane: MVPoolPane { runs.pool }
  var toolRows: MVToolRows { runs.rows }
}
