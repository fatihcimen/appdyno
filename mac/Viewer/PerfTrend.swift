// The cards of live readings, in the Performance pane and beside a window's device: a figure, its last minute on a
// chart with a scale, how it stands in words, and what it cannot say, in a person's words. Each lays them out and feeds
// them.
import AppKit

private let seconds = 60
private let chartHigh = 34.0, paneWide = 264.0, noteTakes = 20.0, figureSize = 20.0
/// A card's room over and under what it holds, what a reading adds to it, and the row of one with none.
private let cardTall = 8.0, roomier = 2.0, unreadHigh = 16.0, dashSize = 13.0

/// What a line of readings shows: what it means to a person, and the scale it is drawn on.
private struct Reading {
  let field, title, unit, about: String
  var least = 0.0, room = 0.0

  /// By the colour each has everywhere: the pane's three first.
  static let all = [
    Reading(
      field: "fps", title: "Frame rate", unit: "fps",
      about: "Frames each second: 60 is smooth on a 60 Hz screen; Still means no motion", least: 60),
    Reading(
      field: "cpuPercent", title: "CPU", unit: "%",
      about: "Share of one core the app uses. Under 60% is good; over 90% slows the app", least: 100),
    Reading(
      field: "memoryMb", title: "Memory", unit: "MB",
      about: "Memory the app holds now. A line that only climbs as steps repeat is a leak", room: 0.25),
    Reading(
      field: "jankyFrames", title: "Jank", unit: "frames",
      about: "Frames that came late each second. More than 3 is poor", least: 4),
    Reading(
      field: "frozenFrames", title: "Frozen", unit: "frames",
      about: "Frames that took longer than 700 ms. A person sees each as a freeze", least: 1),
    Reading(
      field: "networkInKbps", title: "Network", unit: "kbit/s",
      about: "What the app receives each second", room: 0.25)
  ]
}

/// Why an app's frames are not counted that a measure would count.
private let unprobed = "This app runs without the frame probe"
/// What a source says of a reading it has not, as a person reads it: the words of a tool's own parts are not theirs.
private let reasons = [
  unprobed:
    "Its frame rate shows after Measure Scroll, which restarts the app to count its frames.",
  "Counting begins": "Counting starts with the next second.",
  "Another measure began counting the frames again": "Another measure started counting its frames again.",
  "Too slow to read each second here": "This device is too slow to read it each second."
]

@objc @implementation extension MVTrend {
  let field, unit, about: String
  let dot: NSColor
  /// With no reading its card is one low row, its name and a dash in quiet ink: three tall cards of nothing under heavy
  /// dashes were the loudest of a pane that had nothing to say yet.
  var reads = false {
    didSet { if reads != oldValue { dress() } }
  }
  let now = MVText("–", .body), title: NSTextField, line = MVSpark()
  // how it stands, in words and a symbol, and its minute summed up: a chart alone says neither
  private final let mark = MVInk(symbol: "circle", color: MVQuietColor(), size: 11)
  let state = MVText("", .sub), minute = MVText("", .sub)
  let judged: NSView
  // what it cannot say stands in the same card, whole in as many lines as it takes: two cut the frame rate's in
  // Turkish after "Ölç'ten sonra", its last word lost
  let why = MVWrappedText("", .note)
  let reason: NSView
  let body: NSView
  private final let column: NSStackView
  private final let low: NSLayoutConstraint
  var view: NSView
  /// The last minute's readings, which its line under the chart sums up.
  @objc(_seen) private final var seen: [Double] = []

  init?(field: String, wide: CGFloat) {
    guard let hue = Reading.all.firstIndex(where: { $0.field == field }) else { return nil }
    let reading = Reading.all[hue]
    (self.field, unit, about) = (reading.field, reading.unit, MVWord(reading.about))
    now.alignment = .right
    dot = MVHue(hue)
    title = MVText(reading.title, .callout)
    let name = named(title, dot)
    (line.capacity, line.color, line.least, line.room) = (seconds, dot, reading.least, reading.room)
    (line.stays, line.fills, line.glows) = (true, true, true)
    line.heightAnchor.constraint(equalToConstant: chartHigh).isActive = true
    // its figures as even as the reading's over it, as they change each second
    minute.font = .monospacedDigitSystemFont(ofSize: minute.font?.pointSize ?? 11, weight: .regular)
    MVHoldContent(minute)
    let judged = NSStackView(views: [mark, state, minute])
    judged.spacing = 4
    judged.setCustomSpacing(8, after: state)
    judged.isHidden = true
    self.judged = judged
    why.maximumNumberOfLines = 0
    why.preferredMaxLayoutWidth = wide - noteTakes
    let reason = NSStackView(views: [MVInk(symbol: "info.circle", color: MVQuietColor(), size: 11), why])
    reason.spacing = 6
    reason.alignment = .top
    reason.isHidden = true
    self.reason = reason
    let head = MVPlaceRow(name, [now])
    low = head.heightAnchor.constraint(equalToConstant: unreadHigh)
    column = MVPlaceColumn([head, line, judged, reason], 4)
    body = column
    view = body
    super.init()
    dress()
  }

  private final func dress() {
    now.font = reads ? MVRoundedFont(figureSize, .semibold) : .systemFont(ofSize: dashSize)
    for words in [now, title] { words.textColor = reads ? MVInkColor() : MVQuietColor() }
    line.isHidden = !reads
    low.isActive = !reads
    column.edgeInsets = NSEdgeInsets(top: reads ? roomier : 0, left: 0, bottom: reads ? roomier : 0, right: 0)
    if reads { return }
    judged.isHidden = true
    now.stringValue = "–"
  }

  /// A reading taken into its card: how it stands, in words and a symbol, and its last minute's low, high and average.
  func judge(_ value: Double, sample: [AnyHashable: Any]) {
    seen.append(value.isFinite ? value : 0)
    seen.removeFirst(max(seen.count - seconds, 0))
    let isRate = field == "fps"
    let stands = isRate ? MVFramesState(sample) : MVStateOf(field, value)
    let symbol = MVLiveSymbol(stands)
    mark.isHidden = symbol == nil
    state.isHidden = symbol == nil
    if let symbol { mark.paint(symbol, color: MVLiveColor(stands)) }
    state.stringValue = MVLiveWords(stands)
    state.textColor = MVLiveColor(stands)
    minute.stringValue = summed(isRate: isRate)
    judged.isHidden = symbol == nil && seen.count < 2
  }

  private final func summed(isRate: Bool) -> String {
    guard seen.count > 1, let low = seen.min(), let high = seen.max() else { return "" }
    // frames are drawn only while something moves: a still second's 0 in the average read as a slow app
    let moved = isRate ? seen.filter { $0 > 0 } : seen
    if moved.isEmpty { return MVWord("Last minute: still") }
    let mean = moved.reduce(0, +) / Double(moved.count)
    let average = MVReadingWords((mean * 10).rounded() / 10, unit)
    if figure(low) == figure(high) { return MVFormat("Last minute: steady at %@", [average]) }
    let figures = [figure(low), figure(high), average]
    return moved.count < seen.count
      ? MVFormat("Last minute: %@–%@, average %@ while something moved", figures)
      : MVFormat("Last minute: %@–%@, average %@", figures)
  }

  /// Its line and its minute gone: one line is one app's.
  final func clear() {
    line.clear()
    seen = []
    judged.isHidden = true
  }
}

@_cdecl("MVTrendFields") func trendFields() -> NSArray {
  ["fps", "jankyFrames", "frozenFrames", "cpuPercent", "memoryMb", "networkInKbps"]
}

/// A reading's name after a dot in its colour, which its line on a chart has too.
@MainActor private func named(_ title: NSTextField, _ dot: NSColor) -> NSView {
  let name = NSStackView(views: [MVInk(symbol: "circle.fill", color: dot, size: 8), title])
  name.spacing = 6
  return name
}

/// A card of one row in a reading's place: its name, and what stands for its figure.
@MainActor func paneTrendRow(_ field: String, _ title: String, _ end: NSView) -> NSView {
  let hue = Reading.all.firstIndex { $0.field == field } ?? 0
  let card = MVCard(MVPaneFoot([named(MVText(title, .callout), MVHue(hue))], [end]), cardTall)
  card.toolTip = MVWord(Reading.all[hue].about)
  return card
}

/// The pane's three cards, a figure and its minute each: what the app takes, then how it draws.
@MainActor func paneTrends() -> [MVTrend] {
  let cards = ["cpuPercent", "memoryMb", "fps"].compactMap { MVTrend(field: $0, wide: paneWide) }
  for card in cards {
    card.view = MVCard(card.body, cardTall)
    card.view.toolTip = card.about
  }
  return cards
}

@_cdecl("MVTrends") @MainActor func trends() -> NSArray { paneTrends() as NSArray }

@_cdecl("MVReasonOf") func reasonOf(_ sample: NSDictionary, _ field: NSString) -> NSString {
  missing(field as String, in: Told(sample)) as NSString
}

/// What a source says of a reading it has not, in a person's words; none where it says nothing.
func missing(_ field: String, in sample: Told) -> String {
  let why = sourced(field, in: sample)
  return reasons[why] ?? why
}

/// Whether a measure would count the frames of the app in front, which nothing counts now.
func isUnprobed(_ sample: Told) -> Bool { sourced("fps", in: sample) == unprobed }

/// The same as its source says it, begun as a sentence, and of this app where it names it.
private func sourced(_ field: String, in sample: Told) -> String {
  guard var why = sample["absent"].words(field) else { return "" }
  if let app = sample.words("app") { why = why.replacingOccurrences(of: app, with: "This app") }
  return why.prefix(1).uppercased() + why.dropFirst()
}

/// A figure with no unit, as the minute's low and high are said.
private func figure(_ value: Double) -> String {
  value >= 100 || value == value.rounded() ? String(format: "%.0f", value) : MVDecimal(value)
}
