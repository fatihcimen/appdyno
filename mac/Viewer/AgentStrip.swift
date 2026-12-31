// The agent on a device, at the device's foot: who it is, what it did last, and what a person may do about it. Stands
// as wide whatever it says, so that no button moves under the pointer as the agent's calls go by.
import AppKit

private let high = 48.0, foot = 10.0, widest = 440.0, leastWords = 104.0
/// How long it stands past an agent's last call: gone between two of its turns, the device changed its size each time.
private let stays = 600.0
/// As many characters as the parent keeps of a word for the agent.
private let mostSaid = 1000
private let fieldWide = 268.0

/// Who over what, on two lines it draws itself; a click opens all the agent did.
private final class AgentWords: MVBarButton, MVFitsWords {
  private(set) var who = ""
  /// All it has to say under who, then the same in fewer words, to the least: the first that fits its width stands.
  private var ways = [""]
  var what: String { ways.first { wide($0, fonts.what) <= bounds.width } ?? ways.last ?? "" }
  /// Which of the two are the window's own words, and not an agent's name or its call: those are never cut.
  private var own = (who: false, what: false)
  private let fonts = (who: NSFont.systemFont(ofSize: 13, weight: .semibold), what: NSFont.systemFont(ofSize: 12))

  func say(_ who: String, _ ways: [String], own: (who: Bool, what: Bool)) {
    if (who, ways) == (self.who, self.ways) { return }
    (self.who, self.ways, self.own) = (who, ways, own)
    // whole under the pointer and to a screen reader, whatever stands
    toolTip = ways.first
    setAccessibilityLabel("\(who), \(ways.first ?? "")")
    needsDisplay = true
  }

  override var wantsUpdateLayer: Bool { false }
  override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: 32) }

  override func draw(_: NSRect) {
    let tall = (MVLineHeight(fonts.who), MVLineHeight(fonts.what)), top = (bounds.height - tall.0 - tall.1) / 2
    write(who, fonts.who, MVInkColor(), NSRect(x: 0, y: top, width: bounds.width, height: tall.0))
    write(what, fonts.what, MVQuietColor(), NSRect(x: 0, y: top + tall.0, width: bounds.width, height: tall.1))
  }

  private func write(_ words: String, _ font: NSFont, _ ink: NSColor, _ box: NSRect) {
    let style = NSMutableParagraphStyle()
    // in its middle, where an element's long words stand: what was done to them is said at the end in Turkish
    style.lineBreakMode = .byTruncatingMiddle
    (words as NSString).draw(in: box, withAttributes: [.font: font, .foregroundColor: ink, .paragraphStyle: style])
  }

  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 7, yRadius: 7).fill() }
  override var focusRingMaskBounds: NSRect { bounds }

  var shownWords: String { "\(who)\n\(what)" }
  private func wide(_ words: String, _ font: NSFont) -> CGFloat {
    ceil((words as NSString).size(withAttributes: [.font: font]).width)
  }
  var needs: CGFloat {
    max(own.who ? wide(who, fonts.who) : 0, own.what ? wide(what, fonts.what) : 0)
  }
  var cut: Bool { needs > bounds.width }
}

/// A word a person left for the agent.
private struct Left {
  let id: String, text: String, isRead: Bool, reader: String

  init?(_ told: Told) {
    guard let id = told.words("id"), let text = told.words("text") else { return nil }
    (self.id, self.text, isRead, reader) = (id, text, told.number("read") != nil, told.words("by") ?? "")
  }
}

@objc @implementation extension MVAgentStrip {
  var onMove: (() -> Void)?
  var onOpen: (() -> Void)?
  var taken: Bool { isTaken }
  var room: Double { isHidden ? 0 : high + foot }
  var title: String { words.who }
  var line: String { words.what }
  var field: NSTextField? { asking?.isShown == true ? typed : nil }

  private final var isTaken = false, isHere = false
  private final var client = ""
  /// Where its app is on this Mac, for its icon.
  private final var app: String?
  private final var names: [String: String] = [:]
  @nonobjc private final var last: ActivityCall?
  @nonobjc private final var left: Left?
  /// Runs while the agent is away and not yet forgotten.
  private final var going: Timer?
  @nonobjc private final let card = AgentCard(), tile = AgentTile(), words = AgentWords()
  private lazy final var drop = MVSymbolButton(
    named: "agentNoteDrop", symbol: "xmark.circle.fill", size: 14, label: "Delete Note", target: self,
    action: #selector(dropNote))
  private lazy final var say = MVSymbolButton(
    named: "agentTell", symbol: MVControlSymbol("tellAgent"), size: 15, label: "Tell the Agent…", target: self,
    action: #selector(tell(_:)))
  private lazy final var take = MVPlaceButton("Take Over", "agentTake", self, #selector(turn(_:)))
  private lazy final var back = MVPlacePrimary("Hand Back", "agentBack", self, #selector(turn(_:)))
  private final var asking: NSPopover?
  private final var typed: NSTextField?
  private final var send: NSButton?

  override init(frame: NSRect) {
    super.init(frame: frame)
    identifier = .init("agentStrip")
    isHidden = true
    setAccessibilityElement(true)
    setAccessibilityRole(.group)
    setAccessibilityLabel(MVWord("Agent on this device"))
    words.identifier = .init("agentWords")
    words.isBordered = false
    words.title = ""
    (words.target, words.action) = (self, #selector(opened))
    words.setContentHuggingPriority(.init(1), for: .horizontal)
    words.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    let least = words.widthAnchor.constraint(greaterThanOrEqualToConstant: leastWords)
    least.priority = .init(950)
    least.isActive = true
    take.toolTip = MVWord("What the agent does here waits until you hand the device back")
    back.toolTip = MVWord("The agent reads the screen again, then goes on")
    drop.paint("xmark.circle.fill", color: MVQuietColor())
    // as far from the ends as from above and below
    let inset = (high - AgentTile.side) / 2
    let row = NSStackView(views: [tile, words, drop, say, take, back])
    row.spacing = 8
    row.setCustomSpacing(inset, after: tile)
    row.edgeInsets = NSEdgeInsets(top: 0, left: inset, bottom: 0, right: inset)
    // where the stage is narrower than all of it, the menu still has this one
    row.setVisibilityPriority(.detachOnlyIfNecessary, for: say)
    MVPinEdges(row, card)
    MVPinEdges(card, self)
    show()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  // MARK: - What the parent tells

  func setHere(_ here: Bool, client: String?, app: String?) {
    if here { (self.client, self.app) = (client ?? "", app) }
    if here == isHere, !here { return }
    isHere = here
    going?.invalidate()
    going = here ? nil : forgets()
    show()
  }

  private final func forgets() -> Timer {
    let end = Timer(timeInterval: stays, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.forget() }
    }
    end.tolerance = 5
    RunLoop.main.add(end, forMode: .common)
    return end
  }

  func forget() {
    going?.invalidate()
    going = nil
    if isHere { return }
    (client, app, last) = ("", nil, nil)
    show()
  }

  func showCalls(_ message: [AnyHashable: Any]) {
    guard let told = Told(message).list("calls").lastObject else { return }
    var call = ActivityCall(Told(told))
    call.name(names)
    last = call
    show()
  }

  func showApps(_ message: [AnyHashable: Any]) { names = appNames(message) }

  func showTaken(_ message: [AnyHashable: Any]) {
    let told = Told(message).flag("on") == true
    if told == isTaken { return }
    isTaken = told
    show()
    MVAnnounce(MVWord(told ? "You have the device" : "Handed back"))
  }

  func showNotes(_ message: [AnyHashable: Any]) {
    let all = Told(message).list("notes").compactMap { Left(Told($0)) }
    let wasRead = left?.isRead == true ? left?.id : nil
    // one that waits is still to be deleted, and says so before one that was read
    left = all.last { !$0.isRead } ?? all.last
    show()
    if let left, left.isRead, left.id != wasRead {
      MVAnnounce(MVFormat("Read by %@", [left.reader.isEmpty ? MVWord("An AI client") : left.reader]))
    }
  }

  // MARK: - What it says

  private final func show() {
    let named = client.isEmpty ? MVWord("An AI client") : client
    let (ways, isOwn) = saying()
    words.say(isTaken ? MVWord("You have the device") : named, ways, own: (isTaken || client.isEmpty, isOwn))
    tile.who = isTaken ? .person : .agent(name: named, app: app, isHere: isHere)
    card.ring = isTaken ? MVAccent() : isHere ? MVAgent() : nil
    drop.isHidden = left?.isRead != false
    (take.isHidden, back.isHidden) = (isTaken, !isTaken)
    let stands = isHere || isTaken || left != nil || going != nil
    if stands != isHidden { return }
    isHidden = !stands
    onMove?()
  }

  /// Its second line, from all of it to its least, and whether that is the window's own words: a word left for the
  /// agent first, as a person waits to see it read; then who waits for the device; then what the agent did last, or
  /// could not do and why, and when.
  private final func saying() -> ([String], Bool) {
    if let left {
      return ([MVFormat(left.isRead ? "Read: “%@”" : "Reads with its next call: “%@”", [left.text])], false)
    }
    if isTaken, client.isEmpty { return ([MVWord("Agents wait meanwhile")], true) }
    if isTaken { return ([MVFormat("%@ waits meanwhile", [client])], false) }
    guard let last else { return ([MVWord("Working on this device")], true) }
    return (last.oneLine, false)
  }

  @objc(sitUnder:) func sitUnder(_ device: NSRect) {
    guard let stage = superview else { return }
    let wide = max(min(widest, stage.bounds.width - 2 * foot), 0)
    let middle = device.isEmpty ? stage.bounds.midX : device.midX
    let left = max(foot, min(stage.bounds.width - foot - wide, (middle - wide / 2).rounded()))
    frame = NSRect(x: left, y: foot, width: wide, height: high)
  }

  // MARK: - What a person does

  func turn(_: Any?) { MVEmitFrom(self, ["op": "control", "name": isTaken ? "handBack" : "takeOver"]) }

  private func opened() { onOpen?() }

  private func dropNote() {
    if let left { MVEmitFrom(self, ["op": "control", "name": "untellAgent", "note": left.id]) }
  }

  func tell(_: Any?) {
    guard let stage = superview else { return }
    let asking = asking ?? made()
    self.asking = asking
    typed?.stringValue = ""
    send?.isEnabled = false
    let isAway = say.isHiddenOrHasHiddenAncestor || say.window == nil
    let from = isAway ? NSRect(x: stage.bounds.midX, y: foot, width: 1, height: 1) : say.bounds
    asking.show(relativeTo: from, of: isAway ? stage : say, preferredEdge: isAway ? .maxY : .minY)
    typed?.window?.makeFirstResponder(typed)
  }

  private final func made() -> NSPopover {
    let field = MVSendField("agentNote", "What should it do?", "Note for the agent", self, #selector(sent))
    field.delegate = self
    let button = MVPlacePrimary("Send", "agentNoteSend", self, #selector(sent))
    button.keyEquivalent = "\r"
    (typed, send) = (field, button)
    let about = MVPaneNote("The agent reads it with its next call on this device.")
    about.preferredMaxLayoutWidth = fieldWide - 28
    let column = MVPlaceColumn([about, MVFieldPlate(field, nil), MVPlaceRow(NSView(), [button])], 10)
    let holder = NSViewController()
    holder.view = MVInsetIn(NSView(), column, NSEdgeInsets(top: 14, left: 14, bottom: 14, right: 14))
    holder.preferredContentSize = NSSize(width: fieldWide, height: holder.view.fittingSize.height)
    let popover = NSPopover()
    popover.behavior = .transient
    popover.contentViewController = holder
    return popover
  }

  private func sent() {
    let text = typed?.stringValue.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    if text.isEmpty { return }
    MVEmitFrom(self, ["op": "control", "name": "tellAgent", "text": text])
    typed?.stringValue = ""
    asking?.close()
  }
}

extension MVAgentStrip: NSTextFieldDelegate {
  public func controlTextDidChange(_: Notification) {
    guard let typed else { return }
    if typed.stringValue.count > mostSaid { typed.stringValue = String(typed.stringValue.prefix(mostSaid)) }
    send?.isEnabled = !typed.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
  }
}
