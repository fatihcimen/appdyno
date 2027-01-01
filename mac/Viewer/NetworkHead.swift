// The head of a request's card in the Network window: how it ended, in a chip where that is worth one, with how long it
// took, its size and when it was sent; what it is called by, its method and its path, and its host; the reason whole
// where it failed; what was done on the device right before it; and what is done with it most, a button each, beside
// the copies there are and More, which has every deed by name and key as the menu bar and a row's menu have them. In a
// low card the buttons stand at the end of the first line and the host beside the path, and in a narrow one the
// buttons are their marks alone.
import AppKit

private let apart = 6.0, chipSide = 8.0, chipHigh = 22.0, lowCard = 360.0
/// What a low card leaves how the request ended and its figures, beside the deeds on its line: what they ask on one
/// line, from two lines of the words to this part of the card.
private let endsLeast = 110.0, endsPart = 1.0 / 3
/// How large a request's name is, and in a low card; how far it stands under how the request ended; and the most of a
/// low card's line its host takes.
private let titleSize = 15.0, titleLow = 13.0, titleOver = 10.0, hostPart = 0.4

/// How a request ended, in the words and the colours of its card.
struct Ended {
  /// A mark, where it did not simply go well.
  let mark: String?
  let words: String
  /// The colour of the mark and the words where it is worth a chip: a failure, a pause, a mock.
  let hue: NSColor?
  /// What was done to it and what is wrong in it, each in its colour; then how long it took, how large it was and when
  /// it was sent, which have none.
  let facts: [(words: String, ink: NSColor?)]
  /// Its method and its path, or the host of a connection that names no request; and its host, where that is not it.
  let name, host: String
  /// Why it failed, or why a rule could not do its part, whole.
  let why: String

  init(_ entry: [AnyHashable: Any]) {
    let row = MVNetworkRow(entry, 0), how = entry["how"] as? String ?? ""
    let isFlying = (entry["inFlight"] as? NSNumber)?.boolValue ?? false, isPaused = MVNetworkPaused(entry)
    let status = (entry["status"] as? NSNumber)?.intValue ?? 0, error = entry["error"] as? String ?? ""
    let done = isFlying || isPaused ? "" : MVNetworkFigures(["how": how, "to": entry["to"] ?? ""])
    let isBroken = MVNetworkBroke(entry)
    // a connection that broke says so by its mark, whatever a rule did before: that is told beside it
    mark = isBroken && how != "failed" ? "wifi.slash" : row.symbol
    name = row.title
    host = row.method == nil ? "" : row.host ?? ""
    hue = MVNetworkStatusHue(entry)
    var facts: [(String, NSColor?)] = []
    if isFlying || isPaused {
      words = MVNetworkFigures(entry)
    } else if let code = row.code {
      words = "\(code) \(Self.meaning(status))" + (isBroken ? " · " + MVWord("Cut off") : "")
      if !done.isEmpty { facts.append((done, how == "lost" ? MVOrange() : row.tint)) }
    } else {
      words = done.isEmpty ? MVWord(error.isEmpty ? "No answer" : "Failed") : done
    }
    let short = isPaused ? nil : MVNetworkAside(["how": how, "error": error, "code": entry["code"] ?? 0])
    if let short, short != error { facts.append((short, MVMarkRed())) }
    let isRefused = (entry["graphqlErrors"] as? NSNumber)?.boolValue ?? false
    if isRefused { facts.append((MVWord("GraphQL errors"), MVMarkRed())) }
    let took = (entry["ms"] as? NSNumber)?.doubleValue ?? 0, bytes = (entry["bytes"] as? NSNumber)?.doubleValue ?? 0
    if took > 0, !isFlying { facts.append((MVNetworkTook(took), nil)) }
    if bytes > 0 { facts.append((MVNetworkSize(bytes), nil)) }
    // to the second: Timing and the list's column have the rest of it
    let when = MVNetworkClock(entry["at"] as? String, true).prefix(8)
    if !when.isEmpty { facts.append((String(when), nil)) }
    self.facts = facts.map { (words: $0.0, ink: $0.1) }
    var whys = error.isEmpty ? [] : [error]
    for key in ["unset", "unasked"] {
      if let said = entry[key] { whys.append(MVNetworkFigures([key: said])) }
    }
    why = whys.joined(separator: "\n")
  }

  /// What a status means. The system calls 200 "no error", which reads as if one had been looked for.
  private static func meaning(_ status: Int) -> String {
    status == 200 ? "OK" : HTTPURLResponse.localizedString(forStatusCode: status).capitalized
  }
}

/// A name on no more lines than it may have: one that is longer loses its middle, as its end tells it from others. A
/// field cuts the last of its lines alone. Kept as it was cut, as a card asks for its height each time it is laid out.
private final class NameCut {
  private struct Asked: Equatable { var name: String, font: NSFont, lines: Int, wide: CGFloat }
  /// Where its lines are broken: after a part of it, or at any letter.
  typealias Breaks = NSLineBreakMode
  private var asked: Asked?
  private var cut = (words: "", breaks: Breaks.byCharWrapping)
  /// The most letters that may stand on two lines of the widest screen: past them nothing is measured.
  private static let most = 1500

  /// What stands of it on its lines, which are broken after its parts where it takes no more of them so: a path has few
  /// places to break, and a line broken at each may leave half of one empty.
  func cut(
    _ name: String, _ font: NSFont, lines: Int, in wide: CGFloat, high: (String, Breaks) -> CGFloat
  ) -> (words: String, breaks: Breaks) {
    let now = Asked(name: name, font: font, lines: lines, wide: wide)
    if now == asked { return cut }
    asked = now
    let room = MVLineHeight(font) * (Double(lines) + 0.5), letters = Array(name)
    // more of its end than of its start
    let kept = { (many: Int) in
      String(letters.prefix(many * 2 / 5)) + "…" + String(letters.suffix(many - many * 2 / 5))
    }
    func laid(_ said: String) -> (String, Breaks) {
      let isSame = lines > 1 && high(said, .byWordWrapping) <= high(said, .byCharWrapping)
      return (said, isSame ? .byWordWrapping : .byCharWrapping)
    }
    cut = (name, .byCharWrapping)
    if letters.count <= Self.most, high(name, .byCharWrapping) < room {
      cut = laid(name)
      return cut
    }
    var fits = 0, over = min(letters.count, Self.most)
    while over - fits > 1 {
      let middle = (fits + over) / 2
      if high(kept(middle), .byCharWrapping) < room { fits = middle } else { over = middle }
    }
    cut = laid(kept(fits))
    return cut
  }
}

/// The ground of a status that is worth a chip: its hue, faint, and a line round it where more contrast is asked for.
final class ChipGround: NSView {
  var hue: NSColor? { didSet { needsDisplay = true } }

  override func draw(_: NSRect) {
    guard let hue else { return }
    let box = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 6, yRadius: 6)
    hue.withAlphaComponent(0.1).setFill()
    box.fill()
    if MVStrongContrast() || MVWithoutColor() {
      hue.setStroke()
      box.stroke()
    }
  }
}

@objc @implementation extension MVNetworkHead {
  var onDeed: ((String) -> Void)?
  var whyOff: ((String) -> String?)? { didSet { sayDeeds() } }
  var real = false

  private final let ground = ChipGround()
  private final let mark = MVInk(symbol: "circle", color: MVQuietColor(), size: 12)
  private final let status = MVContentText("", .strong)
  private final let facts = MVContentText("", .sub)
  /// What the request is called by, cut to its lines; the field it is measured in; and where it went.
  private final let title = MVContentText("", .strong)
  private final let gauge = MVContentText("", .strong)
  private final let host = MVContentText("", .body)
  @nonobjc private final let cut = NameCut()
  private final var name = ""
  private final let why = MVContentText("", .callout)
  /// A person's own note on it.
  private final let note = MVContentText("", .callout)
  /// What was done on the device right before it.
  private final let came = MVContentText("", .sub)
  private lazy final var deeds = DeedRow(target: self, deed: #selector(deedPressed), chosen: #selector(deedChosen))
  private final var entry: [AnyHashable: Any] = [:]
  private final var isLow = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    let names = [
      "networkStatus", "networkFacts", "networkTitle", "networkHost", "networkWhy", "networkNoted", "networkCame",
      "gauge"
    ]
    for (field, name) in zip([status, facts, title, host, why, note, came, gauge], names) {
      field.identifier = NSUserInterfaceItemIdentifier(name)
      field.isSelectable = true
      field.cell?.wraps = true
      field.lineBreakMode = .byWordWrapping
      field.maximumNumberOfLines = 0
    }
    host.cell?.wraps = false
    host.lineBreakMode = .byTruncatingMiddle
    host.maximumNumberOfLines = 1
    mark.setAccessibilityElement(false)
    ground.identifier = NSUserInterfaceItemIdentifier("networkChip")
    for part in [ground, mark, status, facts, title, host, why, note, came, deeds] { addSubview(part) }
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override open var isFlipped: Bool { true }

  @objc(takeTextSize) func take() {
    showEntry(entry)
    deeds.take()
    superview?.needsLayout = true
  }

  func showEntry(_ entry: [AnyHashable: Any]) {
    self.entry = entry
    let ended = Ended(entry)
    ground.hue = ended.hue
    ground.isHidden = ended.hue == nil
    mark.isHidden = ended.mark == nil
    mark.paint(ended.mark ?? "circle", color: ended.hue ?? MVNetworkRow(entry, 0).tint ?? MVQuietColor())
    mark.size = 12 * MVPaneTextScale()
    status.font = MVPaneDigits(13, .semibold)
    status.textColor = ended.hue ?? MVInkColor()
    status.stringValue = ended.words
    facts.attributedStringValue = Self.set(ended.facts)
    showName(ended)
    why.font = MVPaneFont(12, .regular)
    why.stringValue = ended.why
    why.isHidden = ended.why.isEmpty
    showNote()
    let after = entry["came"] as? String ?? ""
    came.font = MVPaneDigits(11, .regular)
    came.stringValue = after
    came.isHidden = after.isEmpty
    came.toolTip = entry["act"] == nil
      ? nil : MVWord("Done just before this request. Only the time ties the two.")
    deeds.isKept = entry["pinned"] as? Bool ?? false
    sayDeeds()
    needsLayout = true
  }

  /// With the sign of a note before it, in the colour the request has.
  @nonobjc private final func showNote() {
    let mark = entry["mark"] as? [AnyHashable: Any], words = mark?["note"] as? String ?? ""
    note.isHidden = words.isEmpty
    note.setAccessibilityLabel(words.isEmpty ? nil : MVWord("Note"))
    guard !words.isEmpty else { return }
    let font = MVPaneFont(12, .regular), sign = NSTextAttachment()
    let hue = MVNetworkMarkColor(mark) ?? MVQuietColor()
    sign.image = MVSymbol("text.bubble.fill", hue, 11 * MVPaneTextScale(), .regular)
    // its middle at the middle of the small letters beside it
    let size = sign.image?.size ?? .zero
    sign.bounds = NSRect(x: 0, y: (font.xHeight - size.height) / 2, width: size.width, height: size.height)
    let said = NSMutableAttributedString(attachment: sign)
    said.append(NSAttributedString(string: " " + words))
    said.addAttributes([.font: font, .foregroundColor: MVInkColor()], range: NSRange(location: 0, length: said.length))
    note.attributedStringValue = said
  }

  /// Facts on a line, those with a colour of their own a little stronger.
  @nonobjc private static func set(_ facts: [(words: String, ink: NSColor?)]) -> NSAttributedString {
    let said = NSMutableAttributedString()
    let quiet: Look = [.font: MVPaneDigits(12, .regular), .foregroundColor: MVQuietColor()]
    for fact in facts {
      if said.length > 0 { said.append(NSAttributedString(string: " · ", attributes: quiet)) }
      let look: Look = [
        .font: MVPaneDigits(12, fact.ink == nil ? .regular : .medium), .foregroundColor: fact.ink ?? MVQuietColor()
      ]
      said.append(NSAttributedString(string: fact.words, attributes: look))
    }
    return said
  }

  /// What it is called by, and all of its address where the pointer rests on that and as a screen reader names it.
  @nonobjc private final func showName(_ ended: Ended) {
    name = ended.name
    host.font = MVPaneFont(12, .regular)
    host.textColor = MVQuietColor()
    host.stringValue = ended.host
    host.isHidden = ended.host.isEmpty
    let url = entry["url"] as? String ?? ""
    for field in [title, host] { field.toolTip = "#\(entry["id"] ?? "") \(url)" }
    title.setAccessibilityLabel(url.isEmpty ? nil : url)
    (title as? MVLabel)?.heads = true
  }

  /// More shows the keys the menu bar takes, and takes none: a pull-down is asked for a key before the menu bar is, and
  /// took ⌘Return from the draft under it, which sent the request as it was.
  override open func performKeyEquivalent(with _: NSEvent) -> Bool { false }

  func showLive(_ live: Bool, why: String?) {
    let said = why ?? MVWord("You can still search. Copying, answering and saving need an active capture.")
    deeds.more.toolTip = live ? MVWord("More") : said
    sayDeeds()
  }

  private final func sayDeeds() { deeds.say { [weak self] in self?.whyOff?($0) } }

  private func deedPressed(_ button: NSButton) { button.identifier.map { onDeed?($0.rawValue) } }
  private func deedChosen(_ item: NSMenuItem) { item.identifier.map { onDeed?($0.rawValue) } }

  func high(in card: NSSize) -> CGFloat {
    let low = card.height > 0 && card.height < lowCard
    if low != isLow {
      isLow = low
      needsLayout = true
    }
    return place(card.width).high
  }

  private typealias Placed = (view: NSView, box: NSRect)

  /// Each part where it stands at a width, and how high they are together.
  @nonobjc private final func place(_ width: CGFloat) -> (high: CGFloat, parts: [Placed]) {
    let scale = MVPaneTextScale(), wide = max(width, 1)
    // the figures are read, and a button is known by its mark too: its words give way first
    let ends = min(max(endsWide(), endsLeast * scale), max(wide * endsPart, endsLeast * scale))
    deeds.fit(isLow ? wide - 2 * apart - ends : wide)
    let does = deeds.intrinsicContentSize, line = max(chipHigh * scale, isLow ? does.height : 0)
    var (down, parts) = placeEnds(in: isLow ? max(wide - does.width - 2 * apart, 1) : wide, line: line)
    if isLow { parts.append((deeds, NSRect(x: wide - does.width, y: 0, width: does.width, height: does.height))) }
    let named = isLow ? placeLowName(in: wide, under: down + apart) : placeName(in: wide, under: down + titleOver)
    parts += named
    down = named.map(\.box.maxY).max() ?? down
    for field in [why, note, came] where !field.isHidden {
      parts.append((field, NSRect(x: 0, y: down + apart, width: wide, height: fit(field, in: wide).height)))
      down += apart + fit(field, in: wide).height
    }
    if !isLow {
      parts.append((deeds, NSRect(x: 0, y: down + 12, width: min(does.width, wide), height: does.height)))
      down += 12 + does.height
    }
    return (ceil(down), parts)
  }

  /// How wide the first line is with all that it says of how the request ended.
  @nonobjc private final func endsWide() -> CGFloat {
    let sides = ground.hue == nil ? 0 : 2 * chipSide, sign = mark.isHidden ? 0 : 14 * MVPaneTextScale() + 4
    let most = CGFloat.greatestFiniteMagnitude
    return sides + sign + fit(status, in: most).width + 8 + fit(facts, in: most).width
  }

  /// How the request ended, on the first line: its mark and its words, on their ground where they have one, and its
  /// facts, beside them where they fit whole, on their base line, else on a line of their own.
  @nonobjc private final func placeEnds(in room: CGFloat, line: CGFloat) -> (down: CGFloat, parts: [Placed]) {
    let scale = MVPaneTextScale()
    var parts: [Placed] = [], left = ground.hue == nil ? 0 : chipSide
    let inset = left
    if !mark.isHidden {
      let size = 14 * scale
      parts.append((mark, NSRect(x: left, y: floor((line - size) / 2), width: size, height: size)))
      left += size + 4
    }
    let ends = fit(status, in: room - left - inset), top = max(floor((line - ends.height) / 2), 0)
    parts.append((status, NSRect(origin: NSPoint(x: left, y: top), size: ends)))
    left += ends.width + inset
    if ground.hue != nil {
      let high = max(chipHigh * scale, ends.height + 4)
      parts.append((ground, NSRect(x: 0, y: floor((line - high) / 2), width: left, height: high)))
    }
    let down = max(line, top + ends.height), whole = fit(facts, in: .greatestFiniteMagnitude)
    if left + 8 + whole.width <= room {
      let base = top + status.firstBaselineOffsetFromTop - facts.firstBaselineOffsetFromTop
      parts.append((facts, NSRect(origin: NSPoint(x: left + 8, y: base), size: whole)))
      return (down, parts)
    }
    let size = fit(facts, in: room)
    parts.append((facts, NSRect(origin: NSPoint(x: 0, y: down + 2), size: size)))
    return (down + 2 + size.height, parts)
  }

  /// What it is called by on two lines at most, and its host under it.
  @nonobjc private final func placeName(in wide: CGFloat, under top: CGFloat) -> [Placed] {
    let size = cutName(titleSize, lines: 2, in: wide), named = NSRect(x: 0, y: top, width: wide, height: size.height)
    if host.isHidden { return [(title, named)] }
    return [(title, named), (host, NSRect(x: 0, y: named.maxY + 2, width: wide, height: fit(host, in: wide).height))]
  }

  /// The two on one line, in a card with no room for more.
  @nonobjc private final func placeLowName(in wide: CGFloat, under top: CGFloat) -> [Placed] {
    let went = host.isHidden ? .zero : fit(host, in: wide * hostPart), gap = host.isHidden ? 0 : 8.0
    let size = cutName(titleLow, lines: 1, in: wide - went.width - gap)
    let named = (view: title as NSView, box: NSRect(origin: NSPoint(x: 0, y: top), size: size))
    if host.isHidden { return [named] }
    let base = top + title.firstBaselineOffsetFromTop - host.firstBaselineOffsetFromTop
    return [named, (host, NSRect(origin: NSPoint(x: size.width + gap, y: base), size: went))]
  }

  /// Its name cut to these lines, and how large it is then.
  @nonobjc private final func cutName(_ points: CGFloat, lines: Int, in wide: CGFloat) -> NSSize {
    let font = MVPaneFont(points, .semibold)
    if title.font != font { (title.font, gauge.font) = (font, font) }
    let (said, breaks) = cut.cut(name, font, lines: lines, in: wide) { said, breaks in
      (gauge.lineBreakMode, gauge.stringValue) = (breaks, said)
      return fit(gauge, in: wide).height
    }
    if title.lineBreakMode != breaks { title.lineBreakMode = breaks }
    if title.stringValue != said { title.stringValue = said }
    return fit(title, in: wide)
  }

  /// How large words are, wrapped at a width.
  private final func fit(_ field: NSTextField, in wide: CGFloat) -> NSSize {
    field.preferredMaxLayoutWidth = min(max(wide, 1), 10000)
    let size = field.intrinsicContentSize
    return NSSize(width: min(ceil(size.width), max(wide, 1)), height: ceil(size.height))
  }

  override open func layout() {
    super.layout()
    for (view, box) in place(bounds.width).parts { view.frame = view.frame(forAlignmentRect: box) }
  }

  var said: String {
    let noted = note.isHidden ? "" : note.stringValue
    return [status.stringValue, facts.stringValue, name, host.stringValue, why.stringValue, noted, came.stringValue]
      .filter { !$0.isEmpty }.joined(separator: " | ")
  }
}

extension MVNetworkHead: NSMenuItemValidation {
  public func validateMenuItem(_ item: NSMenuItem) -> Bool {
    if MVNetworkMarkChosen(item.identifier?.rawValue) != nil {
      MVNetworkMarkState(item, entry["mark"] as? [AnyHashable: Any])
      return item.identifier.flatMap { whyOff?($0.rawValue) } == nil
    }
    let why = item.identifier.flatMap { whyOff?($0.rawValue) }, isValid = MVNetworkDeedValid(item, why, real)
    if deeds.isKept, item.identifier?.rawValue == "networkPin" { item.title = deeds.title("networkPin") }
    return isValid
  }
}
