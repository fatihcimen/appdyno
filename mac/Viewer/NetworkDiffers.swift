// What differs between two requests, as a card of the Network window lists it. Where they differ is the parent's to
// find, in the place an agent's `diff=` finds it; here it is put in a person's words: what came, what went and what
// changed, by where it stands, with the headers no two answers share kept apart. And which request one is compared
// with, where a person chose none.
import AppKit

/// What became of a place of the earlier request in the later one.
enum Change {
  case added, removed, changed

  var words: String {
    switch self {
    case .added: MVWord("Added")
    case .removed: MVWord("Removed")
    case .changed: MVWord("Changed")
    }
  }

  @MainActor var hue: NSColor {
    switch self {
    case .added: MVGreen()
    case .removed: MVRed()
    case .changed: MVOrange()
    }
  }
}

/// One place where the two differ, by its name in its group: a side that lacks it has no value.
struct Difference: Equatable {
  var name: String
  var was: String?
  var now: String?
  /// What the two values do not say themselves, in the window's words; and more of it, under the pointer.
  var note: String?
  var help: String?

  var change: Change { was == nil ? .added : now == nil ? .removed : .changed }
}

struct DifferGroup: Equatable {
  var title: String
  var rows: [Difference]
  /// How many more differ here than are listed.
  var more = 0
}

/// How a person reads what differs between two requests, the first of it first: what came back, then what was sent.
struct Compared {
  let earlier, later: [AnyHashable: Any]
  let groups: [DifferGroup]
  /// The headers that differ and say something, by side: read after all the rest.
  let headers: [DifferGroup]
  /// Headers no two answers share, as when each was made: that they differ says nothing.
  let always: [Difference]
  /// What no row says: which body was compared only as far as it was saved.
  let notes: [String]
  /// The two in a line, which each ended how, and by how much the later took longer or less; and as it is spoken.
  let summary, spoken: String
  /// How many differences stand in that line and in no row.
  let summed: Int
  /// Both read alike in all that was saved of them, and more of a body was not.
  let isUnsure: Bool

  var count: Int { (groups + headers).reduce(summed) { $0 + $1.rows.count + $1.more } }

  init(_ told: [AnyHashable: Any]) {
    earlier = told["was"] as? [AnyHashable: Any] ?? [:]
    later = told["now"] as? [AnyHashable: Any] ?? [:]
    let places = Self.list(told["differ"]), sent = Self.list(told["headers"])
    let lone = { (one: [AnyHashable: Any]) in (one["always"] as? NSNumber)?.boolValue == true }
    always = sent.filter(lone).map(Self.place)
    let ends = (Self.end(earlier), Self.end(later))
    let status = Self.of("status", places).map { one in
      // one that never had an answer failed, and lacks no status
      Difference(name: MVWord("Status"), was: one.was ?? ends.0, now: one.now ?? ends.1)
    }
    // why one failed has a row, as the line over them says no more than that it did
    let isSummed = status.allSatisfy { $0.was == ends.0 && $0.now == ends.1 }
    summed = isSummed ? status.count : 0
    let whole = Self.list(told["unlike"]), last = places.last?["in"] as? String
    let more = (told["more"] as? NSNumber)?.intValue ?? 0
    let parts = [
      ("status", "Status"), ("response", "Response Body"), ("request", "Request Body"), ("address", "Address"),
      ("query", "Query")
    ]
    groups = parts.map { part, title in
      let unlike = whole.filter { $0["in"] as? String == part }.map(Self.whole)
      let rows = part == "status" ? (isSummed ? [] : status) : Self.of(part, places) + unlike
      return DifferGroup(title: MVWord(title), rows: rows, more: part == last ? more : 0)
    }.filter { !$0.rows.isEmpty }
    let telling = sent.filter { !lone($0) }
    headers = [("response", "Response Headers"), ("request", "Request Headers")].map { side, title in
      DifferGroup(title: MVWord(title), rows: Self.of(side, telling))
    }.filter { !$0.rows.isEmpty }
    let unsure = (told["unsure"] as? [Any] ?? []).map { "\($0)" }
    let isBodiless = (told["bodiless"] as? NSNumber)?.boolValue == true
    isUnsure = isBodiless || !unsure.isEmpty
    notes = unsure.map { side in
      MVWord(side == "request" ? "Only the saved part of the request body was compared."
        : "Only the saved part of the response body was compared.")
    } + (isBodiless ? [MVWord("The bodies were not compared. This capture does not keep them.")] : [])
    let keys = [earlier, later].map { "#\(Listed(entry: $0 as NSDictionary).key)" }
    let took = Self.took(earlier, later), long = took.map { MVNetworkTook(abs($0)) } ?? ""
    summary = [
      keys.joined(separator: " → "), ends.0 == ends.1 ? ends.0 : "\(ends.0) → \(ends.1)",
      took.map { ($0 < 0 ? "−" : "+") + long }
    ].compactMap { $0 }.joined(separator: " · ")
    let ended = "\(keys[0]), \(ends.0). \(keys[1]), \(ends.1)."
    spoken = [ended, took.map { less in
      MVFormat(less < 0 ? "The later request took %@ less." : "The later request took %@ longer.", [long])
    }].compactMap { $0 }.joined(separator: " ")
  }

  private static func list(_ told: Any?) -> [[AnyHashable: Any]] {
    (told as? [Any] ?? []).compactMap { $0 as? [AnyHashable: Any] }
  }

  private static func of(_ part: String, _ places: [[AnyHashable: Any]]) -> [Difference] {
    places.filter { $0["in"] as? String == part }.map(place)
  }

  private static func place(_ one: [AnyHashable: Any]) -> Difference {
    var row = Difference(
      name: one["at"].map { "\($0)" } ?? MVWord(one["in"] as? String == "address" ? "Address" : "Whole body"),
      was: one["was"].map { "\($0)" }, now: one["now"].map { "\($0)" })
    guard let was = row.was, let now = row.now else { return row }
    if was == now {
      let isHidden = was.contains(jsonHidden)
      row.note = MVWord(isHidden ? "Hidden values differ" : "They differ further on")
      row.help = isHidden ? MVWord("To see both, turn on Show Real Values in More") : nil
    } else if let types = one["types"] as? [String], types.count == 2 {
      row.note = MVFormat("%@, was %@", [typed(now, types[1]), typed(was, types[0])])
    }
    return row
  }

  /// A value with its type, where that is what differs: `number 2`, `text "2"`; true and null say theirs themselves.
  private static func typed(_ value: String, _ type: String) -> String {
    switch type {
    case "string": MVFormat("text %@", [value])
    case "number": MVFormat("number %@", [value])
    default: value
    }
  }

  /// Two bodies compared whole, by how long each is.
  private static func whole(_ one: [AnyHashable: Any]) -> Difference {
    let size = { (side: String) in (one[side] as? NSNumber).map { MVNetworkSize($0.doubleValue) } }
    return Difference(
      name: MVWord("Whole body"), was: size("was"), now: size("now"),
      note: MVWord("Compared whole, as not both are JSON"))
  }

  /// How a request ended, in the list's own words.
  private static func end(_ entry: [AnyHashable: Any]) -> String {
    let row = MVNetworkRow(entry, 0)
    return row.code ?? MVWord(row.bad ? "Failed" : "No answer")
  }

  /// How many milliseconds more the later took: none till both ended, and where it is no more than one.
  private static func took(_ earlier: [AnyHashable: Any], _ later: [AnyHashable: Any]) -> Double? {
    let ended = [earlier, later].allSatisfy { ($0["inFlight"] as? NSNumber)?.boolValue != true }
    guard ended, let was = earlier["ms"] as? NSNumber, let now = later["ms"] as? NSNumber else { return nil }
    let more = now.doubleValue - was.doubleValue
    return abs(more) < 1 ? nil : more
  }
}

/// A request of the list as another may be compared with it.
struct Listed {
  let entry: NSDictionary

  var key: String { (entry["id"] as? NSNumber)?.stringValue ?? entry["id"] as? String ?? "" }
  var endpoint: String? { entry["endpoint"] as? String }
  /// The request it was sent again from, by its key.
  var origin: String? { (entry["again"] as? NSNumber)?.stringValue }
  /// Its number, which the request on a card has as the words of its key.
  private var number: Int { numbered?.intValue ?? 0 }
  var numbered: NSNumber? {
    let own = entry.object(forKey: "id" as NSString)
    if let number = own as? NSNumber { return number }
    guard let words = own as? String, let number = Int(words), String(number) == words else { return nil }
    return NSNumber(value: number)
  }

  /// Whether it is the request of a number, or of a key where either has none: each number of a list of thousands
  /// written out as a key was most of what opening one request took.
  func isOne(_ number: NSNumber?, _ key: String?) -> Bool {
    if let number, let own = entry.object(forKey: "id" as NSString) as? NSNumber { return own.isEqual(to: number) }
    return self.key == key
  }

  private var told: [AnyHashable: Any] { entry as? [AnyHashable: Any] ?? [:] }
  var isProblem: Bool { MVNetworkProblem(told) }
  var worked: Bool { MVNetworkWorked(told) }

  func isOf(_ endpoint: NSString) -> Bool {
    (entry.object(forKey: "endpoint" as NSString) as? NSString)?.isEqual(to: endpoint as String) == true
  }

  private static let reads = [Date.ISO8601FormatStyle(includingFractionalSeconds: true), Date.ISO8601FormatStyle()]

  /// When it was made, where its source says.
  var made: Date? {
    guard let at = entry["at"] as? String else { return nil }
    return Self.reads.lazy.compactMap { try? $0.parse(at) }.first
  }

  /// Made before another: by their times, as a file lists them in any order, else as they were numbered.
  func isBefore(_ other: Listed) -> Bool {
    guard let one = entry["at"] as? String, let two = other.entry["at"] as? String, one != two else {
      return number < other.number
    }
    // both of one form read in their own order, as a capture's all do, with no date made of either
    if one.utf8.count == two.utf8.count, one.hasSuffix("Z"), two.hasSuffix("Z") { return one < two }
    guard let first = made, let second = other.made, first != second else { return number < other.number }
    return first < second
  }
}

/// The requests one can be compared with, the one it is where a person chose none first: the one it was sent again
/// from; of a problem, the last of its endpoint that worked, which says more than another that failed the same way;
/// then the earlier ones there, the latest first.
@_cdecl("MVNetworkEarlier")
func networkEarlier(_ entry: NSDictionary, _ entries: NSArray) -> NSArray {
  let shown = Listed(entry: entry), number = shown.numbered, key = shown.key
  let from = entry["again"] as? NSNumber, endpoint = shown.endpoint as NSString?
  var origin: Listed?, others: [Listed] = []
  for case let one as NSDictionary in entries {
    let other = Listed(entry: one)
    if other.isOne(number, key) { continue }
    if let from, other.isOne(from, from.stringValue) {
      origin = other
    } else if let endpoint, other.isOf(endpoint), other.isBefore(shown) {
      others.append(other)
    }
  }
  // a capture lists them as they were made, which one look at each tells: a file's may stand in any order
  let areInOrder = zip(others, others.dropFirst()).allSatisfy { $0.isBefore($1) }
  var sorted = areInOrder ? others.reversed() : others.sorted { $1.isBefore($0) }
  if shown.isProblem, let good = sorted.firstIndex(where: \.worked) { sorted.insert(sorted.remove(at: good), at: 0) }
  return ([origin].compactMap { $0 } + sorted).map(\.entry) as NSArray
}

/// The one a problem's rule may answer like, by its key: the last request of its endpoint that worked before it, but
/// for the one it was sent again from. None for a request that is no problem.
@_cdecl("MVNetworkWorkedLike")
func networkWorkedLike(_ entry: NSDictionary, _ entries: NSArray) -> NSString? {
  let shown = Listed(entry: entry)
  if !shown.isProblem { return nil }
  let others = networkEarlier(entry, entries).lazy.compactMap { ($0 as? NSDictionary).map(Listed.init) }
  return others.first { $0.worked && $0.key != shown.origin && $0.isBefore(shown) }.map { $0.key as NSString }
}

/// The request made first at each endpoint of a list, by its key: any other there has an earlier one to be compared
/// with, which a row asks as it is made.
@_cdecl("MVNetworkFirsts")
func networkFirsts(_ entries: NSArray) -> NSDictionary {
  var firsts: [String: Listed] = [:]
  for case let one as NSDictionary in entries {
    let listed = Listed(entry: one)
    guard let endpoint = listed.endpoint else { continue }
    if let first = firsts[endpoint], first.isBefore(listed) { continue }
    firsts[endpoint] = listed
  }
  return firsts.mapValues(\.key) as NSDictionary
}
