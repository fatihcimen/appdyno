// XML and HTML laid out for the Network window's card, an element to a line and indented by what it is in, as a server
// sends them without a line end. Only where lines begin is changed: a short element of words alone stays on its line,
// and what is verbatim, as a script, a comment or `<pre>`, stays as it came.
import Foundation

/// The least that is read of an element to see that it stands on one line, in pieces.
private let linePieces = 200
/// An element longer than this has its parts on lines of their own, in characters.
private let lineLong = 160
private let deepest = 60

/// What of HTML has no end of its own, what stands within a line of words, what is verbatim, and what the next one
/// like it ends.
private let bare: Set<String> = [
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"
]
private let within: Set<String> = [
  "a", "abbr", "b", "bdi", "br", "button", "cite", "code", "em", "i", "img", "input", "kbd", "label", "mark", "q", "s",
  "samp", "small", "span", "strong", "sub", "sup", "time", "u", "var", "wbr"
]
private let verbatim: Set<String> = ["pre", "script", "style", "textarea"]
private let endsAlike: Set<String> = ["dd", "dt", "li", "option", "p", "td", "th", "tr"]

/// A piece of it: words, a tag that opens, closes or does both, or what is taken whole.
private struct Piece {
  enum Kind { case words, opens, closes, alone, whole }
  let kind: Kind
  let range: NSRange
  var name = ""
}

private enum Mark {
  static let less = unichar(UInt8(ascii: "<")), more = unichar(UInt8(ascii: ">")), slash = unichar(UInt8(ascii: "/"))
  static let bang = unichar(UInt8(ascii: "!")), asks = unichar(UInt8(ascii: "?")), quote = unichar(UInt8(ascii: "'"))
  static func isLetter(_ c: unichar) -> Bool { (c | 0x20) >= 0x61 && (c | 0x20) <= 0x7A || c == 0x5F }
  static func isName(_ c: unichar) -> Bool {
    isLetter(c) || JsonMark.isDigit(c) || c == 0x2D || c == 0x2E || c == 0x3A || c >= 0x80
  }
}

/// Its pieces, in their order, read a unit at a time.
private struct MarkupReader {
  let text: NSString
  let units: [unichar]
  let isHtml: Bool
  private(set) var pieces: [Piece] = []
  private var at = 0

  init(_ text: NSString, _ units: [unichar], isHtml: Bool) {
    (self.text, self.units, self.isHtml) = (text, units, isHtml)
    while at < units.count { read() }
  }

  private func next(_ one: unichar, from: Int) -> Int {
    units[from...].firstIndex(of: one) ?? units.count
  }

  private func after(_ mark: String, from: Int, options: NSString.CompareOptions = .literal) -> Int {
    let rest = NSRange(location: from, length: units.count - from)
    let found = text.range(of: mark, options: options, range: rest)
    return found.location == NSNotFound ? units.count : NSMaxRange(found)
  }

  private mutating func put(_ kind: Piece.Kind, to end: Int, _ name: String = "") {
    pieces.append(Piece(kind: kind, range: NSRange(location: at, length: end - at), name: name))
    at = end
  }

  private mutating func read() {
    guard units[at] == Mark.less, at + 1 < units.count else {
      put(.words, to: units[at] == Mark.less ? units.count : next(Mark.less, from: at))
      return
    }
    let second = units[at + 1], closes = second == Mark.slash, from = at + (closes ? 2 : 1)
    if second == Mark.asks {
      put(.whole, to: after("?>", from: at))
    } else if second == Mark.bang {
      put(.whole, to: endOfBang())
    } else if from < units.count, Mark.isLetter(units[from]) {
      tag(closes: closes, from: from)
    } else {
      put(.words, to: next(Mark.less, from: at + 1))
    }
  }

  private func endOfBang() -> Int {
    let begins = { (mark: String) in
      text.length >= at + mark.utf16.count
        && text.substring(with: NSRange(location: at, length: mark.utf16.count)) == mark
    }
    if begins("<!--") { return after("-->", from: at + 4) }
    if begins("<![CDATA[") { return after("]]>", from: at) }
    // a document type may declare entities in brackets of its own
    let end = after(">", from: at), opens = next(JsonMark.opens, from: at)
    return opens < end ? after(">", from: min(after("]", from: opens), units.count)) : end
  }

  private mutating func tag(closes: Bool, from: Int) {
    var end = from
    while end < units.count, Mark.isName(units[end]) { end += 1 }
    let written = text.substring(with: NSRange(location: from, length: end - from))
    let name = isHtml ? written.lowercased() : written
    // a `>` in a quoted value ends nothing
    var quote: unichar?
    while end < units.count, quote != nil || units[end] != Mark.more {
      let c = units[end]
      if let open = quote { if c == open { quote = nil } } else if c == JsonMark.quote || c == Mark.quote { quote = c }
      end += 1
    }
    let ends = min(end + 1, units.count), alone = end > at && end < units.count && units[end - 1] == Mark.slash
    if closes {
      put(.closes, to: ends, name)
    } else if alone || (isHtml && bare.contains(name)) {
      put(.alone, to: ends, name)
    } else if isHtml, verbatim.contains(name) {
      let close = after("</\(name)", from: ends, options: .caseInsensitive)
      put(.whole, to: min(next(Mark.more, from: close) + 1, units.count), name)
    } else {
      put(.opens, to: ends, name)
    }
  }
}

/// Whether a text is HTML, or else XML, by the type it came with and how it begins; none of one that is neither.
func markupIsHtml(_ text: NSString, type: String) -> Bool? {
  let all = (text as String).trimmed
  guard all.hasPrefix("<"), all.hasSuffix(">"), let second = all.utf16.dropFirst().first,
    Mark.isLetter(second) || second == Mark.bang || second == Mark.asks
  else { return nil }
  let begins = all.prefix(400).lowercased()
  if begins.hasPrefix("<?xml") { return false }
  return type.lowercased().contains("html") || begins.contains("<!doctype html") || begins.contains("<html")
}

/// A text of XML or HTML laid out.
func markupLaid(_ text: NSString, isHtml: Bool) -> NSString {
  var units = [unichar](repeating: 0, count: text.length)
  text.getCharacters(&units, range: NSRange(location: 0, length: text.length))
  var writer = MarkupWriter(MarkupReader(text, units, isHtml: isHtml))
  return writer.write()
}

/// Its pieces written a line each.
private struct MarkupWriter {
  private let reader: MarkupReader
  private let out = NSMutableString()
  private var open: [String] = []

  init(_ reader: MarkupReader) { self.reader = reader }

  private func isBlank(_ range: NSRange) -> Bool {
    reader.units[range.location..<NSMaxRange(range)].allSatisfy(JsonMark.isSpace)
  }

  private func line(_ range: NSRange) {
    let written = reader.text.substring(with: range).trimmingCharacters(in: .whitespacesAndNewlines)
    if written.isEmpty { return }
    if out.length > 0 { out.append("\n") }
    out.append(String(repeating: "  ", count: min(open.count, deepest)) + written)
  }

  /// Where an element that stands on one line ends, by its place among the pieces: of words, and in HTML of what stands
  /// among them.
  private func endOnLine(from first: Int) -> Int? {
    let pieces = reader.pieces, start = pieces[first].range.location
    var open = [pieces[first].name], at = first + 1
    while at < pieces.count, at - first < linePieces {
      let piece = pieces[at], isWithin = reader.isHtml && within.contains(piece.name)
      if NSMaxRange(piece.range) - start > lineLong { return nil }
      switch piece.kind {
      case .words: break
      case .alone where isWithin: break
      case .whole where !reader.isHtml: break
      case .opens where isWithin: open.append(piece.name)
      case .closes where piece.name == open.last:
        open.removeLast()
        if open.isEmpty { return at }
      default:
        // one that the next like it ends, or the end of what it is in
        let ends = open.count == 1 && reader.isHtml && endsAlike.contains(open[0])
        return ends && (piece.kind == .closes || piece.name == open[0]) ? at - 1 : nil
      }
      at += 1
    }
    return nil
  }

  mutating func write() -> NSString {
    let pieces = reader.pieces
    var at = 0
    while at < pieces.count {
      let piece = pieces[at]
      switch piece.kind {
      case .words: if !isBlank(piece.range) { line(piece.range) }
      case .whole, .alone: line(piece.range)
      case .closes:
        // what it closes, with what was left open in it; one that closes nothing stands where it is
        if let from = open.lastIndex(of: piece.name) { open.removeSubrange(from...) }
        line(piece.range)
      case .opens:
        if reader.isHtml, open.last == piece.name, endsAlike.contains(piece.name) { open.removeLast() }
        if let end = endOnLine(from: at) {
          let from = piece.range.location
          line(NSRange(location: from, length: NSMaxRange(pieces[end].range) - from))
          at = end
        } else {
          line(piece.range)
          open.append(piece.name)
        }
      }
      at += 1
    }
    return out
  }
}
