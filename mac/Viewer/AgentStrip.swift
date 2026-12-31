// The agent on a device, at the device's foot: who it is, what it did last, and what a person may do about it. Stands
// as wide whatever it says, so that no button moves under the pointer as the agent's calls go by.
import AppKit

private let high = 48.0, foot = 10.0, widest = 520.0, leastWords = 104.0, gap = 8.0
/// As far from the ends as from above and below.
private let inset = 10.0
/// How long it stands past an agent's last call: gone between two of its turns, the device changed its size each time.
private let stays = 600.0
/// How long a button that took another's place takes no press, in milliseconds.
private let settles = 500.0

/// Who over what, which it draws itself, and on two lines what a person is asked for; a click opens all the agent did.
private final class AgentWords: MVBarButton, MVFitsWords {
  private(set) var who = ""
  /// All it has to say under who, then the same in fewer words, to the least: the first that fits its width stands.
  private var ways = [""]
  var what: String {
    isAsking ? ways[0] : ways.first { wide($0, fonts.what) <= bounds.width } ?? ways.last ?? ""
  }
  /// What is asked of a person, said whole on as many lines as there may be.
  private var isAsking = false
  private let low = 32.0
  private var lines = 1 {
    didSet { if lines != oldValue { invalidateIntrinsicContentSize() } }
  }
  /// Which of the two are the window's own words, and not an agent's name or its call: those are never cut.
  private var own = (who: false, what: false)
  private let fonts = (who: NSFont.systemFont(ofSize: 13, weight: .semibold), what: NSFont.systemFont(ofSize: 12))

  func say(_ who: String, _ ways: [String], own: (who: Bool, what: Bool)) {
    say(who, ways, own: own, tip: ways[0], isAsking: false)
  }

  /// `reason`, asked of a person until `until`.
  func ask(_ who: String, _ reason: String, until: String?) {
    let tip = [reason, until].compactMap(\.self).joined(separator: "\n")
    say(who, [reason], own: (false, false), tip: tip, isAsking: true)
  }

  private func say(_ who: String, _ ways: [String], own: (who: Bool, what: Bool), tip: String, isAsking: Bool) {
    if (who, ways, isAsking) == (self.who, self.ways, self.isAsking), tip == toolTip { return }
    (self.who, self.ways, self.own, self.isAsking) = (who, ways, own, isAsking)
    // whole under the pointer and to a screen reader, whatever stands
    toolTip = tip
    setAccessibilityLabel("\(who), \(tip)")
    needsDisplay = true
  }

  /// How much taller it stands where it is as wide as this: by a second line, for what is asked of a person alone.
  func fit(in width: CGFloat) -> CGFloat {
    lines = isAsking && wide(ways[0], fonts.what) > width ? 2 : 1
    return intrinsicContentSize.height - low
  }

  override var wantsUpdateLayer: Bool { false }
  override var intrinsicContentSize: NSSize {
    NSSize(width: NSView.noIntrinsicMetric, height: low + CGFloat(lines - 1) * MVLineHeight(fonts.what))
  }

  override func draw(_: NSRect) {
    let tall = (MVLineHeight(fonts.who), MVLineHeight(fonts.what) * CGFloat(lines))
    let top = (bounds.height - tall.0 - tall.1) / 2
    write(who, fonts.who, MVInkColor(), NSRect(x: 0, y: top, width: bounds.width, height: tall.0))
    write(what, fonts.what, MVQuietColor(), NSRect(x: 0, y: top + tall.0, width: bounds.width, height: tall.1))
  }

  private func write(_ words: String, _ font: NSFont, _ ink: NSColor, _ box: NSRect) {
    let style = NSMutableParagraphStyle()
    // in its middle, where an element's long words stand: what was done to them is said at the end in Turkish
    style.lineBreakMode = isAsking && font == fonts.what ? .byWordWrapping : .byTruncatingMiddle
    (words as NSString).draw(
      with: box, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine],
      attributes: [.font: font, .foregroundColor: ink, .paragraphStyle: style])
  }

  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 6, yRadius: 6).fill() }
  override var focusRingMaskBounds: NSRect { bounds }

  var shownWords: String { "\(who)\n\(what)" }
  /// As wide as it is with who it speaks of whole.
  var named: CGFloat { wide(who, fonts.who) }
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

/// What the agent asks of the person: who asks, for what, and until when.
private struct Asked: Equatable {
  let id: String, reason: String, client: String?, until: String?

  init?(_ told: Told) {
    guard let id = told.words("id") else { return nil }
    self.id = id
    // an agent's own words, begun as a sentence
    reason = told.words("text").map(MVSentence) ?? MVWord("A person is needed")
    client = told.words("client")
    until = told.number("until").map {
      let at = Date(timeIntervalSince1970: $0 / 1000)
      return MVFormat("Waits until %@", [DateFormatter.localizedString(from: at, dateStyle: .none, timeStyle: .short)])
    }
  }
}

@objc @implementation extension MVAgentStrip {
  var onMove: (() -> Void)?
  var onOpen: (() -> Void)?
  var taken: Bool { isTaken }
  var room: Double { isHidden ? 0 : fitted() + foot }
  var title: String { words.who }
  var line: String { words.what }
  var field: NSTextField? { why.field ?? note.field }

  private final var isTaken = false, isHere = false
  private final var client = ""
  /// Where its app is on this Mac, for its icon.
  private final var app: String?
  private final var names: [String: String] = [:]
  @nonobjc private final var last: ActivityCall?
  @nonobjc private final var left: Left?
  @nonobjc private final var asked: Asked?
  /// When its buttons last changed for what is asked, in milliseconds.
  private final var swapped = 0.0
  /// Runs while the agent is away and not yet forgotten.
  private final var going: Timer?
  @nonobjc private final let card = AgentCard(), tile = AgentTile(), words = AgentWords()
  private lazy final var drop = MVSymbolButton(
    named: "agentNoteDrop", symbol: "xmark.circle.fill", size: 14, label: "Delete Note", target: self,
    action: #selector(dropNote))
  private lazy final var say = MVPlaceButton("Leave Note…", "agentTell", self, #selector(tell(_:)))
  /// The same where its words would take the room of who is there and what it did.
  private lazy final var sayMark = MVSymbolButton(
    named: "agentTellMark", symbol: MVControlSymbol("tellAgent"), size: 15, label: "Leave Note…", target: self,
    action: #selector(tell(_:)))
  private lazy final var take = MVPlaceButton("Take Over", "agentTake", self, #selector(pressed(_:)))
  private lazy final var back = MVPlacePrimary("Hand Back", "agentBack", self, #selector(pressed(_:)))
  private lazy final var cannot = MVPlaceButton("I Can't…", "cannot", self, #selector(pressed(_:)))
  private lazy final var done = MVPlacePrimary("I'm Done", "done", self, #selector(pressed(_:)))
  @nonobjc private lazy final var note = AgentNote(
    .init(
      name: "agentNote", about: "The agent reads it with its next call on this device.", place: "What should it do?",
      label: "Note for the agent", isEmptySent: false)
  ) { [weak self] text in
    if let self { MVEmitFrom(self, ["op": "control", "name": "tellAgent", "text": text]) }
  }
  @nonobjc private lazy final var why = AgentNote(
    .init(
      name: "agentWhy", about: "Why not? The agent reads this.", place: "Optional", label: "Why you cannot",
      isEmptySent: true)
  ) { [weak self] text in self?.answer(["op": "done", "cannot": text]) }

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
    say.toolTip = MVWord("The agent reads it with its next call on this device.")
    take.toolTip = MVWord("What the agent does here waits until you hand the device back")
    back.toolTip = MVWord("The agent reads the screen again, then goes on")
    done.keyEquivalent = "\r"
    drop.paint("xmark.circle.fill", color: MVQuietColor())
    let row = NSStackView(views: [tile, words, drop, say, sayMark, take, back, cannot, done])
    row.spacing = gap
    row.setCustomSpacing(inset, after: tile)
    row.edgeInsets = NSEdgeInsets(top: 0, left: inset, bottom: 0, right: inset)
    // where the stage is narrower than all of it, the menu still has this one
    row.setVisibilityPriority(.detachOnlyIfNecessary, for: sayMark)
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
    let had = room, named = client.isEmpty ? MVWord("An AI client") : client
    if let asked {
      let asks = asked.client ?? named
      words.ask(MVFormat("%@ needs you", [asks]), asked.reason, until: asked.until)
      (tile.who, card.ring) = (.needed, MVOrange())
    } else {
      let (ways, isOwn) = saying()
      words.say(isTaken ? MVWord("You have the device") : named, ways, own: (isTaken || client.isEmpty, isOwn))
      tile.who = isTaken ? .person : .agent(name: named, app: app, isHere: isHere)
      card.ring = isTaken ? MVAccent() : isHere ? MVAgent() : nil
    }
    let isAsked = asked != nil
    // what is asked has the room of the note's two buttons, and takes a word back itself
    drop.isHidden = isAsked || left?.isRead != false
    (take.isHidden, back.isHidden) = (isAsked || isTaken, isAsked || !isTaken)
    (cannot.isHidden, done.isHidden) = (!isAsked, !isAsked)
    isHidden = !(isAsked || isHere || isTaken || left != nil || going != nil)
    if room != had { onMove?() }
  }

  private final var wide: Double { max(min(widest, (superview?.bounds.width ?? 0) - 2 * foot), 0) }

  /// Made to fit the stage as wide as it is now, and how tall it then stands: a line taller where what is asked needs
  /// one. Its tile makes way for who asks and for what, where there is no room for both.
  private final func fitted() -> Double {
    (say.isHidden, sayMark.isHidden) = (asked != nil || wide < widest, asked != nil || wide >= widest)
    let free = wide - 2 * inset - cannot.fittingSize.width - done.fittingSize.width - 2 * gap
    let beside = free - AgentTile.side - inset
    tile.isHidden = asked != nil && beside < words.named
    return high + words.fit(in: tile.isHidden ? free : beside)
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
    let wide = wide
    let middle = device.isEmpty ? stage.bounds.midX : device.midX
    let left = max(foot, min(stage.bounds.width - foot - wide, (middle - wide / 2).rounded()))
    frame = NSRect(x: left, y: foot, width: wide, height: fitted())
  }

  // MARK: - What a person does

  func turn(_: Any?) { MVEmitFrom(self, ["op": "control", "name": isTaken ? "handBack" : "takeOver"]) }

  private func opened() { onOpen?() }

  private func dropNote() {
    if let left { MVEmitFrom(self, ["op": "control", "name": "untellAgent", "note": left.id]) }
  }

  func tell(_: Any?) {
    guard let stage = superview else { return }
    note.ask(at: say.isHidden ? sayMark : say, in: stage, foot: foot)
  }

  // MARK: - What the agent asks of the person

  func showAsked(_ message: [AnyHashable: Any]?) {
    let told = message.flatMap { Asked(Told($0)) }
    if told == asked { return }
    (asked, swapped) = (told, MVNowMs())
    why.close()
    show()
    if let told { MVAnnounce("\(words.who): \(told.reason)") }
  }

  func finish() { answer(["op": "done"]) }

  private final func answer(_ said: [String: Any]) {
    guard let asked else { return }
    MVEmitFrom(self, said.merging(["id": asked.id]) { said, _ in said })
    // gone at once, and not when the parent has heard: what was pressed is not to be pressed again
    showAsked(nil)
  }

  private func pressed(_ button: NSButton) {
    // it may have come where another stood: a press meant for that one, or the second of a double click, is none of its
    if MVNowMs() - swapped < settles { return }
    switch button {
    case done: finish()
    case cannot: why.ask(at: cannot, in: superview ?? self, foot: foot)
    default: turn(button)
    }
  }
}
