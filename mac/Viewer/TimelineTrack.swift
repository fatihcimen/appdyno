// The timeline under a person's hand: how much of the time it holds, and what of it is looked at. Dragged along, it
// looks at each moment passed; scrolled, it goes back in time; pinched, it holds more of it or less.
import AppKit

private let least = 10_000.0, longest = 3_600_000.0
/// It holds what there is as it begins, and no more than the last minutes of a long one, until a person says how much.
private let first = 30_000.0...180_000.0
/// How near a mark the pointer takes it, in points.
private let near = 6.0

@MainActor final class TimelineTrack: NSView {
  let store: TimelineStore
  /// The Mac's clock, or a test's.
  var clock = timelineNow
  /// A lane for each kind, or all in one line.
  var isOpen = false { didSet { needsDisplay = true } }
  /// What is looked at: a thing chosen, a moment, or neither while the device stands live.
  private(set) var chosen: String?
  private(set) var moment = MVLiveMoment
  var onMoment: (() -> Void)?
  var onRequest: ((Int) -> Void)?
  /// The words that stand where no request can, clicked.
  var onNetwork: (() -> Void)?
  /// How much time it holds: as much as a person said, else as it did when they began to look back, else what there is.
  var span: Double { zoomed ?? halted ?? min(holding(since: store.followedSince), first.upperBound) }
  private var zoomed: Double?, halted: Double?
  /// All of it from a time on, with a little room, and no less than its first span.
  private func holding(since began: Double?) -> Double {
    max((clock() - (began ?? clock())) * 1.05, first.lowerBound)
  }
  /// Where it ends: now, or where a person left it.
  private var until: Double? { didSet { halted = until == nil ? nil : halted ?? span } }

  init(_ store: TimelineStore) {
    self.store = store
    super.init(frame: .zero)
    identifier = .init("timelineTrack")
    setAccessibilityElement(true)
    setAccessibilityRole(.slider)
    setAccessibilityLabel(MVWord("What happened on this device"))
    addToolTip(bounds, owner: self, userData: nil)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override var isFlipped: Bool { true }
  override var acceptsFirstResponder: Bool { true }
  override func acceptsFirstMouse(for _: NSEvent?) -> Bool { true }

  var isLive: Bool { moment == MVLiveMoment }
  /// It moves on with the clock, and something on it does.
  var flows: Bool { until == nil && !store.events.isEmpty && (store.events.last?.end ?? 0) > clock() - span }

  // MARK: - Where a time stands

  /// The lanes' names and figures stand before them.
  var labelWide: Double { isOpen ? 112 : 0 }
  var wide: Double { max(bounds.width - labelWide - 2, 1) }
  var end: Double { until ?? clock() }
  func x(_ at: Double) -> Double { labelWide + wide * (1 - (end - at) / span) }
  func time(_ x: Double) -> Double { end - (1 - (x - labelWide) / wide) * span }

  /// Its marks as they stand now, the last drawn first under the pointer.
  private func event(near x: Double, _ y: Double) -> TimelineEvent? {
    let from = time(x - near)
    // a long request began before what is in sight
    let held = store.events[store.index(from: from - 120_000)..<store.index(from: time(x + near))]
    let lane = isOpen ? self.lane(at: y) : nil
    let hit = held.filter { $0.end >= from && (lane == nil || $0.lane == lane) }
    return hit.last(where: \.isProblem) ?? hit.min { abs(self.x($0.moment) - x) < abs(self.x($1.moment) - x) }
  }

  // MARK: - What is looked at

  func look(at event: TimelineEvent) {
    (chosen, moment) = (event.key, event.moment)
    reveal(event.moment)
    told()
  }

  private func look(at time: Double) {
    if time >= clock() - 250 {
      goLive()
      return
    }
    (chosen, moment) = (nil, time)
    // what moved on under the pointer would be another moment at once
    if until == nil { until = clock() }
    told()
  }

  func goLive() {
    let was = (isLive, until)
    (chosen, moment, until) = (nil, MVLiveMoment, nil)
    needsDisplay = true
    if !was.0 || was.1 != nil { told() }
  }

  private func told() {
    needsDisplay = true
    NSAccessibility.post(element: self, notification: .valueChanged)
    onMoment?()
  }

  func step(_ steps: Int, isProblem: Bool) {
    let from = isLive ? clock() + 1 : moment
    if let event = store.step(steps, from: chosen, at: from, isProblem: isProblem) {
      look(at: event)
    } else if steps > 0, !isProblem, !isLive {
      goLive()
    }
  }

  /// The window moved so that a moment stands in it, a tenth in from the edge it was past.
  private func reveal(_ at: Double) {
    if until == nil { until = clock() }
    let x = x(at)
    if x < labelWide + 4 { until = at + span * 0.9 } else if x > labelWide + wide { until = at + span * 0.1 }
  }

  /// When, and what was chosen there.
  var says: String {
    if isLive { return MVWord("Live") }
    let when = clockWords(moment)
    return store.event(chosen).map { "\(when) · \($0.says)" } ?? when
  }

  // MARK: - How much it holds

  /// `times` as much time, the moment at `x` where it is.
  func zoom(_ times: Double, at x: Double? = nil) {
    let held = min(max(span * times, least), longest)
    guard held != span else { return }
    let x = x ?? (isLive ? labelWide + wide : self.x(moment))
    let at = time(x)
    zoomed = held
    if until != nil { until = at + (1 - (x - labelWide) / wide) * held }
    needsDisplay = true
  }

  /// All there is, or its first span where there is nothing.
  func fit() {
    zoomed = min(holding(since: store.events.first?.at), longest)
    until = isLive ? nil : clock()
    needsDisplay = true
  }

  private func pan(_ points: Double) {
    let moved = end - points / wide * span, now = clock()
    let oldest = min(store.events.first?.at ?? now, now - span)
    until = moved >= now && isLive ? nil : min(max(moved, oldest + span * 0.1), now)
    needsDisplay = true
  }

  // MARK: - By the mouse, a trackpad and the keyboard

  override func mouseDown(with event: NSEvent) {
    window?.makeFirstResponder(self)
    let at = convert(event.locationInWindow, from: nil)
    guard at.x >= labelWide else { return }
    if offersNetwork, lane(at: at.y) == .network {
      onNetwork?()
      return
    }
    if let hit = self.event(near: at.x, at.y) {
      look(at: hit)
      if event.clickCount == 2 { openChosen() }
    } else {
      look(at: time(at.x))
    }
  }

  override func mouseDragged(with event: NSEvent) {
    let x = convert(event.locationInWindow, from: nil).x
    look(at: time(min(max(x, labelWide), labelWide + wide)))
  }

  override func scrollWheel(with event: NSEvent) {
    if event.modifierFlags.contains(.command) {
      zoom(exp(-event.scrollingDeltaY / 60), at: convert(event.locationInWindow, from: nil).x)
    } else if abs(event.scrollingDeltaX) > abs(event.scrollingDeltaY) {
      pan(event.scrollingDeltaX)
    } else {
      super.scrollWheel(with: event)
    }
  }

  override func magnify(with event: NSEvent) {
    zoom(1 / max(1 + event.magnification, 0.2), at: convert(event.locationInWindow, from: nil).x)
  }

  /// ← and → go from one thing to the next, with ⇧ from one that failed to the next; Return opens a request; + and −
  /// hold less and more; Esc is the device live again.
  override func keyDown(with event: NSEvent) {
    let isProblem = event.modifierFlags.contains(.shift)
    switch (event.specialKey, event.charactersIgnoringModifiers) {
    case (.leftArrow, _): step(-1, isProblem: isProblem)
    case (.rightArrow, _): step(1, isProblem: isProblem)
    case (.end, _): goLive()
    case (.carriageReturn, _), (.enter, _): openChosen()
    case (_, "+"), (_, "="): zoom(0.5)
    case (_, "-"): zoom(2)
    case (_, "\u{1b}") where !isLive: goLive()
    default: super.keyDown(with: event)
    }
  }

  private func openChosen() {
    if let request = store.event(chosen)?.request { onRequest?(request) }
  }

  override func accessibilityValue() -> Any? { says }

  override func accessibilityPerformIncrement() -> Bool {
    step(1, isProblem: false)
    return true
  }

  override func accessibilityPerformDecrement() -> Bool {
    step(-1, isProblem: false)
    return true
  }

  override var focusRingMaskBounds: NSRect { bounds }
  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 6, yRadius: 6).fill() }

  override func resetCursorRects() {
    addCursorRect(NSRect(x: labelWide, y: 0, width: wide, height: bounds.height), cursor: .pointingHand)
  }

  override func setFrameSize(_ size: NSSize) {
    super.setFrameSize(size)
    removeAllToolTips()
    addToolTip(bounds, owner: self, userData: nil)
  }

  override func draw(_: NSRect) {
    if isOpen { drawLanes() } else { drawLine() }
    if !isLive { drawMoment() }
  }
}

extension TimelineTrack: NSViewToolTipOwner {
  nonisolated func view(
    _: NSView, stringForToolTip _: NSView.ToolTipTag, point: NSPoint, userData _: UnsafeMutableRawPointer?
  ) -> String {
    MainActor.assumeIsolated {
      guard point.x >= labelWide else { return "" }
      return event(near: point.x, point.y).map { "\(clockWords($0.at)) · \($0.says)" } ?? clockWords(time(point.x))
    }
  }
}
