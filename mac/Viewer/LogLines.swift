// A log's lines: each read once from what the parent tells, how it is set, what a search marks in it, and many of them
// set one after another, off the main thread where they are many.
import AppKit

/// The levels a person chooses from, in the menu's order, each by what `logs` takes.
enum LogLevel: String, CaseIterable {
  case verbose, debug, info, warn, error

  /// What the menu says of it, in English.
  var title: String {
    switch self {
    case .verbose: "Everything"
    case .debug: "Debug and above"
    case .info: "Info and above"
    case .warn: "Warnings and errors"
    case .error: "Errors only"
    }
  }
  /// The letter a line of it wears.
  var letter: String {
    switch self {
    case .verbose: "V"
    case .debug: "D"
    case .info: "I"
    case .warn: "W"
    case .error: "E"
    }
  }
}

/// A line as the parent tells it; none where what it told is no line. Its words stay the parser's own string, which a
/// search and the text system read with no copy.
struct LogLine: @unchecked Sendable {
  /// The last moment a date can name, in ms either side of 1970: a time past it is no time.
  private static let lastMs = 8.64e15

  let words: NSString
  let level: LogLevel?
  let at: Date?

  init?(_ told: Any) {
    guard let told = told as? NSDictionary else { return nil }
    words = told["text"] as? NSString ?? ""
    level = (told["level"] as? String).flatMap(LogLevel.init(rawValue:))
    let ms = (told["at"] as? NSNumber)?.doubleValue ?? .nan
    at = abs(ms) <= Self.lastMs ? Date(timeIntervalSince1970: ms / 1000) : nil
  }
}

/// How a log's lines are set at a size: made on the main thread, read on any, as nothing of it changes.
struct LogLook: @unchecked Sendable {
  let size: CGFloat
  let font: NSFont
  private let bold: NSFont
  /// Where wrapped words stand; and a message's lines after its first, as far in as those, not at the card's edge.
  private let hanging: NSParagraphStyle, continued: NSParagraphStyle
  private let ink = MVInkColor(), quiet = MVQuietColor()
  /// A warning and an error in their colours, their letter in bold, so that the level reads without its colour too.
  private let loud = [LogLevel.warn: MVOrange(), .error: MVRed()]
  /// How what is sought is marked. A dictionary of Foundation's own: one of Swift's is made again, or its keys hashed
  /// again by Swift, for each place, and one letter stands in a log 20,000 times.
  private let marks = NSDictionary(
    objects: [NSColor.findHighlightColor, NSColor.black],
    forKeys: [NSAttributedString.Key.backgroundColor, .foregroundColor].map { $0.rawValue as NSString })
  /// A line's time on this Mac's clock, to the millisecond, as a log is read.
  private let clock = DateFormatter()

  @MainActor init(size: CGFloat) {
    self.size = size
    font = .monospacedSystemFont(ofSize: size, weight: .regular)
    bold = .monospacedSystemFont(ofSize: size, weight: .bold)
    // a little in: under its words, past the time, they had half the Inspector's width
    let hangs = NSMutableParagraphStyle(), goesOn = NSMutableParagraphStyle()
    hangs.headIndent = 2 * ("0" as NSString).size(withAttributes: [.font: font]).width
    (goesOn.headIndent, goesOn.firstLineHeadIndent) = (hangs.headIndent, hangs.headIndent)
    (hanging, continued) = (hangs, goesOn)
    clock.dateFormat = "HH:mm:ss.SSS"
  }

  /// A line as it reads: its time and the letter of its level, then its words, each place `found` in them marked as a
  /// Mac's Find marks it: dark letters on its yellow.
  func set(_ line: LogLine, found: [NSRange] = []) -> NSAttributedString {
    let color = line.level.flatMap { loud[$0] }
    let head = (line.at.map { clock.string(from: $0) + " " } ?? "") + (line.level?.letter ?? " ") + "  "
    let from = (head as NSString).length
    let all = NSMutableAttributedString(
      string: head, attributes: [.font: font, .foregroundColor: quiet, .paragraphStyle: hanging])
    if let color {
      all.addAttributes([.foregroundColor: color, .font: bold], range: NSRange(location: from - 3, length: 1))
    }
    all.mutableString.append(line.words as String)
    all.mutableString.append("\n")
    let words = NSRange(location: from, length: all.length - from)
    all.addAttribute(.foregroundColor, value: color ?? ink, range: words)
    // logcat's lines of one time, process and tag come as one, a line each: they read as one message, as a wrapped one
    // does
    let first = line.words.range(of: "\n")
    if first.location != NSNotFound {
      let rest = NSRange(location: from + first.upperBound, length: words.length - first.upperBound)
      all.addAttribute(.paragraphStyle, value: continued, range: rest)
    }
    for place in found {
      CFAttributedStringSetAttributes(all, CFRange(location: from + place.location, length: place.length), marks, false)
    }
    return all
  }
}

/// How a line stands in the text: the characters it takes there, none for one the search leaves out, and how many
/// times it holds what is sought.
struct LogPlace {
  var length = 0, hits = 0
}

/// Lines set one after another into a text: how each stands in it, and each as it reads with no search, where it was
/// made so.
struct LogMade<Text: NSMutableAttributedString>: @unchecked Sendable {
  let text: Text
  fileprivate(set) var places: [LogPlace] = []
  fileprivate(set) var plain: [NSAttributedString?] = []
}

/// Lines to set under a search, on any thread: each with what was made of it before with no search, which is taken as
/// it is, so that the whole log again after a search is joined from these.
struct LogWork: @unchecked Sendable {
  let lines: [LogLine]
  var plain: [NSAttributedString?] = []
  let sought: String
  let look: LogLook

  func made<Text: NSMutableAttributedString>(in text: Text) -> LogMade<Text> {
    var made = LogMade(text: text)
    made.places.reserveCapacity(lines.count)
    made.plain.reserveCapacity(lines.count)
    text.beginEditing()
    for (at, line) in lines.enumerated() {
      let before = plain.indices.contains(at) ? plain[at] : nil, found = Array(line.words.places(of: sought))
      let one = sought.isEmpty ? before ?? look.set(line) : found.isEmpty ? nil : look.set(line, found: found)
      if let one { text.append(one) }
      made.places.append(LogPlace(length: one?.length ?? 0, hits: found.count))
      made.plain.append(sought.isEmpty ? one : before)
    }
    text.endEditing()
    return made
  }
}

/// The lines the pane keeps, the newest of those that came, each as it reads with no search too, where it was made so.
struct LogKept {
  /// How many are kept; and how many more may stand before the oldest go, so that not every read lets some go.
  static let most = 2000
  private static let spare = 500

  private(set) var lines: [LogLine] = []
  var plain: [NSAttributedString?] = []

  /// Lines that came, after the rest: how many of the oldest went for them.
  mutating func take(_ more: [LogLine], plain made: [NSAttributedString?]) -> Int {
    lines += more
    plain += made
    let gone = lines.count > Self.most + Self.spare ? lines.count - Self.most : 0
    if gone > 0 {
      lines = Array(lines.dropFirst(gone))
      plain = Array(plain.dropFirst(gone))
    }
    return gone
  }
}
