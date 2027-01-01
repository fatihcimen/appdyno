// The timeline drawn: a mark for each thing that happened, all in one line or a lane for each kind, with the time under
// them, and the moment looked at through them all.
import AppKit

private let marks = 7.0, problemHigh = 14.0, problemWide = 3.0, barHigh = 6.0, barLeast = 4.0
private let axisHigh = 18.0, tickApart = 84.0
private let steps = [1.0, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].map { $0 * 1000 }

private let seconds = clockFormat("jmmss"), minutes = clockFormat("jmm")

private func clockFormat(_ template: String) -> DateFormatter {
  let format = DateFormatter()
  format.locale = .autoupdatingCurrent
  format.setLocalizedDateFormatFromTemplate(template)
  return format
}

@MainActor extension TimelineTrack {
  /// The things in sight, oldest first, each where it stands.
  private var inSight: ArraySlice<TimelineEvent> {
    store.events[store.index(from: end - span - 120_000)..<store.index(from: end)]
  }

  func drawLine() {
    let middle = bounds.midY
    MVRule(0.22).setFill()
    NSRect(x: 0, y: middle - 0.5, width: bounds.width, height: 1).fill()
    for event in inSight where event.end >= end - span { draw(event, at: middle) }
  }

  func draw(_ event: TimelineEvent, at y: Double) {
    let x = x(event.at), isChosen = event.key == chosen
    if event.kind == .request {
      let to = event.isOpen ? self.x(end) : self.x(event.end), wide = max(to - x, barLeast)
      let bar = NSRect(x: max(x, labelWide), y: y - barHigh / 2, width: wide - max(labelWide - x, 0), height: barHigh)
      (event.isProblem ? MVRed() : MVAccent().withAlphaComponent(event.isOpen ? 0.45 : 0.85)).setFill()
      NSBezierPath(roundedRect: bar, xRadius: barHigh / 2, yRadius: barHigh / 2).fill()
    } else if !event.isProblem, x >= labelWide {
      drawMark(event.kind, at: NSPoint(x: x, y: y))
    }
    // what failed is told by its shape too: a post as tall as the line, at the moment it did
    if event.isProblem, self.x(event.moment) >= labelWide {
      let left = self.x(event.moment) - problemWide / 2
      let post = NSRect(x: left, y: y - problemHigh / 2, width: problemWide, height: problemHigh)
      MVRed().setFill()
      NSBezierPath(roundedRect: post, xRadius: 1.5, yRadius: 1.5).fill()
    }
    if isChosen {
      MVInkColor().setStroke()
      let ring = NSBezierPath(ovalIn: NSRect(x: self.x(event.moment) - 6, y: y - 6, width: 12, height: 12))
      ring.lineWidth = 1.5
      ring.stroke()
    }
  }

  /// An agent's act is a full dot, a person's own a ring, and what the log says a diamond.
  private func drawMark(_ kind: TimelineKind, at: NSPoint) {
    let box = NSRect(x: at.x - marks / 2, y: at.y - marks / 2, width: marks, height: marks)
    switch kind {
    case .agent:
      MVAgent().setFill()
      NSBezierPath(ovalIn: box).fill()
    case .you:
      let ring = NSBezierPath(ovalIn: box.insetBy(dx: 1, dy: 1))
      ring.lineWidth = 2
      MVInkColor().setStroke()
      ring.stroke()
    default:
      let shape = NSBezierPath()
      shape.move(to: NSPoint(x: box.midX, y: box.minY))
      shape.line(to: NSPoint(x: box.maxX, y: box.midY))
      shape.line(to: NSPoint(x: box.midX, y: box.maxY))
      shape.line(to: NSPoint(x: box.minX, y: box.midY))
      shape.close()
      (kind == .warning ? MVOrange() : MVRed()).setFill()
      shape.fill()
    }
  }

  func drawMoment() {
    let x = x(moment)
    guard x >= labelWide, x <= bounds.width else { return }
    MVInkColor().setFill()
    NSRect(x: x - 0.75, y: 0, width: 1.5, height: bounds.height - (isOpen ? axisHigh : 0)).fill()
  }

  // MARK: - The lanes

  private var laneHigh: Double { max((bounds.height - axisHigh) / Double(TimelineLane.allCases.count), 1) }
  func lane(at y: Double) -> TimelineLane? { TimelineLane(rawValue: Int(y / laneHigh)) }

  func drawLanes() {
    let high = laneHigh, font = MVPaneFont(11, .regular), digits = MVPaneDigits(11, .medium)
    for lane in TimelineLane.allCases {
      let top = Double(lane.rawValue) * high, middle = top + high / 2
      if lane.rawValue > 0 {
        MVRule(0.10).setFill()
        NSRect(x: 0, y: top, width: bounds.width, height: 1).fill()
      }
      let name = NSAttributedString(
        string: MVWord(lane.name), attributes: [.font: font, .foregroundColor: MVQuietColor()])
      name.draw(at: NSPoint(x: 2, y: middle - name.size().height / 2))
      if lane.isGauge {
        drawGauge(lane, in: NSRect(x: labelWide, y: top + 3, width: wide, height: high - 5), digits: digits)
      }
    }
    NSGraphicsContext.saveGraphicsState()
    NSRect(x: labelWide, y: 0, width: wide + 2, height: bounds.height - axisHigh).clip()
    for lane in [TimelineLane.steps, .network, .logs] { drawEvents(lane, high, font) }
    if offersNetwork { drawOffer(high, font) }
    NSGraphicsContext.restoreGraphicsState()
    drawAxis(font)
  }

  /// Nothing is captured and nothing was: the lane says where a capture is started, and a click goes there.
  var offersNetwork: Bool { isOpen && !store.captures && !store.events.contains { $0.lane == .network } }

  private func drawOffer(_ high: Double, _ font: NSFont) {
    let said = NSAttributedString(
      string: MVWord("Start a capture to see requests here"), attributes: [.font: font, .foregroundColor: MVAccent()])
    let middle = (Double(TimelineLane.network.rawValue) + 0.5) * high
    said.draw(at: NSPoint(x: labelWide + 4, y: middle - said.size().height / 2))
  }

  /// A lane's things, each with its words after it where the next leaves them room.
  private func drawEvents(_ lane: TimelineLane, _ high: Double, _ font: NSFont) {
    let all = inSight.filter { $0.lane == lane && $0.end >= end - span }
    let middle = (Double(lane.rawValue) + 0.5) * high
    var words = [NSAttributedString.Key.font: font, .foregroundColor: MVQuietColor()] as [NSAttributedString.Key: Any]
    for (at, event) in all.enumerated() {
      draw(event, at: middle)
      let from = (lane == .network ? max(x(event.end), x(event.at) + barLeast) : x(event.at)) + 8
      let next = at + 1 < all.count ? x(all[at + 1].at) - 6 : bounds.width
      if next - from < 40 { continue }
      words[.foregroundColor] = event.isProblem ? MVRed() : MVQuietColor()
      let said = event.says as NSString, tall = font.boundingRectForFont.height
      said.draw(
        with: NSRect(x: from, y: middle - tall / 2, width: next - from, height: tall),
        options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: words)
    }
  }

  /// A gauge's line over the time in sight, its top its highest there; and its figure at the moment looked at.
  private func drawGauge(_ lane: TimelineLane, in box: NSRect, digits: NSFont) {
    let seen = store.readings.filter { $0.at >= end - span - 2000 && $0.at <= end }
    let top = max(seen.compactMap { $0.value(lane) }.max() ?? 0, lane == .cpu ? 100 : 1) * 1.1
    let line = NSBezierPath()
    var last = -Double.infinity
    for reading in seen {
      guard let value = reading.value(lane) else { continue }
      let to = NSPoint(x: max(x(reading.at), box.minX), y: box.maxY - value / top * box.height)
      // where nothing was read there is no line
      if reading.at - last > 5000 { line.move(to: to) } else { line.line(to: to) }
      last = reading.at
    }
    (lane == .cpu ? MVGreen() : MVAccent()).setStroke()
    line.lineWidth = 1.5
    line.stroke()
    guard let value = store.reading(at: isLive ? clock() : moment)?.value(lane) else { return }
    let figure = lane == .cpu ? MVPercent(value.rounded()) : "\(MVFigure(value, 0)) MB"
    let said = NSAttributedString(string: figure, attributes: [.font: digits, .foregroundColor: MVInkColor()])
    said.draw(at: NSPoint(x: labelWide - 8 - said.size().width, y: box.midY - said.size().height / 2))
  }

  private func drawAxis(_ font: NSFont) {
    let step = steps.first { $0 / span * wide >= tickApart } ?? 3_600_000
    let words = [NSAttributedString.Key.font: font, .foregroundColor: MVQuietColor()] as [NSAttributedString.Key: Any]
    var at = ((end - span) / step).rounded(.up) * step
    while at <= end {
      let x = x(at)
      MVRule(0.25).setFill()
      NSRect(x: x, y: bounds.height - axisHigh, width: 1, height: 4).fill()
      let clock = step < 60_000 ? seconds : minutes
      let said = NSAttributedString(
        string: clock.string(from: Date(timeIntervalSince1970: at / 1000)), attributes: words)
      let wide = said.size().width
      if x - wide / 2 >= labelWide, x + wide / 2 <= bounds.width {
        said.draw(at: NSPoint(x: x - wide / 2, y: bounds.height - axisHigh + 4))
      }
      at += step
    }
  }
}
