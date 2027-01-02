// The place of the sidebar a person tests an app from: which of its pages stands, and what the hub tells it.
import AppKit

private let slides = 12.0

@objc @implementation extension MVTestsPane {
  var devices: [[AnyHashable: Any]] = [] {
    didSet { tell(devices) }
  }
  var onDevice: (([AnyHashable: Any]) -> Void)?
  var onOpen: (([AnyHashable: Any]) -> Void)?
  var onRecord: (([AnyHashable: Any], String) -> Void)?
  var onFree: (() -> Void)?
  var onStep: (([AnyHashable: Any], [AnyHashable: Any]) -> Void)?

  @nonobjc private final let subject = TestsSubject()
  @nonobjc private final let goals: TestsGoals
  @nonobjc private final let runs: TestsRuns
  @nonobjc private final let front: TestsFront
  /// Each made once the first stands, or as it is opened before that.
  @nonobjc private final var flows: TestsRunPage?
  @nonobjc private final var slower: TestsSlowerPage?
  @nonobjc private final var shown = TestsPageName.front
  /// The pool is told while its part shows, as other processes boot and hold its devices.
  @nonobjc private final var watches = false
  /// A measure of a comparison is under way.
  @nonobjc private final var isUnder = false
  /// The pages behind the first are made, or asked for.
  @nonobjc private final var isAhead = false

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

  func measures(_ serial: String) -> Bool { runs.measured == serial || goals.measures(serial) }

  @nonobjc private final func wire() {
    subject.onChange = { [weak self] in
      self?.refresh()
      self?.ask()
    }
    subject.onType = { [weak self] in self?.refresh() }
    subject.onDevice = { [weak self] in self?.onDevice?($0) }
    subject.isMeasured = { [weak self] in
      guard let self, let serial = subject.serial else { return false }
      return measures(serial)
    }
    subject.onOpen = { [weak self] in self?.show($0) }
    subject.onRecord = { [weak self] in
      guard let self, let device = subject.device else { return }
      onRecord?(device, subject.folderToRecord())
    }
    goals.onOpen = { [weak self] ask in
      self?.followed()
      self?.onOpen?(ask)
    }
    runs.window = { [weak self] in self?.window }
    runs.onFree = { [weak self] in self?.onFree?() }
    runs.onStep = { [weak self] in self?.onStep?($0, $1) }
    runs.onHeard = { [weak self] name, ended in
      guard let self else { return }
      refresh()
      if !ended { return }
      ask()
      // the pool as a command left it, at once
      if watches, name == "lanes" || name.hasPrefix("pool-") { MVAskClients("pool", ["watch": true]) }
    }
  }

  @nonobjc private final func stand(_ page: NSView) {
    page.frame = bounds
    page.autoresizingMask = [.width, .height]
    page.isHidden = false
    // before one that is leaving, which is the next to go
    addSubview(page, positioned: .below, relativeTo: nil)
  }

  /// The pages behind the first, each made and laid out in passes of its own once that one stands: made at its first
  /// click, a page held it half as long again.
  @nonobjc private final func makeAhead() {
    if isAhead { return }
    isAhead = true
    let steps: [TestsPass] = [TestsPageName.run, .slower].flatMap { name -> [TestsPass] in
      [
        { [weak self] in _ = self?.view(of: name) },
        { [weak self] in
          guard let self, shown != name else { return }
          let page = view(of: name)
          page.frame = bounds
          page.layoutSubtreeIfNeeded()
        }
      ]
    }
    MVInPasses(steps)
  }

  /// A page left is hidden at once and taken out a pass later: what lays it out takes as long to let go of as the next
  /// takes to come, and both were one pass.
  @nonobjc private final func leave(_ page: NSView) {
    page.isHidden = true
    MVInPasses([{ if page.isHidden { page.removeFromSuperview() } }])
  }

  /// Every page made so far, as things now are.
  @nonobjc private final func refresh() {
    if subject.owesApps { askApps() }
    runs.refresh()
    goals.refresh()
    front.refresh()
    flows?.refresh()
    slower?.refresh()
  }

  /// What was done before is read again while a person looks: as the page comes, as a run ends and as a choice is made.
  @nonobjc private final func ask() {
    if window != nil, !isHidden { subject.ask() }
  }

  // MARK: as it comes and goes

  override public func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    watch()
    if window == nil || isHidden { return }
    makeAhead()
    slower?.stands()
    subject.askApps()
    ask()
  }

  /// Chosen again while it still stands in the window, hidden, as a page left a moment ago does (`MVRoomView.gone`).
  override public func viewDidUnhide() {
    super.viewDidUnhide()
    viewDidMoveToWindow()
  }

  /// Left for another place, which hides it at once and takes it out a pass or two later.
  override public func viewDidHide() {
    super.viewDidHide()
    watch()
  }

  /// A window that closes ends the hub, and what it asked with it.
  override public func viewWillMove(toWindow next: NSWindow?) {
    super.viewWillMove(toWindow: next)
    if next == nil, window?.isVisible == false { watches = false }
  }

  @nonobjc private final func watch() {
    let wants = window != nil && !isHidden && shown == .run && flows?.isSeveral == true
    if wants == watches { return }
    watches = wants
    MVAskClients("pool", ["watch": wants])
  }

  // MARK: what the hub tells it

  func fillDevice(_ device: [AnyHashable: Any]?) {
    let was = subject.serial
    let ran = subject.runs
    subject.device = device
    choice.fillDevices()
    if was != subject.serial || ran != subject.runs { askApps() }
    refresh()
    if was != subject.serial { ask() }
  }

  /// Another device, or this one now that it runs, says which apps it has.
  @nonobjc private final func askApps() {
    if window != nil, !isHidden { subject.askApps() }
  }

  @nonobjc private final func tell(_ devices: [[AnyHashable: Any]]) {
    subject.devices = devices
    // the device chosen, as the list says it is now
    let id = subject.device?["id"] as? String, ran = subject.runs
    subject.device = devices.first { $0["id"] as? String == id }
    if !ran { askApps() }
    choice.fillDevices()
    refresh()
  }

  func heard(_ run: [AnyHashable: Any]) {
    front.heard(run)
    runs.heard(run)
  }

  func showApps(_ message: [AnyHashable: Any]) {
    let isOther = subject.heardApps(Told(message["apps"] ?? [:]))
    refresh()
    choice.showApps()
    if isOther { ask() }
  }

  func showBuilds(_ builds: [AnyHashable: Any]) {
    let isOther = slower?.heardBuilds(Told(builds)) == true
    refresh()
    if isOther { ask() }
  }

  func showPool(_ pool: [AnyHashable: Any]) {
    runs.pool.show(pool)
    runs.refresh()
    flows?.poolTold()
  }

  func showResults(_ results: [AnyHashable: Any]) {
    subject.told = TestsTold(results)
    if isUnder { subject.told.compared = nil }
    refresh()
  }

  func heardGoal() {
    goals.heard()
    followed()
  }

  func heardOther(_ path: String) {
    goals.heardOther(path)
    followed()
  }

  func showGoal(_ view: [AnyHashable: Any]?, of serial: String) {
    goals.show(view, of: serial)
    followed()
  }

  /// While a build is measured what stood before is no answer; once it is not, what it came to is in the files it left.
  @nonobjc private final func followed() {
    let wasUnder = isUnder
    isUnder = goals.comparing != nil
    if isUnder { subject.told.compared = nil }
    refresh()
    if wasUnder, !isUnder { ask() }
  }

  // MARK: its pages

  var page: String { shown.rawValue }

  func openPage(_ name: String) {
    if let page = TestsPageName(rawValue: name) { show(page) }
  }

  /// The card with the device and the app on the page that stands.
  @nonobjc private final var choice: TestsChoice {
    switch shown {
    case .front: front.choice
    case .run: flows?.choice ?? front.choice
    case .slower: slower?.choice ?? front.choice
    }
  }

  @nonobjc private final func view(of name: TestsPageName) -> NSView {
    let back = (self as NSObject, #selector(backPressed))
    switch name {
    case .front: return front.page
    case .run:
      let page = flows ?? TestsRunPage(subject, runs, goals, back)
      if flows == nil { page.onSeveral = { [weak self] in self?.watch() } }
      flows = page
      return page.page
    case .slower:
      let page = slower ?? TestsSlowerPage(subject, runs, goals, back)
      slower = page
      return page.page
    }
  }

  /// Where a comparison open on the device stands, as its page comes: the parent tells of one again only as it changes.
  @nonobjc private final func askGoal() {
    guard shown == .slower, subject.isShown, let serial = subject.serial else { return }
    MVEmit(["op": "hub", "action": "path", "do": "state", "serial": serial])
  }

  /// Another of its pages in this one's place, as it was left: it comes from the side it lies on.
  @nonobjc private final func show(_ name: TestsPageName) {
    if name == shown { return }
    let left = shown, page = view(of: name)
    leave(view(of: left))
    shown = name
    stand(page)
    choice.fillDevices()
    refresh()
    watch()
    askGoal()
    MVSlideIn(page, name == .front ? -slides : slides)
    guard let window else { return }
    // the row that led there, or the way back: where the keyboard goes from control to control it goes on from it
    let at = MVFindControl(page, name == .front ? left.row : "testsBack")
    if let at, at.canBecomeKeyView { window.makeFirstResponder(at) }
    MVAnnounce(name.title)
  }

  func goBack() -> Bool {
    if shown == .front { return false }
    show(.front)
    return true
  }

  private func backPressed(_: Any?) { _ = goBack() }

  /// ⌘[, as a browser and Finder go back; Esc is the button's own.
  override public func performKeyEquivalent(with event: NSEvent) -> Bool {
    let held = event.modifierFlags.intersection(.deviceIndependentFlagsMask).subtracting([.capsLock, .numericPad])
    let isBack = held == .command && event.charactersIgnoringModifiers == "["
    if isBack, !isHiddenOrHasHiddenAncestor, goBack() { return true }
    return super.performKeyEquivalent(with: event)
  }

  // MARK: for a test

  func chooseApp(_ app: String, folder: String) {
    subject.choose(app)
    subject.folder = folder
    subject.onChange?()
  }

  func chooseFlow(_ file: String, for goal: String) {
    if let goal = TestsGoal(rawValue: goal) { goals.choose(file, for: goal) }
  }

  func chooseBuild(_ file: String?, for side: String) {
    if let side = TestsSide(rawValue: side) { slower?.choose(file, for: side) }
  }

  var appMenu: NSMenu { choice.appMenu() }
  var comparing: [[AnyHashable: Any]] { slower?.shown ?? [] }
  var comparingBuilds: [[AnyHashable: Any]] { slower?.shownOfBuilds ?? [] }
  var poolPane: MVPoolPane { runs.pool }
  var toolRows: MVToolRows { runs.rows }
}
