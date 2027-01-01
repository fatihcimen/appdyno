// What the Activity pane lists, made of what the parent tells: each call in a person's words, made once, and the run of
// calls it stands in.
import AppKit

private let clock: DateFormatter = {
  let clock = DateFormatter()
  clock.locale = .autoupdatingCurrent
  clock.dateStyle = .none
  clock.timeStyle = .medium
  return clock
}()

/// A time of day as this Mac sets one out, to the second.
func clockWords(_ ms: Double) -> String { clock.string(from: Date(timeIntervalSince1970: ms / 1000)) }

@_cdecl("MVClockOf") func clockOf(_ ms: Double) -> NSString { clockWords(ms) as NSString }

/// How long a call took, in the unit a person reads it in.
private func took(_ ms: Double) -> String {
  if ms < 1000 { return MVFormat("%@ ms", [MVCount(UInt(max(ms.rounded(), 0)))]) }
  return ms < 60000
    ? MVFormat("%@ s", [MVFigure(ms / 1000, 1)]) : MVFormat("%@ min", [MVFigure(ms / 60000, 1)])
}

/// The device's apps by their ids, as the parent tells them: a call names an app by its name.
func appNames(_ message: [AnyHashable: Any]) -> [String: String] {
  let apps = Told(message).list("apps").map(Told.init).compactMap { app in
    app.words("id").flatMap { id in app.words("name").map { (id, $0) } }
  }
  return Dictionary(apps) { $1 }
}

/// One call, its words made once: a list of thousands draws them, and a search reads them, without saying them again.
struct ActivityCall {
  /// What the list knows it by from one telling to the next: its number among the calls the pane took.
  var key = ""
  let start, end: Double
  let isFailed: Bool
  let client: String
  private(set) var title: String
  /// Why it failed, where the parent says.
  let why: String?
  /// Its row's second line, and all of it as a screen reader reads it.
  let line: String
  private(set) var says: String

  /// What it did, in its words or the tool's, or could not do, at what, and why it failed.
  init(_ told: Told) {
    let long = told.number("ms") ?? 0
    start = told.number("at") ?? 0
    end = start + long
    isFailed = told.flag("ok") != true
    client = told.words("client") ?? ""
    let said = told.words("said") ?? "", what = told.words("on")
    if isFailed {
      // a sentence with a place for what it was aimed at, whose words stay theirs; or what it did as its app closed
      title = what.map { MVFormat(said, [$0]) } ?? MVSentence(said)
    } else {
      // what it did names what it touched as the app does: `Tapped Settings` keeps its Settings
      title = MVSentence(said) + (what.map { " “\($0)”" } ?? "")
    }
    let when = clockWords(start), took = took(long)
    why = told.words("failure").map(MVWord)
    line = why.map { "\($0) · \(when)" } ?? "\(when) · \(took)"
    says = [title, why, when, MVFormat("Took %@", [took])].compactMap { $0 }.joined(separator: ", ")
  }

  /// Its words with each app the device lists by its name: `Launched dev.appdyno.fixture` reads Launched appdyno
  /// fixture. Words of no dot are an element's, and stay.
  mutating func name(_ names: [String: String]) {
    let around = CharacterSet(charactersIn: "“”\",;:")
    let words = title.components(separatedBy: " ").map { word in
      let bare = word.trimmingCharacters(in: around)
      guard bare.contains("."), let name = names[bare] else { return word }
      return word.replacingOccurrences(of: bare, with: name)
    }
    let named = words.joined(separator: " ")
    if named == title { return }
    says = says.replacingOccurrences(of: title, with: named)
    title = named
  }

  /// On one line, from all of it to the least that is said where there is no room: when goes first, then why, then the
  /// end of what it was aimed at, so that what became of it stands whole.
  var oneLine: [String] {
    let whole = why.map { "\(title): \(MVWithin($0))" } ?? title
    return ["\(whole) · \(clockWords(start))", whole, title] + [24, 16, 8].compactMap(aimed(within:))
  }

  /// Its words with no more than `most` characters of what stands in quotes; none where that is no longer.
  private func aimed(within most: Int) -> String? {
    guard let from = title.firstIndex(of: "“"), let to = title.lastIndex(of: "”"), from < to else { return nil }
    let what = title[title.index(after: from)..<to]
    if what.count <= most { return nil }
    let cut = what.prefix(most).trimmingCharacters(in: .whitespaces)
    return "\(title[...from])\(cut)…\(title[to...])"
  }

  /// As Copy puts it on the pasteboard: its row's two lines on one.
  var text: String { "\(title) · \(line)" }
}

/// Calls close together by one client, under a heading.
@MainActor final class ActivityRun {
  /// What the list knows it by: its first call's, as it began, kept as the oldest calls go.
  let key: String
  private let client: String
  private(set) var calls: [ActivityCall]
  private var failed: Int
  /// When its latest call ended: a call that comes more than a pause after it begins a run of its own.
  private var end: Double
  /// Its heading on the list, once listed.
  var row: MVOutlineRow?

  init(_ call: ActivityCall) {
    key = "run \(call.key)"
    client = call.client
    calls = [call]
    failed = call.isFailed ? 1 : 0
    end = max(call.end, 0)
  }

  /// Whether a call belongs to it: one of its client's, no more than `pause` after it ended.
  func takes(_ call: ActivityCall, within pause: Double) -> Bool { call.start - end <= pause && call.client == client }

  func add(_ call: ActivityCall) {
    calls.append(call)
    failed += call.isFailed ? 1 : 0
    end = max(end, call.end)
  }

  /// Its oldest calls go, as many as `count`: their keys.
  func dropOldest(_ count: Int) -> [String] {
    let old = calls.prefix(count)
    failed -= old.count(where: \.isFailed)
    calls.removeFirst(old.count)
    return old.map(\.key)
  }

  func name(_ names: [String: String]) { for at in calls.indices { calls[at].name(names) } }

  /// Who it is of, as its heading names it: the client, or an AI client where none said its name.
  var title: String { client.isEmpty ? MVWord("An AI client") : client }
  var count: String {
    calls.count == 1 ? MVWord("1 call") : MVFormat("%@ calls", [MVCount(UInt(calls.count))])
  }
  /// What its heading says under that: from when to when, and how many failed.
  var line: String {
    let from = clockWords(calls.first?.start ?? 0), to = clockWords(calls.last?.end ?? 0)
    let when = from == to ? from : "\(from) – \(to)"
    return failed == 0 ? when : "\(when) · \(MVFormat("%@ failed", [MVCount(UInt(failed))]))"
  }

  /// Its heading's words, then each call, oldest first.
  var text: String { (["\(title) · \(count) · \(line)"] + calls.map(\.text)).joined(separator: "\n") }
}
