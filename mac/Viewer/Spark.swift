// A card's line of its last minute: each value as it came, a stutter marked where it fell, and a glow beneath it.
import AppKit

private let history = 60, longest = 600
private let glowAlpha = 0.38

@objc @implementation extension MVSpark {
  var fills = false
  var stays = false
  var glows = false
  var usual = 0.0
  var color: NSColor?
  var least = 0.0 {
    didSet { needsDisplay = true }
  }
  var room = 0.0 {
    didSet { needsDisplay = true }
  }
  var capacity = history {
    didSet { if !(1...longest).contains(capacity) { capacity = min(max(capacity, 1), longest) } }
  }

  /// The readings held, oldest first, and whether each second of them held a stutter, told before its reading is.
  private final var values: [Double] = []
  private final var stutters: [Bool] = []

  /// A reading comes from a device: one that is no number is drawn as none.
  func add(_ value: Double) {
    keep(value.isFinite ? value : 0, in: &values)
    if !stays { isHidden = !values.contains { $0 > 0 } }
    needsDisplay = true
  }

  func mark() { keep(true, in: &stutters) }
  func pass() { keep(false, in: &stutters) }

  private final func keep<Second>(_ second: Second, in held: inout [Second]) {
    held.append(second)
    held.removeFirst(max(held.count - capacity, 0))
  }

  func clear() {
    values = []
    stutters = []
    needsDisplay = true
  }

  override open func draw(_: NSRect) {
    let box = bounds, count = values.count, peak = values.max() ?? 0
    let top = max(usual, least, 1, peak * (1 + room))
    // a long line starts as wide as a short one: its room is not a reason to squeeze its first minute into a corner
    let span = max(fills ? count : max(count, min(capacity, history)), 2)
    let step = box.width / Double(span - 1), tall = box.height - 3
    let across = { (at: Int) in Double(at + span - count) * step }
    let level = { (value: Double) in 1.5 + value / top * tall }
    MVRule(0.14).setStroke()
    rule(at: 0.5, wide: box.width) { $0.lineWidth = 0.5 }
    if usual > 0 { rule(at: level(usual), wide: box.width) { $0.setLineDash([3, 3], count: 2, phase: 0) } }
    let line = NSBezierPath(), ink = color ?? MVAccent()
    for (at, value) in values.enumerated() {
      let point = NSPoint(x: across(at), y: level(value))
      if at == 0 { line.move(to: point) } else { line.line(to: point) }
    }
    if glows, count > 1 { glow(under: line, from: across(0), to: across(count - 1), in: ink) }
    ink.setStroke()
    line.lineWidth = glows ? 2 : 1.5
    line.lineJoinStyle = .round
    line.lineCapStyle = .round
    line.stroke()
    if glows, let last = values.last {
      ink.setFill()
      let end = NSRect(x: across(count - 1) - 5.5, y: level(last) - 2.75, width: 5.5, height: 5.5)
      NSBezierPath(ovalIn: end).fill()
    }
    // a stutter stands where it happened, in the second it happened
    MVRed().setFill()
    for (back, isStutter) in stutters.reversed().prefix(count).enumerated() where isStutter {
      NSRect(x: across(count - 1 - back) - 0.75, y: 0, width: 1.5, height: box.height).fill(using: .copy)
    }
  }

  private final func rule(at level: Double, wide: Double, _ style: (NSBezierPath) -> Void) {
    let rule = NSBezierPath()
    rule.move(to: NSPoint(x: 0, y: level))
    rule.line(to: NSPoint(x: wide, y: level))
    style(rule)
    rule.stroke()
  }

  private final func glow(under line: NSBezierPath, from start: Double, to end: Double, in ink: NSColor) {
    guard let under = line.copy() as? NSBezierPath else { return }
    under.line(to: NSPoint(x: end, y: 0))
    under.line(to: NSPoint(x: start, y: 0))
    under.close()
    let fall = NSGradient(starting: ink.withAlphaComponent(glowAlpha), ending: ink.withAlphaComponent(0))
    fall?.draw(in: under, angle: -90)
  }
}
