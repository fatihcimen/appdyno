// What happened on a device, on one clock: an agent's calls, a person's own acts, the requests, the log's warnings and
// errors, the crashes, and the app's CPU and memory. Each told by its own message, in the order it came, and held here
// by time.
import AppKit

/// What a thing on the timeline is.
enum TimelineKind { case agent, you, request, warning, fault, crash }

/// A lane of the open timeline, from the top.
enum TimelineLane: Int, CaseIterable {
  case steps, network, logs, cpu, memory

  var name: String { ["Steps", "Network", "Logs", "CPU", "Memory"][rawValue] }
  var isGauge: Bool { self == .cpu || self == .memory }
}

/// One thing that happened: when, how long, in whose words, and whether it failed.
struct TimelineEvent: Equatable {
  let key: String
  let kind: TimelineKind
  /// In ms since 1970, and how long it took.
  var at: Double
  var ms = 0.0
  var title: String
  /// How it ended: a request's status and time, or why a call failed.
  var detail = ""
  var isProblem = false
  /// It has not ended yet.
  var isOpen = false
  /// Where it touched the screen, as fractions of it.
  var touched: NSPoint?
  /// Its number in the capture.
  var request: Int?
  /// Which client's step it is, where it said its name.
  var client: String?

  var end: Double { at + max(ms, 0) }
  var lane: TimelineLane {
    switch kind {
    case .agent, .you: .steps
    case .request: .network
    case .warning, .fault, .crash: .logs
    }
  }
  /// What it is, on one line.
  var says: String { [title, detail].filter { !$0.isEmpty }.joined(separator: " · ") }
  /// The moment its end is seen at: a tap's own screen, before what came of it; a request's as it was answered.
  var moment: Double { kind == .request ? end : at }
}

/// An app's CPU and memory at a moment, each where it was read.
struct TimelineReading {
  let at: Double
  let app: String?
  let cpu, memory: Double?

  func value(_ lane: TimelineLane) -> Double? { lane == .cpu ? cpu : memory }
}

/// Everything told of a device, by time, the oldest gone past what a session of hours may keep.
@MainActor final class TimelineStore {
  static let most = 4000, mostReadings = 3600
  /// What a device kept from before this is no part of what a person looks at now: its log has the crashes of days.
  static let longestMs = 3_600_000.0
  /// How far back of when it was first looked at a log and a list of crash reports still say something of now.
  private static let earlierMs = 300_000.0
  /// How far this Mac's log runs behind the clock a touch is timed by, and then some: 34 ms were measured. It times a
  /// crash the system wrote no report of, which then stood before the touch that made it.
  private static let logBehindMs = 100.0
  /// A pause as long as this ends what a person follows: what is done after it is another thing.
  private static let pauseMs = 60_000.0
  /// A log that says one thing again and again is one mark for as long as it goes on.
  private static let againMs = 1000.0

  private(set) var events: [TimelineEvent] = []
  private(set) var readings: [TimelineReading] = []
  /// What was in front and is no app of a person's, as the home screen.
  private var others: Set<String> = []
  /// A capture of the network runs.
  private(set) var captures = false
  /// When anything was first told of the device.
  private var began: Double?
  private var names: [String: String] = [:]
  private var calls = 0, lines = 0
  /// When the capture began that the requests are of: each numbers its own from the start.
  private var since = 0.0
  /// When each line of the log was last told.
  private var said: [String: Double] = [:]
  private let parser = ISO8601DateFormatter()

  init() { parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds] }

  var problems: Int { events.count(where: \.isProblem) }
  /// Since when what stands here is what a person follows: the first of the steps and requests that go on now, or when
  /// it was first looked at. What came before them, and what a log kept, is there to go back to.
  private(set) var followedSince: Double?

  /// What the parent told; whether anything here changed by it.
  func take(_ name: String, _ message: [AnyHashable: Any], now: Double) -> Bool {
    let told = Told(message)
    oldest = now - Self.longestMs
    began = began ?? now
    defer { follow() }
    switch name {
    case "activity": return put(told.list("calls").map { call(Told($0)) })
    case "timeline":
      return put(told.list("mine").map { mine(Told($0)) } + [crash(told["crash"], of: nil)].compactMap { $0 })
    case "network": return takeNetwork(told)
    case "logs": return put(told.list("lines").compactMap { line(Told($0)) })
    case "crashes": return put(told.list("reports").compactMap { crash(Told($0), of: told.words("app")) })
    case "apps": names = appNames(message)
    case "perf": return read(told["sample"].all, now: now)
    case "results": return told.words("notYours").map { others.insert($0).inserted } ?? false
    default: break
    }
    return false
  }

  // MARK: - Each message in its events

  private func call(_ told: Told) -> TimelineEvent {
    calls += 1
    var call = ActivityCall(told)
    if !names.isEmpty { call.name(names) }
    return TimelineEvent(
      key: "call \(calls)", kind: .agent, at: call.start, ms: call.end - call.start, title: call.title,
      detail: call.why ?? "", isProblem: call.isFailed, touched: point(told["touched"]),
      client: call.client.isEmpty ? nil : call.client)
  }

  private func mine(_ told: Told) -> TimelineEvent {
    let what = told.words("on").map { " “\($0)”" } ?? ""
    return TimelineEvent(
      key: "mine \(told.count("id"))", kind: .you, at: told.number("at") ?? 0, ms: told.number("ms") ?? 0,
      title: MVWord(told.words("said") ?? "") + what, touched: point(told["touched"]))
  }

  private func point(_ told: Told) -> NSPoint? {
    guard let x = told.number("x"), let y = told.number("y") else { return nil }
    return NSPoint(x: x, y: y)
  }

  /// A list of the capture's latest; a file a person opened is no part of what happens here now.
  private func takeNetwork(_ told: Told) -> Bool {
    if told.all["har"] != nil { return false }
    if let runs = told.all["capturing"] { captures = runs is String }
    if let began = told.number("since") { since = began }
    return put(told.list("entries").compactMap { request($0) })
  }

  private func request(_ entry: Any) -> TimelineEvent? {
    guard let entry = entry as? [AnyHashable: Any] else { return nil }
    let told = Told(entry), id = told.count("id")
    guard let when = told.words("at") else { return nil }
    let key = "request \(since) \(id)"
    let isOpen = told.flag("inFlight") == true, ms = told.number("ms") ?? 0, status = told.count("status")
    // the latest are told again at each read, and a date of each took most of it: the one it had is its own still
    let had = place[key].map { events[$0].at }
    guard let at = had ?? parser.date(from: when).map({ $0.timeIntervalSince1970 * 1000 }) else { return nil }
    let isProblem = !isOpen && MVNetworkProblem(entry)
    let path = told.words("url").flatMap { URLComponents(string: $0)?.path } ?? ""
    let ended = status > 0 ? String(status) : isProblem ? MVWord("Failed") : ""
    return TimelineEvent(
      key: key, kind: .request, at: at, ms: isOpen ? 0 : ms,
      title: [told.words("method") ?? "GET", path.isEmpty ? "/" : path].joined(separator: " "),
      detail: [ended, isOpen || ms <= 0 ? "" : timelineTook(ms)].filter { !$0.isEmpty }.joined(separator: " · "),
      isProblem: isProblem, isOpen: isOpen, request: id)
  }

  private func isOfNow(_ at: Double) -> Bool { at >= (began ?? at) - Self.earlierMs }

  /// A warning or an error the app wrote, and none of the system's libraries' in its process, which write them by the
  /// dozen. An error is no problem of itself.
  private func line(_ told: Told) -> TimelineEvent? {
    guard let level = told.words("level"), level == "warn" || level == "error", told.flag("system") != true,
      let at = told.number("at"), isOfNow(at)
    else { return nil }
    let words = told.words("text") ?? ""
    let title = String(words.prefix { !$0.isNewline }.prefix(200))
    // a log read from its start again tells what it told before, and one that repeats itself is one mark
    let was = said[title]
    said[title] = max(at, was ?? at)
    if let was, at < was + Self.againMs { return nil }
    if said.count > Self.most { said = [title: at] }
    lines += 1
    return TimelineEvent(key: "line \(lines)", kind: level == "error" ? .fault : .warning, at: at, title: title)
  }

  private func crash(_ told: Told, of app: String?) -> TimelineEvent? {
    guard let at = told.number("time") ?? told.number("at"), isOfNow(at) else { return nil }
    // told as it happened and again in its app's list: one is known by its time, and keeps the fuller words of the two
    let key = "crash \(at)", why = told.words("reason") ?? ""
    if let had = event(key), had.detail.count >= why.count { return nil }
    let touch = events.last { $0.kind == .you && $0.at > at && $0.at < at + Self.logBehindMs }
    return TimelineEvent(
      key: key, kind: .crash, at: touch.map { $0.at + 1 } ?? at,
      title: (told.words("app") ?? app).map { MVFormat("%@ crashed", [$0]) } ?? MVWord("The app crashed"),
      detail: why, isProblem: true)
  }

  private func read(_ sample: NSDictionary, now: Double) -> Bool {
    guard let sample = sample as? [AnyHashable: Any] else { return false }
    let told = Told(sample), cpu = told.number("cpuPercent"), memory = told.number("memoryMb")
    if cpu == nil, memory == nil { return false }
    readings.append(
      TimelineReading(at: told.number("at") ?? now, app: told.words("app"), cpu: cpu, memory: memory))
    if readings.count > Self.mostReadings { readings.removeFirst(readings.count - Self.mostReadings) }
    return true
  }

  // MARK: - By time

  /// Where each stands by its key, made again as the list moves.
  private var place: [String: Int] = [:]
  private var oldest = 0.0

  /// Each told for the first time where its time is, and one told again in its place.
  private func put(_ told: [TimelineEvent]) -> Bool {
    var hasChanged = false, isNew = false
    for event in told where event.at >= oldest {
      if let at = place[event.key] {
        if events[at] == event { continue }
        events[at] = event
      } else {
        place[event.key] = events.count
        events.append(event)
        isNew = true
      }
      hasChanged = true
    }
    if isNew { settle() }
    return hasChanged
  }

  private func follow() {
    var since: Double?
    for event in events.reversed() where event.lane != .logs {
      if let since, event.end < since - Self.pauseMs { break }
      since = min(since ?? event.at, event.at)
    }
    followedSince = since ?? began
  }

  private func settle() {
    let isSorted = zip(events, events.dropFirst()).allSatisfy { $0.at <= $1.at }
    let over = events.count - Self.most
    if isSorted, over <= 0 { return }
    if !isSorted { events.sort { $0.at < $1.at } }
    if over > 0 { events.removeFirst(over) }
    place = Dictionary(uniqueKeysWithValues: events.enumerated().map { ($1.key, $0) })
  }

  func event(_ key: String?) -> TimelineEvent? { key.flatMap { place[$0] }.map { events[$0] } }

  /// The first of `events` that begins at `at` or after it.
  func index(from at: Double) -> Int {
    var (low, high) = (0, events.count)
    while low < high {
      let middle = (low + high) / 2
      if events[middle].at < at { low = middle + 1 } else { high = middle }
    }
    return low
  }

  /// The event after the one chosen or the moment looked at, or before it; `isProblem`: the next that failed.
  func step(_ steps: Int, from key: String?, at moment: Double, isProblem: Bool) -> TimelineEvent? {
    let here = key.flatMap { place[$0] }
    var at = steps > 0 ? here.map { $0 + 1 } ?? index(from: moment) : (here ?? index(from: moment)) - 1
    while events.indices.contains(at) {
      if !isProblem || events[at].isProblem { return events[at] }
      at += steps > 0 ? 1 : -1
    }
    return nil
  }

  private func isTheirs(_ reading: TimelineReading) -> Bool { reading.app.map { !others.contains($0) } ?? true }

  /// The readings of a stretch, each line of them one app's with no gap in it. The home screen's stand there only where
  /// no app of a person's was read, as its memory is many times an app's.
  func lines(from first: Double, to last: Double) -> [[TimelineReading]] {
    let all = readings.filter { $0.at >= first && $0.at <= last }, theirs = all.filter(isTheirs)
    return (theirs.isEmpty ? all : theirs).reduce(into: []) { lines, reading in
      if let was = lines.last?.last, was.app == reading.app, reading.at - was.at <= 5000 {
        lines[lines.count - 1].append(reading)
      } else {
        lines.append([reading])
      }
    }
  }

  /// The reading that stood at a moment, where one was made close by.
  func reading(at moment: Double) -> TimelineReading? {
    guard let last = readings.last(where: { $0.at <= moment }), moment - last.at < 5000 else { return nil }
    return isTheirs(last) || !readings.contains(where: isTheirs) ? last : nil
  }
}

/// The time of day every event is told by, in ms since 1970.
func timelineNow() -> Double { MVNow().timeIntervalSince1970 * 1000 }

/// How long something took, in the unit a person reads it in.
func timelineTook(_ ms: Double) -> String {
  ms < 1000
    ? MVFormat("%@ ms", [MVCount(UInt(max(ms.rounded(), 0)))]) : MVFormat("%@ s", [MVFigure(ms / 1000, 2)])
}
