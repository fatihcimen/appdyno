// When the requests of a capture came, drawn as one low line over the Network window's list: a bar to each stretch of
// time, and the time at its two ends. A stretch taken, by the pointer or by the keys, narrows the list to it.
import AppKit

/// The fewest requests it is worth its room for, and the fewest stretches.
private let fewest = 20, fewestStretches = 3
private let lineHigh = 30.0, side = 14.0, apart = 10.0, barsFrom = 5.0, widest = 10.0
/// How far from a bar a click still means it.
private let reach = 10.0
private let awayKept = "networkSpreadHidden"

private let clocks: [String: DateFormatter] = Dictionary(
  uniqueKeysWithValues: ["HH:mm:ss.S", "HH:mm:ss", "HH:mm", "d MMM HH:mm"].map {
    let clock = DateFormatter()
    clock.dateFormat = $0
    return ($0, clock)
  })

/// A time no finer than a stretch of that many ms tells apart.
private func clock(_ ms: Double, step: Double) -> String {
  let how = step < 1000 ? "HH:mm:ss.S" : step < 60_000 ? "HH:mm:ss" : step < 3_600_000 ? "HH:mm" : "d MMM HH:mm"
  return clocks[how]?.string(from: Date(timeIntervalSince1970: ms / 1000)) ?? ""
}

/// From one time to another, as fine as both are whole numbers of.
private func span(_ from: Double, _ to: Double) -> String {
  let isWhole = { (step: Double) in [from, to].allSatisfy { $0.remainder(dividingBy: step) == 0 } }
  let step = [3_600_000.0, 60_000, 1000].first(where: isWhole) ?? 100
  return "\(clock(from, step: step)) – \(clock(to, step: step))"
}

@_cdecl("MVNetworkRangeSays") public func rangeSays(_ range: NSDictionary) -> NSString {
  guard let from = range["from"] as? Double, let to = range["to"] as? Double else { return "" }
  return span(from, to + 1) as NSString
}

/// How many requests, and how many problems where there are any.
private func counted(_ all: Int, _ bad: Int) -> String {
  let requests = MVFormat(all == 1 ? "%@ request" : "%@ requests", [MVCount(UInt(all))])
  return bad == 0 ? requests : "\(requests), \(MVFormat(bad == 1 ? "%@ problem" : "%@ problems", [MVCount(UInt(bad))]))"
}

private struct Spread: Equatable {
  let from: Double, step: Double
  let all: [Int], bad: [Int]

  init?(_ told: [AnyHashable: Any]?) {
    guard let told, let from = told["from"] as? Double, let step = told["step"] as? Double, step > 0,
      let all = told["all"] as? [Int], let bad = told["bad"] as? [Int], !all.isEmpty, all.count == bad.count
    else { return nil }
    (self.from, self.step, self.all, self.bad) = (from, step, all, bad)
  }

  var isLong: Bool { all.reduce(0, +) >= fewest && all.count >= fewestStretches }
  func start(_ at: Int) -> Double { from + step * Double(at) }
  func sum(_ part: ClosedRange<Int>) -> String { counted(all[part].reduce(0, +), bad[part].reduce(0, +)) }
  /// The stretches a time reaches into; none where it has none of them.
  func stretches(_ range: [String: NSNumber]?) -> ClosedRange<Int>? {
    guard let range, let from = range["from"]?.doubleValue, let to = range["to"]?.doubleValue else { return nil }
    let low = Int(floor((from - self.from) / step)), high = Int(floor((to - self.from) / step))
    return high < 0 || low >= all.count || high < low ? nil : max(low, 0)...min(high, all.count - 1)
  }
}

@objc @implementation extension MVNetworkSpread {
  private final let filter: MVFilterField
  @nonobjc private final var spread: Spread?
  private final var mayStand = false
  /// Where a press began, and the stretches drawn since, which are asked for as it ends.
  private final var began: Int?
  @nonobjc private final var drawn: ClosedRange<Int>?
  /// The end the keys move: with Shift the other one stays.
  private final var head: Int?
  private lazy final var high = heightAnchor.constraint(equalToConstant: lineHigh)

  init(filter: MVFilterField) {
    self.filter = filter
    super.init(frame: .zero)
    translatesAutoresizingMaskIntoConstraints = false
    identifier = NSUserInterfaceItemIdentifier("networkSpread")
    high.isActive = true
    isHidden = true
    away = MVDefaults().bool(forKey: awayKept) && !MVPlaceIsBehind()
    focusRingType = .exterior
    setAccessibilityElement(true)
    setAccessibilityRole(.slider)
    setAccessibilityLabel(MVWord("Requests over time"))
    setAccessibilityHelp(MVWord("Draw a stretch of time to list only its requests"))
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  var away: Bool = false {
    didSet {
      if away != oldValue, !MVPlaceIsBehind() { MVDefaults().set(away, forKey: awayKept) }
      tell()
    }
  }
  var has: Bool { mayStand && (spread?.isLong ?? false) }

  private final var chosen: ClosedRange<Int>? { drawn ?? spread?.stretches(filter.narrow.range) }

  func take(_ told: [AnyHashable: Any]?) -> Bool {
    let now = Spread(told)
    if now != spread {
      spread = now
      hints()
    }
    let gone = filter.narrow.range != nil && now?.stretches(filter.narrow.range) == nil
    if gone { filter.narrow.range = nil }
    tell()
    return gone
  }

  func stand(_ stands: Bool) {
    mayStand = stands
    tell()
  }

  private final func tell() {
    isHidden = away || !has
    needsDisplay = true
  }

  /// The list narrowed to those stretches, or to none.
  @nonobjc private final func ask(_ part: ClosedRange<Int>?) {
    guard let spread else { return }
    filter.narrow.range = part.map {
      ["from": spread.start($0.lowerBound) as NSNumber, "to": (spread.start($0.upperBound + 1) - 1) as NSNumber]
    }
    filter.changed(nil)
    needsDisplay = true
    NSAccessibility.post(element: self, notification: .valueChanged)
  }

  // MARK: as it is drawn

  private final var line: NSFont { MVPaneDigits(11, .regular) }
  private final var ends: [String] {
    guard let spread else { return ["", ""] }
    return [clock(spread.start(0), step: spread.step), clock(spread.start(spread.all.count), step: spread.step)]
  }
  /// Between the two times, over the line the bars stand on.
  private final var room: NSRect {
    let wide = ends.map { ceil(($0 as NSString).size(withAttributes: [.font: line]).width) }
    let from = side + wide[0] + apart
    let width = max(bounds.width - side - wide[1] - apart - from, 1)
    return NSRect(x: from, y: barsFrom, width: width, height: bounds.height - 2 * barsFrom)
  }

  @objc(stretch:) func stretch(_ at: UInt) -> NSRect {
    let room = room, wide = room.width / CGFloat(max(spread?.all.count ?? 1, 1))
    return NSRect(x: room.minX + wide * CGFloat(at), y: room.minY, width: wide, height: room.height)
  }

  override open func draw(_: NSRect) {
    guard let spread, let most = spread.all.max(), most > 0 else { return }
    let room = room, chosen = chosen
    if let chosen {
      let ground = stretch(UInt(chosen.lowerBound)).union(stretch(UInt(chosen.upperBound))).insetBy(dx: -1, dy: -3)
      MVAccent().withAlphaComponent(0.18).setFill()
      NSBezierPath(roundedRect: ground, xRadius: 6, yRadius: 6).fill()
    }
    MVRule(0.2).setFill()
    NSRect(x: room.minX, y: room.minY - 1, width: room.width, height: 1).fill()
    for (at, many) in spread.all.enumerated() where many > 0 {
      let part = stretch(UInt(at)), wide = min(max(part.width - 1, 1), widest)
      let dims = chosen.map { !$0.contains(at) } ?? false
      // the least a bar can be seen at, whatever the busiest came to
      let tall = max(round(room.height * CGFloat(many) / CGFloat(most)), 2)
      var bar = NSRect(x: part.midX - wide / 2, y: room.minY, width: wide, height: tall)
      MVQuietColor().withAlphaComponent(dims ? 0.3 : 0.75).setFill()
      bar.fill()
      if spread.bad[at] == 0 { continue }
      bar.size.height = max(round(tall * CGFloat(spread.bad[at]) / CGFloat(many)), 2)
      MVRed().withAlphaComponent(dims ? 0.4 : 1).setFill()
      bar.fill()
    }
    let ink: [NSAttributedString.Key: Any] = [.font: line, .foregroundColor: MVQuietColor()]
    for (at, words) in ends.enumerated() {
      let size = (words as NSString).size(withAttributes: ink)
      let from = at == 0 ? side : bounds.width - side - ceil(size.width)
      (words as NSString).draw(at: NSPoint(x: from, y: (bounds.height - size.height) / 2), withAttributes: ink)
    }
  }

  /// What came in each stretch, under the pointer.
  private final func hints() {
    removeAllToolTips()
    guard let spread else { return }
    for at in spread.all.indices where spread.all[at] > 0 {
      var part = stretch(UInt(at))
      (part.origin.y, part.size.height) = (0, bounds.height)
      addToolTip(part, owner: self, userData: nil)
    }
  }

  override open func setFrameSize(_ size: NSSize) {
    super.setFrameSize(size)
    hints()
  }

  // MARK: by the pointer

  private final func place(_ event: NSEvent) -> Int? {
    guard let count = spread?.all.count else { return nil }
    let room = room, x = convert(event.locationInWindow, from: nil).x
    return min(max(Int(floor((x - room.minX) / room.width * CGFloat(count))), 0), count - 1)
  }

  /// The stretch with a request a click means: under it, or the nearest within reach.
  private final func meant(_ at: Int) -> Int? {
    guard let spread else { return nil }
    let wide = room.width / CGFloat(spread.all.count), far = Int(max(reach / wide, 1))
    return spread.all.indices.filter { spread.all[$0] > 0 && abs($0 - at) <= far }.min { abs($0 - at) < abs($1 - at) }
  }

  override open func acceptsFirstMouse(for _: NSEvent?) -> Bool { true }

  override open func mouseDown(with event: NSEvent) { began = place(event) }

  override open func mouseDragged(with event: NSEvent) {
    guard let began, let at = place(event) else { return }
    drawn = min(began, at)...max(began, at)
    needsDisplay = true
  }

  override open func mouseUp(with _: NSEvent) {
    defer { (began, drawn, head) = (nil, nil, nil) }
    guard let began else { return }
    if let drawn, drawn.count > 1 {
      ask(drawn)
      return
    }
    let now = spread?.stretches(filter.narrow.range), at = meant(began)
    // a click on the one stretch taken lets it go, and one where nothing is near does as well
    ask(at.flatMap { now == $0...$0 ? nil : $0...$0 })
  }

  override open func menu(for _: NSEvent) -> NSMenu? {
    let menu = NSMenu()
    menu.addItem(withTitle: MVWord("Hide Request Density"), action: #selector(putAway), keyEquivalent: "").target = self
    return menu
  }

  private func putAway() { away = true }

  // MARK: by the keys

  override open var acceptsFirstResponder: Bool { NSApp.isFullKeyboardAccessEnabled }
  override open func drawFocusRingMask() {
    NSBezierPath(roundedRect: focusRingMaskBounds, xRadius: 6, yRadius: 6).fill()
  }

  override open var focusRingMaskBounds: NSRect { bounds.insetBy(dx: 6, dy: 1) }

  override open func keyDown(with event: NSEvent) {
    let adds = event.modifierFlags.contains(.shift), isEscape = event.charactersIgnoringModifiers == "\u{1b}"
    switch event.specialKey {
    case .leftArrow: step(-1, adds: adds)
    case .rightArrow: step(1, adds: adds)
    case .delete, .deleteForward: ask(nil)
    default: if isEscape, filter.narrow.range != nil { ask(nil) } else { super.keyDown(with: event) }
    }
  }

  /// To the next stretch that has a request, the latest first where none is taken; `adds`, to all up to it.
  private final func step(_ way: Int, adds: Bool) {
    guard let spread else { return }
    let now = spread.stretches(filter.narrow.range), isBack = way < 0
    if now == nil { head = nil }
    let from = head ?? (isBack ? now?.lowerBound : now?.upperBound) ?? (isBack ? spread.all.count : -1)
    let rest = stride(from: from + way, through: isBack ? 0 : spread.all.count - 1, by: way)
    guard let to = rest.first(where: { spread.all[$0] > 0 }) else { return }
    // the end that stays is the one the head is not at
    let held = adds ? now.map { from == $0.lowerBound ? $0.upperBound : $0.lowerBound } ?? to : to
    head = to
    ask(min(held, to)...max(held, to))
  }

  override open func accessibilityValue() -> Any? {
    guard let spread else { return nil }
    let part = chosen ?? 0...(spread.all.count - 1)
    return "\(span(spread.start(part.lowerBound), spread.start(part.upperBound + 1))), \(spread.sum(part))"
  }

  override open func accessibilityPerformIncrement() -> Bool {
    step(1, adds: false)
    return true
  }

  override open func accessibilityPerformDecrement() -> Bool {
    step(-1, adds: false)
    return true
  }
}

extension MVNetworkSpread: NSViewToolTipOwner {
  public func view(
    _: NSView, stringForToolTip _: NSView.ToolTipTag, point: NSPoint, userData _: UnsafeMutableRawPointer?
  ) -> String {
    guard let spread else { return "" }
    let room = room, part = Int((point.x - room.minX) / room.width * CGFloat(spread.all.count))
    let at = min(max(part, 0), spread.all.count - 1)
    return "\(clock(spread.start(at), step: spread.step)) · \(spread.sum(at...at))"
  }
}

extension MVNetworkSpread: MVTakesTextSize {
  public func take() {
    high.constant = round(lineHigh * max(MVPaneTextScale(), 1))
    needsDisplay = true
  }
}
