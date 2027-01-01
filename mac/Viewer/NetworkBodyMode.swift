// The ways a body in the Network window's card is shown, by what it is: a JSON one as its tree, its text or its shape,
// XML and HTML laid out or as they were sent, any text and a picture as their bytes too, and what is neither by those
// alone. Beside them, the line at its foot that names the value chosen.
import AppKit

private let side = FieldPlaces.side
private let keptMode = "networkBodyMode"

enum BodyForm {
  case json, markup(isHtml: Bool), text, picture, bytes

  var modes: [BodyMode] {
    switch self {
    case .json: [.tree, .text, .shape]
    case .markup: [.laid, .sent, .bytes]
    case .text: [.text, .bytes]
    case .picture: [.picture, .bytes]
    case .bytes: [.bytes]
    }
  }

  var said: String {
    switch self {
    case .json: "JSON"
    case .markup(let isHtml): isHtml ? "HTML" : "XML"
    case .text, .picture: MVWord("Text")
    case .bytes: MVWord("Bytes")
    }
  }

  private var isJson: Bool { if case .json = self { true } else { false } }

  /// The one a person chose last of a body like it: of JSON from one window to the next, of the others while the app
  /// runs.
  @MainActor var chosen: BodyMode {
    get {
      if isJson { return BodyMode.ofJson }
      return modes.first(where: BodyMode.ofOthers.contains) ?? modes[0]
    }
    nonmutating set {
      if isJson { BodyMode.ofJson = newValue } else { BodyMode.ofOthers.subtract(modes) }
      if !isJson { BodyMode.ofOthers.insert(newValue) }
    }
  }
}

enum BodyMode: String, CaseIterable {
  case tree = "networkTree"
  case text = "networkText"
  case shape = "networkShape"
  case laid = "networkLaid"
  case sent = "networkAsSent"
  case picture = "networkDrawn"
  case bytes = "networkBytes"

  @MainActor fileprivate static var ofJson = MVDefaults().string(forKey: keptMode).flatMap(BodyMode.init) ?? .tree {
    didSet { if !MVPlaceIsBehind() { MVDefaults().set(ofJson.rawValue, forKey: keptMode) } }
  }
  @MainActor fileprivate static var ofOthers: Set<BodyMode> = []

  var words: String {
    switch self {
    case .tree: "Tree"
    case .text: "Text"
    case .shape: "Shape"
    case .laid: "Laid Out"
    case .sent: "As Sent"
    case .picture: "Picture"
    case .bytes: "Bytes"
    }
  }
  var tip: String {
    switch self {
    case .tree: "Each value on a row of its own, opened and closed"
    case .text: "As it was sent, a value to a line"
    case .shape: "Its keys and the type of each, without the values"
    case .laid: "An element to a line, by what it is in"
    case .sent: "Its lines as they came"
    case .picture: "As it is drawn"
    case .bytes: "Each byte as two digits, and its letter beside them"
    }
  }
}

/// The bytes of a body a few to a line, each as two digits and its letter after them, as far as a person reads them.
struct BodyBytes {
  static let most = 64 * 1024
  let data: Data

  /// How much of them is shown, where that is a part.
  var part: Double { data.count > Self.most ? Double(Self.most) : 0 }

  /// As many to a line as it has room for.
  @MainActor static func across(_ width: CGFloat) -> Int { width >= 560 * MVPaneTextScale() ? 16 : 8 }

  func lines(across: Int) -> CodeLines {
    let digits = Array("0123456789abcdef".utf16), space = unichar(0x20), shown = data.prefix(Self.most)
    var units: [unichar] = []
    units.reserveCapacity(shown.count * 5)
    for first in stride(from: 0, to: shown.count, by: across) {
      if first > 0 { units.append(0x0A) }
      let row = shown.dropFirst(first).prefix(across)
      for (at, byte) in row.enumerated() {
        if at > 0, at.isMultiple(of: 8) { units.append(space) }
        units += [digits[Int(byte >> 4)], digits[Int(byte & 15)], space]
      }
      units += Array(repeating: space, count: (across - row.count) * 3 + (across > 8 && row.count <= 8 ? 1 : 0) + 1)
      units += row.map { $0 >= 0x20 && $0 < 0x7F ? unichar($0) : unichar(0x2E) }
    }
    var lines = CodeLines(NSString(characters: units, length: units.count))
    lines.across = across
    return lines
  }
}

/// The path of the value chosen, from the whole body on: a click copies it.
final class PathLine: MVBarButton, MVShowsWords {
  var shownWords = "$" {
    didSet {
      setAccessibilityLabel(shownWords)
      needsDisplay = true
    }
  }
  override var wantsUpdateLayer: Bool { false }

  override func draw(_: NSRect) {
    let font = MVPaneMono(11, .regular), set = NSMutableParagraphStyle()
    // the value's own key is what a person reads the line for
    set.lineBreakMode = .byTruncatingHead
    let line = NSMutableAttributedString(
      string: shownWords, attributes: [.font: font, .foregroundColor: MVInkColor(), .paragraphStyle: set])
    line.addAttribute(.foregroundColor, value: MVQuietColor(), range: NSRange(location: 0, length: 1))
    let high = ceil(font.ascender - font.descender)
    let place = NSRect(x: side, y: floor((bounds.height - high) / 2), width: bounds.width - 2 * side, height: high)
    line.draw(with: place, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], context: nil)
    MVRule(0.12).setFill()
    NSRect(x: 0, y: isFlipped ? 0 : bounds.height - 1, width: bounds.width, height: 1).fill(using: .sourceOver)
  }
}
