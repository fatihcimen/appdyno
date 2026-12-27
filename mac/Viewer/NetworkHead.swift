// The head of a request's card in the Network window: how it ended, in a chip where that is worth one, with its method,
// how long it took and its size; its address; the reason whole where it failed; what was done on the device right
// before it; and what is done with it most, a button each, over More, which has every deed by name and key as the
// menu bar and a row's menu have them. In a low card the buttons stand at the end of the first line, and in a narrow
// one they are their marks alone.
import AppKit

private let apart = 6.0, chipSide = 6.0, chipHigh = 20.0, wordsFrom = 480.0, lowCard = 360.0
/// The least a low card leaves how the request ended, beside the deeds on its line: two lines of its words.
private let endsLeast = 110.0

/// How a request ended, in the words and the colours of its card.
struct Ended {
  /// A mark, where it did not simply go well.
  let mark: String?
  let words: String
  /// The colour of the mark and the words where it is worth a chip: a failure, a pause, a mock.
  let hue: NSColor?
  /// What was done to it and what is wrong in it, each in its colour; then its method, its time and its size, which
  /// have none, but a method that writes.
  let facts: [(words: String, ink: NSColor?)]
  /// Why it failed, or why a rule could not do its part, whole.
  let why: String

  private static let writes = ["POST", "PUT", "PATCH", "DELETE"]

  init(_ entry: [AnyHashable: Any]) {
    let row = MVNetworkRow(entry, 0), how = entry["how"] as? String ?? ""
    let isFlying = (entry["inFlight"] as? NSNumber)?.boolValue ?? false, isPaused = MVNetworkPaused(entry)
    let status = (entry["status"] as? NSNumber)?.intValue ?? 0, error = entry["error"] as? String ?? ""
    let done = isFlying || isPaused ? "" : MVNetworkFigures(["how": how, "to": entry["to"] ?? ""])
    mark = row.symbol
    hue = MVNetworkStatusHue(entry)
    var facts: [(String, NSColor?)] = []
    if isFlying || isPaused {
      words = MVNetworkFigures(entry)
    } else if let code = row.code {
      words = "\(code) \(Self.meaning(status))"
      if !done.isEmpty { facts.append((done, how == "lost" ? MVOrange() : row.tint)) }
    } else {
      words = done.isEmpty ? MVWord(error.isEmpty ? "No answer" : "Failed") : done
    }
    let short = isPaused ? nil : MVNetworkAside(["how": how, "error": error, "code": entry["code"] ?? 0])
    if let short, short != error { facts.append((short, MVMarkRed())) }
    let isBroken = (entry["graphqlErrors"] as? NSNumber)?.boolValue ?? false
    if isBroken { facts.append((MVWord("GraphQL errors"), MVMarkRed())) }
    let method = (entry["method"] as? String ?? "GET").uppercased()
    facts.append((method, Self.writes.contains(method) ? MVNetworkMethodInk(method) : nil))
    let took = (entry["ms"] as? NSNumber)?.doubleValue ?? 0, bytes = (entry["bytes"] as? NSNumber)?.doubleValue ?? 0
    if took > 0, !isFlying { facts.append((MVNetworkTook(took), nil)) }
    if bytes > 0 { facts.append((MVNetworkSize(bytes), nil)) }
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

/// An address as a person reads one: its host and its path in ink, what is always there and what it asks quiet.
func addressInks(_ address: String) -> NSAttributedString {
  let set = NSMutableParagraphStyle(), text = address as NSString
  // at any letter: an address has few places to break, and a line broken at each left half of one empty
  set.lineBreakMode = .byCharWrapping
  let font = MVPaneMono(12, .regular)
  let inks = NSMutableAttributedString(
    string: address, attributes: [.font: font, .foregroundColor: MVInkColor(), .paragraphStyle: set])
  let scheme = text.range(of: "://"), asks = text.range(of: "?")
  if scheme.location != NSNotFound {
    let quiet = NSRange(location: 0, length: NSMaxRange(scheme))
    inks.addAttribute(.foregroundColor, value: MVQuietColor(), range: quiet)
  }
  if asks.location != NSNotFound {
    let quiet = NSRange(location: asks.location, length: text.length - asks.location)
    inks.addAttribute(.foregroundColor, value: MVQuietColor(), range: quiet)
  }
  return inks
}

/// The ground of a status that is worth a chip: its hue, faint, and a line round it where more contrast is asked for.
final class ChipGround: NSView {
  var hue: NSColor? { didSet { needsDisplay = true } }

  override func draw(_: NSRect) {
    guard let hue else { return }
    let box = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 4, yRadius: 4)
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
  private final let address = MVContentText("", .sub)
  private final let why = MVContentText("", .callout)
  /// What was done on the device right before it.
  private final let came = MVContentText("", .sub)
  private lazy final var deeds = DeedRow(target: self, deed: #selector(deedPressed), chosen: #selector(deedChosen))
  private final var entry: [AnyHashable: Any] = [:]
  private final var isLow = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    let names = ["networkStatus", "networkFacts", "networkAddress", "networkWhy", "networkCame"]
    for (field, name) in zip([status, facts, address, why, came], names) {
      field.identifier = NSUserInterfaceItemIdentifier(name)
      field.isSelectable = true
      field.cell?.wraps = true
      field.lineBreakMode = .byWordWrapping
      field.maximumNumberOfLines = 0
    }
    address.lineBreakMode = .byCharWrapping
    address.cell?.truncatesLastVisibleLine = true
    address.maximumNumberOfLines = 2
    // its colours stay as a person selects in it, and what they copy is the letters alone
    address.allowsEditingTextAttributes = true
    mark.setAccessibilityElement(false)
    ground.identifier = NSUserInterfaceItemIdentifier("networkChip")
    for part in [ground, mark, status, facts, address, why, came, deeds] { addSubview(part) }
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
    let said = NSMutableAttributedString()
    let quiet: [NSAttributedString.Key: Any] = [.font: MVPaneDigits(11, .regular), .foregroundColor: MVQuietColor()]
    for fact in ended.facts {
      if said.length > 0 { said.append(NSAttributedString(string: " · ", attributes: quiet)) }
      let look: [NSAttributedString.Key: Any] = [
        .font: MVPaneDigits(11, fact.ink == nil ? .regular : .medium), .foregroundColor: fact.ink ?? MVQuietColor()
      ]
      said.append(NSAttributedString(string: fact.words, attributes: look))
    }
    facts.attributedStringValue = said
    let url = entry["url"] as? String ?? ""
    address.attributedStringValue = addressInks(url)
    address.toolTip = "#\(entry["id"] ?? "") \(url)"
    why.font = MVPaneFont(12, .regular)
    why.stringValue = ended.why
    why.isHidden = ended.why.isEmpty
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

  /// More shows the keys the menu bar takes, and takes none: a pull-down is asked for a key before the menu bar is, and
  /// took ⌘Return from the draft under it, which sent the request as it was.
  override open func performKeyEquivalent(with _: NSEvent) -> Bool { false }

  func showLive(_ live: Bool, why: String?) {
    let said = why ?? MVWord("You can still search. Copying, mocking and saving require an active capture.")
    deeds.more.toolTip = live ? nil : said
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

  /// Each part where it stands at a width, and how high they are together.
  private final func place(_ width: CGFloat) -> (high: CGFloat, parts: [(NSView, NSRect)]) {
    let scale = MVPaneTextScale(), wide = max(width, 1)
    let free = wide - deeds.wholeWidth - 2 * apart
    deeds.isBrief = width < wordsFrom || isLow && free < endsLeast * scale
    let does = deeds.intrinsicContentSize, line = max(chipHigh * scale, isLow ? does.height : 0)
    let room = isLow ? max(wide - does.width - 2 * apart, 1) : wide
    var parts: [(NSView, NSRect)] = [], left = ground.hue == nil ? 0 : chipSide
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
    var down = max(line, top + ends.height)
    // beside the status where they fit whole, on its own base line; else on a line of their own
    let whole = fit(facts, in: .greatestFiniteMagnitude)
    if left + 8 + whole.width <= room {
      let base = top + status.firstBaselineOffsetFromTop - facts.firstBaselineOffsetFromTop
      parts.append((facts, NSRect(origin: NSPoint(x: left + 8, y: base), size: whole)))
    } else {
      let size = fit(facts, in: room)
      parts.append((facts, NSRect(origin: NSPoint(x: 0, y: down + 2), size: size)))
      down += 2 + size.height
    }
    if isLow { parts.append((deeds, NSRect(x: wide - does.width, y: 0, width: does.width, height: does.height))) }
    for field in [address, why, came] where !field.isHidden {
      parts.append((field, NSRect(x: 0, y: down + apart, width: wide, height: fit(field, in: wide).height)))
      down += apart + fit(field, in: wide).height
    }
    if !isLow {
      parts.append((deeds, NSRect(x: 0, y: down + 8, width: min(does.width, wide), height: does.height)))
      down += 8 + does.height
    }
    return (ceil(down), parts)
  }

  /// How large words are, wrapped at a width.
  private final func fit(_ field: NSTextField, in wide: CGFloat) -> NSSize {
    field.preferredMaxLayoutWidth = min(max(wide, 1), 10000)
    let size = field.intrinsicContentSize
    return NSSize(width: min(ceil(size.width), max(wide, 1)), height: ceil(size.height))
  }

  override open func layout() {
    super.layout()
    for (view, place) in place(bounds.width).parts { view.frame = view.frame(forAlignmentRect: place) }
  }

  var said: String {
    [status, facts, address, why, came].map(\.stringValue).filter { !$0.isEmpty }.joined(separator: " | ")
  }
}

extension MVNetworkHead: NSMenuItemValidation {
  public func validateMenuItem(_ item: NSMenuItem) -> Bool {
    let why = item.identifier.flatMap { whyOff?($0.rawValue) }, isValid = MVNetworkDeedValid(item, why, real)
    if deeds.isKept, item.identifier?.rawValue == "networkPin" { item.title = deeds.title("networkPin") }
    return isValid
  }
}
