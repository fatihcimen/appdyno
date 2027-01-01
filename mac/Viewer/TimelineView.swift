// The timeline at the device's foot: one line in the margin the device leaves, or, opened, a card with a lane for each
// kind and what was chosen over them in words.
import AppKit

private let lineHigh = 22.0, lineInset = 16.0, foot = 10.0, gap = 8.0
private let headHigh = 32.0, cardInset = 12.0, over = 10.0
/// The open card's height: as it comes, and the least and most a person may drag it to.
private let opensHigh = 196.0, leastHigh = 150.0, mostHigh = 360.0
/// How near its upper edge the pointer takes hold of it.
private let grip = 7.0
private let openKey = "timeline.open", highKey = "timeline.high"

@objc @implementation extension MVTimeline {
  var onMove: (() -> Void)?
  var onMoment: ((Double, NSValue?) -> Void)?
  var onRequest: ((Int) -> Void)?
  var onProblems: (() -> Void)?
  var onNetwork: (() -> Void)?
  var past = false { didSet { if past != oldValue { dress() } } }
  var open = MVDefaults().bool(forKey: openKey) {
    didSet { if open != oldValue { opened() } }
  }
  var seen = true { didSet { keepTime() } }
  var clock: (() -> Double)? {
    didSet { track.clock = clock ?? timelineNow }
  }
  var room: Double { open ? high : 0 }
  var top: Double { open ? foot + high + over : lineHigh + 2 }
  var moment: Double { track.moment }
  var says: String { track.says }
  // opened, the lanes' own line has the words whole, and over the device there is room for when alone
  var title: String { open ? MVWord("Past Screen") : store.event(track.chosen)?.title ?? MVWord("Past Screen") }
  var detail: String {
    let told = open ? "" : store.event(track.chosen)?.detail ?? ""
    return [clockWords(track.moment), told].filter { !$0.isEmpty }.joined(separator: " · ")
  }
  var problems: UInt { UInt(store.problems) }
  var events: UInt { UInt(store.events.count) }
  var readings: UInt { UInt(store.readings.count) }
  var span: Double { track.span }
  var readingLines: UInt { UInt(store.lines(from: 0, to: .infinity).count) }

  @nonobjc private final let store = TimelineStore()
  /// Something on it changed, and another moment is looked at or the device live again: for the list beside the device.
  @nonobjc final var onTold: (() -> Void)?
  @nonobjc final var onLooked: (() -> Void)?
  @nonobjc final var told: [TimelineEvent] { store.events }
  @nonobjc final var chosen: String? { track.chosen }
  @nonobjc private lazy final var track = TimelineTrack(store)
  @nonobjc private final let card = FloatCard("timelineCard")
  private final var high = kept()
  private final var tick: Timer?
  /// Where the pointer took hold of its edge, and how high it stood then.
  private final var held: (at: Double, high: Double)?
  private final let words = MVText("", .callout)
  /// How many failed: pressed, they are listed.
  private lazy final var count: NSButton = {
    let count = NSButton()
    (count.target, count.action) = (self, #selector(listProblems))
    count.isBordered = false
    count.title = ""
    count.identifier = .init("timelineProblems")
    count.toolTip = MVWord("Lists what failed")
    return count
  }()
  private lazy final var lanes = MVSymbolButton(
    named: "timelineOpen", symbol: "chevron.up", size: 11, label: "Show Timeline", target: self,
    action: #selector(toggle))
  private lazy final var before = MVSymbolButton(
    named: "timelineBefore", symbol: "chevron.left", size: 11, label: "Previous Problem", target: self,
    action: #selector(problemBefore))
  private lazy final var after = MVSymbolButton(
    named: "timelineAfter", symbol: "chevron.right", size: 11, label: "Next Problem", target: self,
    action: #selector(problemAfter))
  private lazy final var less = MVSymbolButton(
    named: "timelineLess", symbol: "minus.magnifyingglass", size: 13, label: "Show More Time", target: self,
    action: #selector(zoomOut))
  private lazy final var more = MVSymbolButton(
    named: "timelineMore", symbol: "plus.magnifyingglass", size: 13, label: "Show Less Time", target: self,
    action: #selector(zoomIn))
  private lazy final var all = MVSymbolButton(
    named: "timelineAll", symbol: "arrow.left.and.right", size: 13, label: "Show All of It", target: self,
    action: #selector(fit))
  private lazy final var live = MVPlaceButton("Back to Live", "timelineLive", self, #selector(goLive))
  private lazy final var request = MVPlaceButton("Open Request", "timelineRequest", self, #selector(openRequest))

  override init(frame: NSRect) {
    super.init(frame: frame)
    identifier = .init("timeline")
    setAccessibilityElement(false)
    for view in [card, track, words, count, lanes, before, after, less, more, all, live, request] { addSubview(view) }
    words.identifier = .init("timelineWords")
    words.lineBreakMode = .byTruncatingTail
    // a request's path and an app's own words: what does not fit is whole under the pointer
    (words as? MVLabel)?.content = true
    track.onMoment = { [weak self] in self?.looked() }
    track.onRequest = { [weak self] in self?.onRequest?($0) }
    track.onNetwork = { [weak self] in self?.onNetwork?() }
    dress()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  // MARK: - What it is told

  func take(_ name: String, message: [AnyHashable: Any]) {
    guard store.take(name, message, now: track.clock()) else { return }
    dress()
    track.needsDisplay = true
    onTold?()
  }

  /// One chosen where all of it is listed; none, and the device is live again.
  @nonobjc final func choose(_ key: String?) {
    if key == track.chosen { return }
    if let event = store.event(key) { track.look(at: event) } else { goLive() }
  }

  @objc(stepBy:problems:) func step(by steps: Int, problems: Bool) { track.step(steps, isProblem: problems) }

  func goLive() { track.goLive() }

  private final func looked() {
    dress()
    onMoment?(track.moment, store.event(track.chosen)?.touched.map { NSValue(point: $0) })
    onLooked?()
  }

  private func problemBefore() { track.step(-1, isProblem: true) }
  private func problemAfter() { track.step(1, isProblem: true) }
  private func listProblems() { onProblems?() }
  private func zoomIn() { track.zoom(0.5) }
  private func zoomOut() { track.zoom(2) }
  private func fit() { track.fit() }
  private func openRequest() {
    if let number = store.event(track.chosen)?.request { onRequest?(number) }
  }

  // MARK: - Open, and how high

  private static func kept() -> Double {
    let high = MVDefaults().double(forKey: highKey)
    return high > 0 ? min(max(high, leastHigh), mostHigh) : opensHigh
  }

  func toggle() {
    open.toggle()
    MVDefaults().set(open, forKey: openKey)
  }

  private final func opened() {
    if track.isLive { dress() } else { looked() }
    onMove?()
  }

  private final var isOnGrip: NSRect { NSRect(x: 0, y: bounds.maxY - grip, width: bounds.width, height: grip) }

  override open func resetCursorRects() { if open { addCursorRect(isOnGrip, cursor: .resizeUpDown) } }

  override open func hitTest(_ point: NSPoint) -> NSView? {
    let hit = super.hitTest(point)
    if open, let superview, isOnGrip.contains(convert(point, from: superview)) { return self }
    // between its parts a folded line is the stage's own ground, which a click moves the window by
    return hit === self && !open ? nil : hit
  }

  override open func mouseDown(with event: NSEvent) {
    if open { held = (at: Double(event.locationInWindow.y), high: high) }
  }

  override open func mouseDragged(with event: NSEvent) {
    guard let held else { return }
    let most = min(mostHigh, max((superview?.bounds.height ?? 0) * 0.5, leastHigh))
    high = min(max(held.high + event.locationInWindow.y - held.at, leastHigh), most).rounded()
    onMove?()
  }

  override open func mouseUp(with _: NSEvent) {
    if held != nil { MVDefaults().set(high, forKey: highKey) }
    held = nil
  }

  // MARK: - What it says, and where its parts stand

  private final func dress() {
    let chosen = store.event(track.chosen), problems = store.problems
    words.stringValue = open || track.isLive ? track.says : clockWords(track.moment)
    words.textColor = track.isLive ? MVQuietColor() : chosen?.isProblem == true ? MVRed() : MVInkColor()
    words.toolTip = track.says
    count.attributedTitle = NSAttributedString(
      string: MVFormat(problems == 1 ? "%@ problem" : "%@ problems", [MVCount(UInt(problems))]),
      attributes: [.font: words.font ?? .systemFont(ofSize: 12), .foregroundColor: MVRed()])
    for view in [count, before, after] { view.isHidden = problems == 0 }
    words.isHidden = false
    for view in [less, more, all, card] { view.isHidden = !open }
    // over the device the past screen has its own
    live.isHidden = track.isLive || past
    request.isHidden = !open || chosen?.request == nil
    track.isOpen = open
    lanes.paint(open ? "chevron.down" : "chevron.up", color: MVQuietColor())
    let does = MVWord(open ? "Hide Timeline" : "Show Timeline")
    lanes.toolTip = does
    lanes.setAccessibilityLabel(does)
    keepTime()
    needsLayout = true
  }

  /// The clock moves it on once a second, while something on it moves and someone sees it.
  private final func keepTime() {
    let isMoving = seen && window != nil && (track.flows || open && track.isLive)
    tick = MVEverySecond(tick, isMoving) { [weak self] in
      guard let self else { return }
      track.needsDisplay = true
      if !track.flows { keepTime() }
    }
  }

  override open func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    keepTime()
  }

  func sit() {
    guard let stage = superview else { return }
    frame =
      open
      ? NSRect(x: foot, y: foot, width: max(stage.bounds.width - 2 * foot, 0), height: high)
      : NSRect(x: lineInset, y: 1, width: max(stage.bounds.width - 2 * lineInset, 0), height: lineHigh)
    window?.invalidateCursorRects(for: self)
    needsLayout = true
  }

  override open func layout() {
    super.layout()
    card.frame = bounds
    let inside = bounds.width - 2 * cardInset
    let line = open ? NSRect(x: cardInset, y: bounds.maxY - headHigh, width: inside, height: headHigh) : bounds
    var (left, right) = (line.minX, line.maxX)
    func put(_ view: NSView, atLeft: Bool) {
      if view.isHidden { return }
      let size = view.fittingSize, wide = min(size.width, max(right - left, 0))
      // a button of words alone is as high as they are, which is less than a pointer is sure of
      let high = view is NSButton ? max(size.height, lineHigh) : size.height
      let foot = (line.midY - high / 2).rounded()
      view.frame = NSRect(x: atLeft ? left : right - wide, y: foot, width: wide, height: high)
      if atLeft { left += wide + gap } else { right -= wide + gap }
    }
    put(lanes, atLeft: true)
    // a narrow line keeps its marks: what went wrong is told by their colour and shape, and its count goes first
    count.isHidden = store.problems == 0 || line.width < 420
    // a narrow card keeps its words: a trackpad and the keyboard hold more time or less as the three buttons do
    for view in [less, more, all] { view.isHidden = !open || line.width < 620 }
    for view in [after, count, before, all, more, less, request, live] { put(view, atLeft: false) }
    if open {
      put(words, atLeft: true)
      let most = max(right - words.frame.minX, 0)
      if words.frame.width > most { words.frame.size.width = most }
      track.frame = NSRect(x: cardInset, y: 6, width: inside, height: bounds.height - headHigh - 8)
    } else {
      // live, the window's own line over the device says so
      words.isHidden = track.isLive || line.width < 320
      put(words, atLeft: false)
      track.frame = NSRect(x: left, y: 0, width: max(right - left, 0), height: bounds.height)
    }
  }
}
