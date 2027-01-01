// A body as lines of code: a JSON one set out a value to a line, two spaces in for each level, and any other as it
// came. Nothing is parsed into objects and written again, so a body keeps the order of its keys and every character it
// came with. Where each line begins is kept, and the value it is of, which is how a place in the text and a row of the
// tree are found by one another.
import AppKit

struct CodeLines {
  let text: NSString
  let units: [unichar]
  /// Where each line begins; and, of a JSON body, the value each is of, and the first line of each value.
  let starts: [Int]
  let values: [Int]
  let firsts: [Int]
  /// How many bytes each line is of, where a line is numbered by the first of them; 0 where the lines are counted.
  var across = 0
  /// An element of XML or HTML to a line.
  var isMarkup = false

  /// A text as it came.
  init(_ text: NSString) {
    var all = [unichar](repeating: 0, count: text.length), starts = [0]
    text.getCharacters(&all, range: NSRange(location: 0, length: text.length))
    for (at, unit) in all.enumerated() where unit == 0x0A { starts.append(at + 1) }
    self.text = text
    self.starts = starts
    units = all
    values = []
    firsts = []
  }

  /// The lines of another as far as `end`, which is on its line `last`.
  private init(_ whole: CodeLines, to end: Int, on last: Int) {
    text = whole.text.substring(to: end) as NSString
    units = Array(whole.units[..<end])
    starts = Array(whole.starts[...last])
    values = whole.isJson ? Array(whole.values[...last]) : []
    firsts = whole.firsts
    across = whole.across
    isMarkup = whole.isMarkup
  }

  /// A line is laid out whole or not at all, which of too long a one a person waits for: it ends here, and what comes
  /// after is left out. One with letters the font has none of, each looked for in another, takes many times as long.
  static let longest = 512 * 1024, longestMixed = 64 * 1024

  /// These as far as a line too long to be laid out in time goes; all of them where there is none.
  var laid: CodeLines {
    for line in starts.indices where end(of: line) - starts[line] > Self.longestMixed {
      let from = starts[line], length = end(of: line) - from
      let mixed = units[from..<from + min(length, Self.longest)].contains { $0 >= 0x250 }
      let most = mixed ? Self.longestMixed : Self.longest
      if length <= most { continue }
      let to = from + most
      return CodeLines(self, to: UTF16.isTrailSurrogate(units[to]) ? to - 1 : to, on: line)
    }
    return self
  }

  init(_ body: JsonBody) {
    var out = CodeWriter(body)
    out.write()
    text = NSString(characters: out.units, length: out.units.count)
    units = out.units
    starts = out.starts
    values = out.values
    firsts = out.firsts
  }

  var isJson: Bool { !values.isEmpty }

  /// The line a place in the text is on.
  func line(at place: Int) -> Int {
    var low = 0, high = starts.count
    while low + 1 < high {
      let middle = (low + high) / 2
      if starts[middle] <= place { low = middle } else { high = middle }
    }
    return low
  }

  /// Where a line's words end, its own end not among them.
  func end(of line: Int) -> Int { line + 1 < starts.count ? starts[line + 1] - 1 : units.count }

  /// Where a value is written: an object or a list by its key, or by the mark it opens with.
  func place(of value: Int, in body: JsonBody) -> NSRange {
    let line = firsts[value], own = body.values[value], holds = own.kind == .object || own.kind == .list
    var from = starts[line]
    while from < units.count, units[from] == 0x20 { from += 1 }
    guard let key = own.key else { return NSRange(location: from, length: holds ? 1 : own.written.length) }
    if holds { return NSRange(location: from, length: key.length) }
    return NSRange(location: from + key.length + 2, length: own.written.length)
  }

  /// The value a place in the text is on: a closing mark is of the object or the list it closes.
  func value(at place: Int) -> Int? { isJson ? values[line(at: place)] : nil }
}

/// A body's values written a line each.
private struct CodeWriter {
  private let body: JsonBody
  private(set) var units: [unichar] = []
  private(set) var starts = [0]
  private(set) var values = [0]
  private(set) var firsts: [Int] = []

  init(_ body: JsonBody) {
    self.body = body
    units.reserveCapacity(body.units.count * 2)
    firsts.reserveCapacity(body.values.count)
  }

  mutating func write() {
    var open: [Int] = []
    for (at, value) in body.values.enumerated() {
      close(&open, before: at)
      if value.parent != nil {
        if value.place > 0 { units.append(JsonMark.comma) }
        begin(of: at, level: open.count)
      }
      firsts.append(starts.count - 1)
      if let key = value.key {
        copy(key)
        units += [JsonMark.colon, 0x20]
      }
      switch value.kind {
      case .object, .list:
        units.append(value.kind == .object ? JsonMark.open : JsonMark.opens)
        if !value.isEmpty { open.append(at) } else { units.append(closing(value)) }
      default: copy(value.written)
      }
    }
    close(&open, before: body.values.count)
  }

  /// The marks that close what ends before a value.
  private mutating func close(_ open: inout [Int], before at: Int) {
    while let last = open.last, body.values[last].after <= at {
      open.removeLast()
      begin(of: last, level: open.count)
      units.append(closing(body.values[last]))
    }
  }

  private func closing(_ value: JsonValue) -> unichar { value.kind == .object ? JsonMark.close : JsonMark.closes }

  private mutating func begin(of value: Int, level: Int) {
    units.append(0x0A)
    starts.append(units.count)
    values.append(value)
    units.append(contentsOf: repeatElement(0x20, count: 2 * level))
  }

  private mutating func copy(_ range: NSRange) {
    units.append(contentsOf: body.units[range.location..<NSMaxRange(range)])
  }
}

/// A part of a line in an ink of its own, or that a person looks for.
struct CodePart {
  let range: NSRange
  let ink: NSColor
}

/// The ink of a value: a string, a number, and true, false and null each have one, and one that was hidden is quiet.
/// Red is left to what failed.
func jsonInk(_ kind: JsonValue.Kind) -> NSColor {
  switch kind {
  case .text: MVInkColor()
  case .number: MVAgent()
  case .word: MVOrange()
  case .object, .list, .hidden: MVQuietColor()
  }
}

/// A tag's name, an attribute's, and a comment.
private let markupMarks = try? NSRegularExpression(
  pattern: "(</?[\\w:.-]+|/?>)|([\\w:.-]+)(?==[\"'])|(<!--.*?(?:-->|$))")

extension CodeLines {
  /// The number a line goes by: its own, or the place of its first byte.
  func number(of line: Int) -> String {
    across > 0 ? String(format: "%04x", line * across) : "\(line + 1)"
  }

  /// The inks of a line of XML or HTML: a tag's name and its end blue, an attribute's name as a number's is, a comment
  /// quiet.
  func markupInks(of line: Int) -> [CodePart] {
    let range = NSRange(location: starts[line], length: min(end(of: line) - starts[line], 4096))
    let found = markupMarks?.matches(in: text as String, range: range) ?? []
    return found.flatMap { one in
      zip([MVAccent(), MVAgent(), MVQuietColor()], 1...3).compactMap { ink, at in
        one.range(at: at).location == NSNotFound ? nil : CodePart(range: one.range(at: at), ink: ink)
      }
    }
  }

  /// The inks of a line of a JSON body where they are not the main one: its key blue, its value by what it is, and the
  /// marks around them quiet.
  func inks(of line: Int, in body: JsonBody) -> [CodePart] {
    let from = starts[line], end = end(of: line), value = body.values[values[line]]
    // the line that closes an object or a list
    if firsts[values[line]] != line {
      return [CodePart(range: NSRange(location: from, length: end - from), ink: MVQuietColor())]
    }
    var parts: [CodePart] = [], at = from
    while at < end, units[at] == 0x20 { at += 1 }
    if let key = value.key {
      parts.append(CodePart(range: NSRange(location: at, length: key.length), ink: MVAccent()))
      parts.append(CodePart(range: NSRange(location: at + key.length, length: 2), ink: MVQuietColor()))
      at += key.length + 2
    }
    let holds = value.kind == .object || value.kind == .list, length = holds ? end - at : value.written.length
    if value.kind != .text {
      parts.append(CodePart(range: NSRange(location: at, length: length), ink: jsonInk(value.kind)))
    }
    let after = at + length
    if after < end {
      parts.append(CodePart(range: NSRange(location: after, length: end - after), ink: MVQuietColor()))
    }
    return parts
  }
}
