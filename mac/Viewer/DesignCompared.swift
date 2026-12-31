// A design comparison as the parent tells it, read once into types of its own: a key that is missing or of another kind
// is as one never told, and takes nothing else with it.
import AppKit

/// What was told under a key, where it is of the kind asked for. The dictionary stays the parser's own: made a Swift
/// one, each of its keys and values was wrapped, for each of hundreds of rows.
struct Told {
  let all: NSDictionary
  init(_ all: Any?) { self.all = all as? NSDictionary ?? [:] }
  subscript(key: String) -> Told { Told(all[key]) }
  /// Asked as the system's own string: a cast of any value to a Swift one took three times as long, and a list of
  /// hundreds reads thousands.
  func words(_ key: String) -> String? {
    let value = all.object(forKey: key) as AnyObject?
    if let words = value as? NSString { return words.length == 0 ? nil : words as String }
    return (value as? NSNumber)?.stringValue
  }
  /// Whether it was told to be so; nil where it was not said.
  func flag(_ key: String) -> Bool? { (all[key] as? NSNumber)?.boolValue }
  /// A number a clock or a gauge can have given: one that is none, or past every size, was not told.
  func number(_ key: String) -> Double? { (all[key] as? NSNumber)?.doubleValue.finite }
  func list(_ key: String) -> NSArray { all[key] as? NSArray ?? [] }
  func count(_ key: String) -> Int { (all[key] as? NSNumber).flatMap { Int(exactly: $0.doubleValue.rounded()) } ?? 0 }
}

extension Double {
  var finite: Double? { isFinite ? self : nil }
}

/// The kinds a comparison finds, in the order the pane lists them. One it has no name for is said to differ.
enum DesignKind: String, CaseIterable {
  case differs, missing, extra

  init(told: String?) { self = told.flatMap(DesignKind.init(rawValue:)) ?? .differs }
  /// Its word, in English, and a symbol of its own: a colour is never all that tells one from another.
  var word: String {
    switch self {
    case .differs: "Differs"
    case .missing: "Missing"
    case .extra: "Extra"
    }
  }
  var symbol: String {
    switch self {
    case .differs: "arrow.left.arrow.right.circle"
    case .missing: "minus.circle"
    case .extra: "plus.circle"
    }
  }
  var tint: NSColor {
    switch self {
    case .differs: MVOrange()
    case .missing: MVRed()
    case .extra: MVQuietColor()
    }
  }
}

/// One difference: what stands apart, how sure that is, where, and the node of the design it is of.
struct DesignDifference {
  let kind: DesignKind
  let label, line, node, link: String?
  /// In the Mac's language: what stands apart, part by part, as compare.ts says each, and how sure it is.
  let says, sure: String
  /// Where it stands on the screen, as the mark takes it: where the screen has it, else where the design does.
  let place: NSDictionary?

  init(_ told: Told) {
    kind = DesignKind(told: told.words("kind"))
    label = told.words("label")
    line = told.words("line")
    node = told["node"].words("id")
    link = told["node"].words("link")
    says = MVFindingWords(told.list("says").compactMap { $0 as? String }.joined(separator: "; "))
    sure = MVWord(["certain": "Certain", "likely": "Likely"][told.words("confidence") ?? ""] ?? "Needs a person")
    place = (told.all["screen"] ?? told.all["design"]) as? NSDictionary
  }

  var title: String { label.map { "“\($0)”" } ?? MVWord(kind.word) }
}

struct DesignCompared {
  /// The parent's own words of it, which the window draws over the device.
  let told: [AnyHashable: Any]
  let device, frame: String
  let rows: [DesignDifference]
  /// What was compared with what, as the head says it.
  let head: String
  /// What was found, over the list, and under it what was not compared: a line to each.
  let found, notes: [String]

  init?(_ any: Any?) {
    guard let all = any as? [AnyHashable: Any] else { return nil }
    let c = Told(all)
    told = all
    device = c.words("device") ?? ""
    frame = c["frame"].words("name") ?? ""
    let rows = c.list("rows").map { DesignDifference(Told($0)) }
    self.rows = rows
    let kinds = DesignKind.allCases.map { kind in rows.count { $0.kind == kind } }
    let counts = ([c.count("matched"), c.count("compared")] + kinds).map { MVCount(UInt(max(0, $0))) }
    head = MVFormat("“%@” on %@", [frame, device])
    var found = [MVFormat("%@ of %@ matched: %@ differ, %@ missing, %@ extra", counts)]
    let below = c.count("below")
    if below > 0 { found.append(MVFormat("%@ below the screen were not looked for", [MVCount(UInt(below))])) }
    if rows.isEmpty { found.append(MVWord("No difference found by this comparison.")) }
    self.found = found
    func each(_ key: String, _ english: String, _ said: (String) -> String) -> [String] {
      c.list(key).map { MVFormat(english, [said("\($0)")]) }
    }
    notes = each("notCompared", "Not compared: %@", MVFindingWords)
      + (c.words("noPicture").map { [MVFormat("No picture of the frame: %@", [MVFindingWords($0)])] } ?? [])
      + each("unread", "Not read of the file: %@", { $0 })
  }

  func difference(at key: String?) -> DesignDifference? {
    guard let at = key.flatMap(Int.init), rows.indices.contains(at) else { return nil }
    return rows[at]
  }
}
