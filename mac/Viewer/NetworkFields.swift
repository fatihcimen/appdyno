// Names and what each holds, in the Network window's card: a request's headers, what its address asks, how it was
// connected. Each name has a column of its own and its value stands beside it, in three lines at most and whole on a
// click; a value that was hidden says so. Where the two stand is a struct of its own, so that an editor of a request
// puts its fields where they are drawn here.
import AppKit

private let rowLeast = 22.0, lineLeast = 16.0, titleHigh = 28.0, linesMost = 3
private let wordsHigh = 11.0
/// What the lock of a hidden value takes before its word.
private let lockWide = 16.0

struct Field: Equatable {
  var name: String
  var value: String
  /// Shown whole from the first, however many lines it takes.
  var whole = false
  /// As it was sent, where that is not what a person reads: a query's value, which a search looks for in its address.
  var written: String?
  /// What is said of it beside its value, in a line under it: of a cookie, its path and how long it lives.
  var about: String?
  /// Read out of a header, and no header itself: nothing is looked for or made by it.
  var isPart = false
}

struct FieldGroup: Equatable {
  var title: String
  var fields: [Field]
  /// What stands between a name and its value where both are copied.
  var joint = ": "
  /// Its title says how many it has, where they are a list, and not facts of one thing.
  var counts = true
}

/// Where a row's name and its value stand, by the width it has.
struct FieldPlaces {
  static let side = 14.0, gap = 12.0
  let names, values: (left: CGFloat, wide: CGFloat)

  init(_ width: CGFloat) {
    let wide = min(160 * MVPaneTextScale(), floor((width - 2 * Self.side) * 0.45))
    names = (Self.side, max(wide, 1))
    values = (Self.side + wide + Self.gap, max(width - 2 * Self.side - wide - Self.gap, 1))
  }
}

/// A row of the table: a group's heading, one of its fields, or that it has none.
struct FieldRow {
  enum Kind { case title(String, count: Int), field(Field, joint: String), none }
  let kind: Kind
  /// Its group, its name and which of that name it is: by them the same field is found in what is told again.
  var key: [String] = []
  /// Where its name begins in the text what is looked for is found in.
  var at = 0
  var isOpen = false
  var marks: [NSRange] = []
  var current: NSRange?

  var field: Field? { if case .field(let field, _) = kind { field } else { nil } }
  var isHidden: Bool { field?.value == jsonHidden }

  /// As a person reads it.
  var said: String {
    switch kind {
    case let .title(title, count): count > 0 ? "\(title) \(MVCount(UInt(count)))" : title
    case .field(let field, _):
      ["\(field.name): \(isHidden ? MVWord("Hidden") : field.value)", field.about].compactMap { $0 }
        .joined(separator: " · ")
    case .none: MVWord("None")
    }
  }
}

/// How a row's words are set and measured.
extension FieldRow {
  private static func set(_ text: String, _ font: NSFont, _ ink: NSColor) -> NSMutableAttributedString {
    let set = NSMutableParagraphStyle(), high = lineLeast * MVPaneTextScale()
    set.minimumLineHeight = high
    set.maximumLineHeight = high
    // at its words and after its hyphens, as text wraps: by the letter, a line ended inside a word
    set.lineBreakMode = .byWordWrapping
    return NSMutableAttributedString(
      string: text, attributes: [.font: font, .foregroundColor: ink, .paragraphStyle: set])
  }

  /// Its name and its value as they are drawn: `over`, the one ink of a row chosen.
  func words(prose: Bool, over: NSColor? = nil) -> (name: NSAttributedString, value: NSAttributedString) {
    guard let field else { return (NSAttributedString(), NSAttributedString()) }
    let font = prose ? MVPaneFont(wordsHigh, .regular) : MVPaneMono(wordsHigh, .regular)
    let quiet = over ?? MVQuietColor(), named = (field.name as NSString).length
    let name = Self.set(field.name, font, quiet)
    let about = Self.set(field.about.map { "\n" + $0 } ?? "", MVPaneFont(wordsHigh, .regular), quiet)
    if isHidden {
      let hidden = Self.set(MVWord("Hidden"), MVPaneFont(wordsHigh, .regular), quiet)
      hidden.append(about)
      return (name, hidden)
    }
    let value = Self.set(field.value, font, over ?? MVInkColor()), text = field.value as NSString
    // a part of it hidden, as a cookie's
    var from = 0
    while from < text.length {
      let dots = text.range(of: jsonHidden, range: NSRange(location: from, length: text.length - from))
      if dots.location == NSNotFound { break }
      value.addAttribute(.foregroundColor, value: quiet, range: dots)
      from = NSMaxRange(dots)
    }
    for mark in marks {
      let isName = mark.location < at + named, start = isName ? at : at + named + 2
      let here = NSRange(location: mark.location - start, length: mark.length), into = isName ? name : value
      guard let shown = here.intersection(NSRange(location: 0, length: into.length)), shown.length > 0 else { continue }
      let ground = FoundMark.ground, ink = over ?? MVInkColor()
      into.addAttributes([.backgroundColor: ground, .foregroundColor: ink], range: shown)
      if mark == current { into.addAttributes([.underlineStyle: 1, .underlineColor: MVOrange()], range: shown) }
    }
    value.append(about)
    return (name, value)
  }

  static func lines(_ words: NSAttributedString, in wide: CGFloat) -> Int {
    let size = NSSize(width: wide, height: .greatestFiniteMagnitude)
    let high = words.boundingRect(with: size, options: .usesLineFragmentOrigin).height
    return max(Int((high / (lineLeast * MVPaneTextScale())).rounded()), 1)
  }

  /// How high it stands at a width, and whether its value has more than it shows there while it is closed.
  func measured(_ width: CGFloat, prose: Bool) -> (high: CGFloat, folds: Bool) {
    let scale = MVPaneTextScale()
    switch kind {
    case .title: return (ceil(titleHigh * scale), false)
    case .none: return (ceil(rowLeast * scale), false)
    case .field:
      let places = FieldPlaces(width), words = words(prose: prose)
      let wide = places.values.wide - (isHidden ? lockWide * scale : 0)
      let names = Self.lines(words.name, in: places.names.wide), all = Self.lines(words.value, in: wide)
      let folds = all > linesMost, shown = max(names, folds && !isOpen ? linesMost : all)
      return (ceil(max(rowLeast, Double(shown) * lineLeast + 6) * scale), folds)
    }
  }
}

final class FieldCell: DrawnCell {
  var row = FieldRow(kind: .none) {
    didSet {
      toolTip = row.isHidden ? MVWord("Hidden as it was read. Show Real Values in More shows it.") : row.field?.value
      needsDisplay = true
    }
  }
  var prose = false, folds = false

  override var shownWords: String { row.said }

  override func draw(_: NSRect) {
    let scale = MVPaneTextScale(), places = FieldPlaces(bounds.width)
    switch row.kind {
    case let .title(title, count):
      let set = NSMutableAttributedString(
        string: title, attributes: [.font: MVPaneFont(wordsHigh, .semibold), .foregroundColor: MVInkColor()])
      let figure: [NSAttributedString.Key: Any] = [
        .font: MVPaneDigits(wordsHigh, .regular), .foregroundColor: MVQuietColor()
      ]
      if count > 0 { set.append(NSAttributedString(string: "  \(MVCount(UInt(count)))", attributes: figure)) }
      set.draw(at: NSPoint(x: FieldPlaces.side, y: bounds.height - set.size().height - 4 * scale))
    case .none:
      let look: [NSAttributedString.Key: Any] = [
        .font: MVPaneFont(wordsHigh, .regular), .foregroundColor: MVQuietColor()
      ]
      let set = NSAttributedString(string: row.said, attributes: look)
      set.draw(at: NSPoint(x: FieldPlaces.side, y: floor((bounds.height - set.size().height) / 2)))
    case .field:
      let words = row.words(prose: prose, over: over), top = 3 * scale, high = bounds.height - 6 * scale
      let options: NSString.DrawingOptions = [.usesLineFragmentOrigin, .truncatesLastVisibleLine]
      let name = NSRect(x: places.names.left, y: top, width: places.names.wide, height: high)
      words.name.draw(with: name, options: options)
      var left = places.values.left
      if row.isHidden { left += mark("lock.fill", 9, at: left, in: high) + 5 }
      let room = NSRect(x: left, y: top, width: places.values.left + places.values.wide - left, height: high)
      words.value.draw(with: room, options: options)
      if folds { mark(row.isOpen ? "chevron.up" : "chevron.down", 8, at: bounds.width - 12, in: lineLeast * scale) }
    }
  }

  /// A small mark beside its words, in the middle of a height of them: how wide it is.
  @discardableResult private func mark(_ name: String, _ size: CGFloat, at left: CGFloat, in high: CGFloat) -> CGFloat {
    let scale = MVPaneTextScale()
    guard let image = MVSymbol(name, over ?? MVQuietColor(), size * scale, .semibold) else { return 0 }
    let line = min(high, lineLeast * scale), size = image.size
    let place = NSRect(
      x: left, y: 3 * scale + floor((line - size.height) / 2), width: size.width, height: size.height)
    image.draw(in: place, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
    return ceil(size.width)
  }
}
