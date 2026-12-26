// A JSON body read into its values, for the card of the Network window to show: every key in the order it came and
// every value as it was written, so that what a person reads is what was sent. Each value knows the path an agent
// takes to it. What is not one JSON object or list whole, as a body cut at what was kept, is no such body.
import Foundation

/// Deeper than this, a body is read as its text: a tree a person opens level by level ends well before.
private let deepest = 64

/// One value of a body, by where it stands there. What it holds comes right after it, up to `after`.
struct JsonValue {
  enum Kind { case object, list, text, number, word, hidden }
  let kind: Kind
  /// Where its key is written, in its quotes: none in a list, nor for the body itself.
  let key: NSRange?
  /// The value it is in, by its place among all of them, and its own place there; the body itself is in none.
  let parent: Int?
  let place: Int
  var written: NSRange
  var count = 0
  var after: Int
  var isEmpty: Bool { count < 1 }
}

/// A JSON object or list whole: its values in the order they came, the body itself the first.
struct JsonBody {
  let source: NSString
  let units: [unichar]
  let values: [JsonValue]

  init?(_ text: NSString) {
    var reader = JsonReader(text)
    guard let values = reader.whole() else { return nil }
    source = text
    units = reader.units
    self.values = values
  }

  func written(_ at: Int) -> String { source.substring(with: values[at].written) }

  /// The key a value goes by in its object, its escapes read, or its place in its list.
  func key(_ at: Int) -> String {
    guard let range = values[at].key else { return values[at].parent == nil ? "" : "\(values[at].place)" }
    return jsonUnquoted(source.substring(with: range)) ?? ""
  }

  /// The values one holds, in their order.
  func held(by at: Int) -> [Int] {
    var held: [Int] = [], next = at + 1
    while next < values[at].after {
      held.append(next)
      next = values[next].after
    }
    return held
  }

  /// The path an agent's `read` `path`, `has=` and `set=` take to a value, as `data.items[0].price`; nil where a key on
  /// the way has a character such a path cannot hold.
  func path(_ at: Int) -> String? {
    var steps: [String] = [], one = at
    while let parent = values[one].parent {
      let key = key(one), listed = values[one].key == nil
      if !listed, !isPathKey(key) { return nil }
      steps.append(listed ? "[\(key)]" : values[parent].parent == nil ? key : ".\(key)")
      one = parent
    }
    return steps.reversed().joined()
  }

  /// The same as a person reads it, from the whole body, `$`, on: a key such a path cannot hold stands in its quotes.
  func shownPath(_ at: Int) -> String {
    var steps: [String] = [], one = at
    while let parent = values[one].parent {
      let key = key(one)
      if let written = values[one].key {
        steps.append(isPathKey(key) ? ".\(key)" : "[\(source.substring(with: written))]")
      } else { steps.append("[\(key)]") }
      one = parent
    }
    return "$" + steps.reversed().joined()
  }

  /// What a person copies of a value: a string's own characters, else the value as it was sent.
  func copied(_ at: Int) -> String {
    let written = written(at)
    return values[at].kind == .text ? jsonUnquoted(written) ?? written : written
  }

  /// What a search finds a value by: a body is looked in as it was sent, a string's escapes as they stand there. An
  /// empty one, and one that reads as a request's number, as #12, keep their quotes.
  func sought(_ at: Int) -> String {
    let written = written(at)
    if values[at].kind != .text { return written }
    let own = String(written.dropFirst().dropLast())
    return own.isEmpty || own.range(of: "^#[0-9]+$", options: .regularExpression) != nil ? written : own
  }
}

/// What stands in the place of a value that was hidden, in quotes where it was a string.
let jsonHidden = "•••"

/// A string's own characters, its escapes read as JSON reads them: nil where they are not JSON's.
func jsonUnquoted(_ written: String) -> String? {
  if !written.contains("\\") { return String(written.dropFirst().dropLast()) }
  return try? JSONSerialization.jsonObject(with: Data(written.utf8), options: .fragmentsAllowed) as? String
}

/// A key a path holds as it is: letters and digits of ASCII, `_`, `$` and `-`.
private func isPathKey(_ key: String) -> Bool {
  !key.isEmpty && key.utf8.allSatisfy { c in
    switch c {
    case UInt8(ascii: "a")...UInt8(ascii: "z"), UInt8(ascii: "A")...UInt8(ascii: "Z"),
      UInt8(ascii: "0")...UInt8(ascii: "9"), UInt8(ascii: "_"), UInt8(ascii: "$"), UInt8(ascii: "-"):
      true
    default: false
    }
  }
}

/// JSON's own marks, as the units of a string.
enum JsonMark {
  static let quote = unichar(UInt8(ascii: "\"")), escape = unichar(UInt8(ascii: "\\"))
  static let comma = unichar(UInt8(ascii: ",")), colon = unichar(UInt8(ascii: ":"))
  static let open = unichar(UInt8(ascii: "{")), close = unichar(UInt8(ascii: "}"))
  static let opens = unichar(UInt8(ascii: "[")), closes = unichar(UInt8(ascii: "]"))
  static func isSpace(_ c: unichar) -> Bool { c == 0x20 || c == 0x0A || c == 0x0D || c == 0x09 }
  static func isDigit(_ c: unichar) -> Bool { c >= 0x30 && c <= 0x39 }
  /// What a number, `true`, `false` or `null` ends at.
  static func ends(_ c: unichar) -> Bool { isSpace(c) || c == comma || c == close || c == closes }
  /// A digit, or one of `+-.eE`.
  static func isNumbers(_ c: unichar) -> Bool {
    isDigit(c) || c == 0x2B || c == 0x2D || c == 0x2E || c == 0x65 || c == 0x45
  }
}

/// One JSON text, read a unit at a time.
private struct JsonReader {
  private let source: NSString
  let units: [unichar]
  private var place = 0
  private var values: [JsonValue] = []

  init(_ text: NSString) {
    source = text
    var all = [unichar](repeating: 0, count: text.length)
    text.getCharacters(&all, range: NSRange(location: 0, length: text.length))
    units = all
  }

  mutating func whole() -> [JsonValue]? {
    skip()
    guard next == JsonMark.open || next == JsonMark.opens, value(key: nil, parent: nil, index: 0, depth: 0) else {
      return nil
    }
    skip()
    return place == units.count ? values : nil
  }

  private var next: unichar? { place < units.count ? units[place] : nil }

  private mutating func skip() { while let c = next, JsonMark.isSpace(c) { place += 1 } }

  /// The string that opens here, in its quotes; nil where it does not end, or holds what JSON may not.
  private mutating func string() -> NSRange? {
    let from = place
    guard next == JsonMark.quote else { return nil }
    place += 1
    while let c = next, c >= 0x20 {
      place += c == JsonMark.escape ? 2 : 1
      if c == JsonMark.quote { return NSRange(location: from, length: place - from) }
    }
    return nil
  }

  /// Whether a string's escapes are JSON's.
  private func reads(_ string: NSRange) -> Bool {
    !units[string.location..<NSMaxRange(string)].contains(JsonMark.escape)
      || jsonUnquoted(source.substring(with: string)) != nil
  }

  /// A number, `true`, `false` or `null`, as JSON writes one; or what stands for one that was hidden.
  private mutating func plain() -> JsonValue.Kind? {
    let from = place
    while let c = next, !JsonMark.ends(c) { place += 1 }
    if place == from { return nil }
    let written = units[from..<place]
    if let first = written.first, first == unichar(UInt8(ascii: "-")) || JsonMark.isDigit(first) {
      return written.allSatisfy(JsonMark.isNumbers) ? .number : nil
    }
    let word = source.substring(with: NSRange(location: from, length: place - from))
    return word == jsonHidden ? .hidden : ["true", "false", "null"].contains(word) ? .word : nil
  }

  private mutating func value(key: NSRange?, parent: Int?, index: Int, depth: Int) -> Bool {
    skip()
    guard let first = next, depth <= deepest else { return false }
    let at = values.count, from = place
    let kind: JsonValue.Kind
    switch first {
    case JsonMark.open: kind = .object
    case JsonMark.opens: kind = .list
    case JsonMark.quote:
      guard let string = string() else { return false }
      kind = string.length == 5 && source.substring(with: string) == "\"\(jsonHidden)\"" ? .hidden : .text
    default:
      guard let plain = plain() else { return false }
      kind = plain
    }
    let written = NSRange(location: from, length: place - from)
    values.append(JsonValue(kind: kind, key: key, parent: parent, place: index, written: written, after: at + 1))
    if kind == .object || kind == .list {
      guard let count = held(by: at, object: kind == .object, depth: depth) else { return false }
      values[at].count = count
    }
    values[at].written.length = place - from
    values[at].after = values.count
    return true
  }

  /// What an object or a list holds, the reader at its opening mark, and how many: each value by its key or its place.
  private mutating func held(by parent: Int, object: Bool, depth: Int) -> Int? {
    let close = object ? JsonMark.close : JsonMark.closes
    var count = 0
    place += 1
    skip()
    if next == close {
      place += 1
      return count
    }
    while true {
      var key: NSRange?
      if object {
        skip()
        guard let string = string(), reads(string) else { return nil }
        key = string
        skip()
        guard next == JsonMark.colon else { return nil }
        place += 1
      }
      guard value(key: key, parent: parent, index: count, depth: depth + 1) else { return nil }
      count += 1
      skip()
      guard let mark = next else { return nil }
      place += 1
      if mark == close { return count }
      if mark != JsonMark.comma { return nil }
    }
  }
}

@_cdecl("MVJsonParse") func jsonParse(_ text: NSString) -> (any MVJsonNode)? {
  JsonBody(text).map { JsonNode($0, at: 0) }
}

/// A value of a body as an outline takes it: one object to a value, as long as the body stands, made as it is shown.
final class JsonNode: NSObject, MVJsonNode {
  let body: JsonBody
  let at: Int
  private(set) lazy var nodes: [JsonNode] = body.held(by: at).map { JsonNode(body, at: $0) }

  init(_ body: JsonBody, at: Int) {
    self.body = body
    self.at = at
  }

  var own: JsonValue { body.values[at] }
  var holds: Bool { own.kind == .object || own.kind == .list }
  var key: String { body.key(at) }
  var path: String? { body.path(at) }
  var value: String { body.copied(at) }
  var children: [any MVJsonNode]? { holds ? nodes : nil }

  /// What a value says: as it was written, or how much an object or a list holds.
  var text: String {
    let count = MVCount(UInt(own.count)), one = own.count == 1
    switch own.kind {
    case .object: return own.isEmpty ? "{}" : "{ " + MVFormat(one ? "%@ key" : "%@ keys", [count]) + " }"
    case .list: return own.isEmpty ? "[]" : "[ " + MVFormat(one ? "%@ item" : "%@ items", [count]) + " ]"
    default: return body.written(at)
    }
  }
}
