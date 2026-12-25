// What a person looks for in a body of the Network window's card: every place that holds the words, in any case and
// with or without the marks on a letter, by the text the body is set out as. The text marks them where they stand and
// the tree on the row of the value they are in, so that both have as many, in one order.
import AppKit

struct BodyFind {
  /// Past this many, the places are not all marked: a letter that every value of a long body holds.
  static let most = 5000

  let words: String
  let found: [NSRange]
  /// There are more than those.
  let more: Bool
  /// The one gone to, by its place among them.
  var at = 0

  init(_ words: String, in text: NSString, most: Int = Self.most) {
    self.words = words
    let locale = Locale(identifier: "en_US")
    var found: [NSRange] = [], from = 0
    while !words.isEmpty, from < text.length, found.count <= most {
      let rest = NSRange(location: from, length: text.length - from)
      let next = text.range(of: words, options: [.caseInsensitive, .diacriticInsensitive], range: rest, locale: locale)
      if next.location == NSNotFound || next.length == 0 { break }
      found.append(next)
      from = NSMaxRange(next)
    }
    more = found.count > most
    self.found = more ? Array(found.prefix(most)) : found
  }

  var current: NSRange? { found.indices.contains(at) ? found[at] : nil }

  /// The next one or the one before, round from the last to the first.
  mutating func step(_ places: Int) {
    if !found.isEmpty { at = (at + places + found.count) % found.count }
  }

  /// `3 of 12`, or that nothing has them.
  var said: String {
    if found.isEmpty { return MVWord("Not found") }
    let all = MVCount(UInt(found.count)) + (more ? "+" : "")
    return MVFormat("%@ of %@", [MVCount(UInt(at + 1)), all])
  }

  /// Those that touch a part of the text.
  func inside(_ range: NSRange) -> ArraySlice<NSRange> {
    var low = 0, high = found.count
    while low < high {
      let middle = (low + high) / 2
      if NSMaxRange(found[middle]) <= range.location { low = middle + 1 } else { high = middle }
    }
    var end = low
    while end < found.count, found[end].location < NSMaxRange(range) { end += 1 }
    return found[low..<end]
  }
}

/// How a place that holds the words is marked: amber under the main ink, and the one gone to in a line of its own,
/// which no colour alone would say.
enum FoundMark {
  static var ground: NSColor { MVOrange().withAlphaComponent(0.3) }

  static func outline(_ box: NSRect, _ ink: NSColor? = nil) {
    (ink ?? MVOrange()).setStroke()
    let line = NSBezierPath(roundedRect: box.insetBy(dx: -1, dy: 0.75), xRadius: 3, yRadius: 3)
    line.lineWidth = 1.5
    line.stroke()
  }
}
