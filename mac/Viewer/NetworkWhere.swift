// One condition of the Network window's list, as a person reads it and as the parent takes it: a field of a request,
// how it compares and with what; and the conditions kept on this Mac under a name.
import AppKit

/// How a field's value compares: the word the parent takes it by, the one its form offers, and the sentence of it.
struct Comparison {
  let name: String
  let words: String
  let says: String
  var takesValue: Bool { name != "there" && name != "gone" }

  static let all = [
    Comparison(name: "is", words: "is", says: "%@ is %@"),
    Comparison(name: "not", words: "is not", says: "%@ is not %@"),
    Comparison(name: "has", words: "contains", says: "%@ contains “%@”"),
    Comparison(name: "lacks", words: "does not contain", says: "%@ does not contain “%@”"),
    Comparison(name: "starts", words: "starts with", says: "%@ starts with “%@”"),
    Comparison(name: "ends", words: "ends with", says: "%@ ends with “%@”"),
    Comparison(name: "over", words: "is over", says: "%@ is over %@"),
    Comparison(name: "under", words: "is under", says: "%@ is under %@"),
    Comparison(name: "there", words: "is there", says: "%@ is there"),
    Comparison(name: "gone", words: "is not there", says: "%@ is not there")
  ]
  static func named(_ names: String) -> [Comparison] {
    names.split(separator: " ").compactMap { name in all.first { $0.name == name } }
  }
}

/// A field of a request a condition may be of: its comparisons, the likeliest first, and what its value looks like.
struct AskedField {
  let name: String
  let words: String
  let comparisons: [Comparison]
  var looks = "Value"
  /// What one of many it is, a header's name or a path, is written in a field of its own, which says so.
  var named: (words: String, looks: String)?

  private static let texts = "has lacks is not starts ends", figures = "over under is not"
  static let all = [
    AskedField(name: "url", words: "Address", comparisons: Comparison.named(texts), looks: "/v1/orders"),
    AskedField(
      name: "host", words: "Host", comparisons: Comparison.named("is not has lacks starts ends"),
      looks: "api.example.com"),
    AskedField(name: "path", words: "Path", comparisons: Comparison.named(texts), looks: "/v1/orders"),
    AskedField(name: "method", words: "Method", comparisons: Comparison.named("is not"), looks: "GET"),
    AskedField(name: "status", words: "Status", comparisons: Comparison.named("is not over under"), looks: "404, 5xx"),
    AskedField(name: "type", words: "Type", comparisons: Comparison.named("is not has lacks"), looks: "json"),
    AskedField(name: "ms", words: "Duration", comparisons: Comparison.named(figures), looks: "500 ms, 2 s"),
    AskedField(name: "bytes", words: "Size", comparisons: Comparison.named(figures), looks: "20 KB, 1.5 MB"),
    AskedField(
      name: "header", words: "Header", comparisons: Comparison.named("is not has lacks starts ends there gone"),
      named: ("Header name", "Content-Type")),
    AskedField(name: "sent", words: "Request Body", comparisons: Comparison.named("has lacks")),
    AskedField(name: "got", words: "Response Body", comparisons: Comparison.named("has lacks")),
    AskedField(
      name: "json", words: "JSON Value",
      comparisons: Comparison.named("is not has lacks starts ends over under there gone"),
      named: ("Path", "$.error.code"))
  ]
  static func of(_ name: String) -> AskedField { all.first { $0.name == name } ?? all[0] }
}

/// A path's steps as the parent reads them: keys, places, and `[*]` for each of a list's.
private let pathRead = "^\\$?([.]?(\\[[0-9]+\\]|\\['[^']*'\\]|\\[\"[^\"]*\"\\]|\\[[*]\\]|[A-Za-z0-9_$-]+)|[.][*])*$"
private let figureRead = [
  "ms": "^[0-9][0-9.,]* *(ms|s|sn|min|dk)?$", "bytes": "^[0-9][0-9.,]* *([kmg]?b)?$", "status": "^[0-9]([0-9][0-9]|xx)$"
]

func pathReads(_ path: String) -> Bool { reads(path, pathRead) }

func reads(_ text: String, _ rule: String) -> Bool {
  text.range(of: rule, options: [.regularExpression, .caseInsensitive]) != nil
}

struct Condition: Equatable {
  var field = "url"
  var name = ""
  var how = "has"
  var value = ""

  init(of field: AskedField) { (self.field, how) = (field.name, field.comparisons[0].name) }

  init(_ wire: [String: String]) {
    (field, name) = (wire["field"] ?? "url", wire["name"] ?? "")
    (how, value) = (wire["is"] ?? "has", wire["value"] ?? "")
  }

  var asked: AskedField { .of(field) }
  var comparison: Comparison { Comparison.all.first { $0.name == how } ?? Comparison.all[0] }

  /// As the parent takes it.
  var wire: [String: String] {
    var wire = ["field": field, "is": how]
    if asked.named != nil { wire["name"] = name }
    if comparison.takesValue { wire["value"] = value }
    return wire
  }

  /// What is missing of it, in English: nil where it can be asked. Nothing written yet is no mistake to point at.
  var wrong: String? {
    if asked.named != nil, name.isEmpty { return "" }
    if field == "json", !pathReads(name) { return "Write a path, such as $.items[0].id" }
    if !comparison.takesValue { return nil }
    if value.isEmpty { return "" }
    let compares = how == "over" || how == "under"
    if field == "status", compares { return reads(value, "^[0-9]{3}$") ? nil : "Write a status, such as 404" }
    if let rule = figureRead[field], !reads(value, rule) {
      return [
        "ms": "Write a time, such as 500 ms or 2 s", "bytes": "Write a size, such as 20 KB",
        "status": "Write a status, such as 404 or 5xx"
      ][field]
    }
    return field == "json" && compares && !reads(value, "^-?[0-9][0-9.,]*$") ? "Write a number" : nil
  }

  /// The sentence of it: the field by its words, or by its own name where it is one of many; `most` letters of a value.
  func says(most: Int = .max) -> String {
    let what = asked.named == nil ? MVWord(asked.words) : Self.cut(name, most)
    return MVFormat(comparison.says, comparison.takesValue ? [what, Self.cut(value, most)] : [what])
  }

  /// What tells a long value from another stands at its two ends.
  private static func cut(_ text: String, _ most: Int) -> String {
    text.count <= most ? text : text.prefix(most / 2) + "…" + text.suffix(most / 2)
  }
}

/// The conditions kept on this Mac under a name, in the order they were kept.
@MainActor enum KeptConditions {
  typealias Kept = [String: Any]
  private static let place = "networkConditions"
  /// A window kept behind for a test keeps nothing of a person's, and has those of its own while it stands.
  private static var apart: [Kept] = []
  private static var isApart: Bool { MVPlaceIsBehind() && !MVDefaultsAreATest() }

  private(set) static var all: [Kept] {
    get { isApart ? apart : (MVDefaults().array(forKey: place) as? [Kept] ?? []).filter { $0["name"] is String } }
    set { if isApart { apart = newValue } else { MVDefaults().set(newValue, forKey: place) } }
  }

  static var names: [String] { all.compactMap { $0["name"] as? String } }

  private static func conditions(_ kept: Kept) -> [[String: String]] { kept["of"] as? [[String: String]] ?? [] }

  /// The one that stands in a list: its conditions, and how they go together.
  static func standing(in narrow: MVNetworkNarrow) -> String? {
    if narrow.conditions.isEmpty { return nil }
    let safe = narrow.safe ?? narrow.conditions
    let any = narrow.anyOf && safe.count > 1
    return all.first { conditions($0) == safe && ($0["any"] as? Bool ?? false) == any }?["name"] as? String
  }

  /// Under a name that one has, it stands in its place.
  static func keep(_ narrow: MVNetworkNarrow, as name: String) {
    guard let safe = narrow.safe else { return }
    let one: Kept = ["name": name, "of": safe, "any": narrow.anyOf && safe.count > 1]
    var now = all
    if let at = names.firstIndex(of: name) { now[at] = one } else { now.append(one) }
    all = now
  }

  static func take(_ name: String, to narrow: MVNetworkNarrow) {
    guard let kept = all.first(where: { $0["name"] as? String == name }) else { return }
    narrow.conditions = conditions(kept)
    narrow.anyOf = kept["any"] as? Bool ?? false
  }

  static func rename(_ name: String, to new: String) {
    all = all.filter { name == new || $0["name"] as? String != new }
      .map { $0["name"] as? String == name ? $0.merging(["name": new]) { $1 } : $0 }
  }

  /// Gone, and what puts it back where it stood.
  static func drop(_ name: String) -> () -> Void {
    let was = all
    all = was.filter { $0["name"] as? String != name }
    return { all = was }
  }
}
