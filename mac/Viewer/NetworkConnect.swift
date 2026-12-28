// The page that connects an iPhone to appdyno's proxy over Wi-Fi: a code for its camera on one side, and on the other
// what a person does on the phone, in the words its own Settings have. A step is ticked as the phone is seen to have
// done it: its first request says that its proxy is set, the code's scan that it is paired, and the first request read
// whole that it trusts the certificate, which is the last thing there is to do.
import AppKit

/// The page's column at its widest, and the least it stands in two columns at.
private let widest = 780.0, twoColumns = 660.0
private let edge = 32.0, between = 40.0
/// What an agent is asked, as a person says it.
private let agentPrompt = "Connect my iPhone to the proxy."

/// What the page scrolls: at least as high as its room, with the column in its middle.
private final class PhoneRoom: NSView {
  override var isFlipped: Bool { true }
}

@objc @implementation extension MVPhonePage {
  var deviceName = "" { didSet { if deviceName != oldValue { say() } } }
  var stands: Bool { isShown }
  var listens: Bool { flag("on") == true }
  var paired: Bool { listens && name("paired") != nil }
  var reachable: Bool { !addresses.isEmpty }
  var fault: String? { name("fault") }
  var byAgent: Bool { !listens && name("by") != nil }
  var picture: NSImage? { plate.shows == .code ? plate.code.image : nil }
  var made: UInt { begun }
  var qrMs: Double { took }

  private final let ask: (String, [AnyHashable: Any]?) -> Void
  private final var told: [AnyHashable: Any] = [:]
  /// Requests of the phone came, and one was read whole; and a person asked for the page after that.
  private final var hears = false, reads = false, asked = false
  /// The last request heard of, in which capture, and which that was as the phone was paired: those are not its own.
  /// A capture's first is number 0.
  @nonobjc private final var latest = (since: 0.0, id: -1), before = (since: 0.0, id: -1)
  /// It stands; and the code drawn last, for how many pixels a point, how many were begun, and what the last took.
  private final var isShown = false
  private final var drawn = "", drawnAt = 0.0, begun: UInt = 0, took = 0.0
  private final var stepLines: [String] = []
  private final var tick: Timer?
  private final let title = MVContentText("", .hero)
  private final let words = MVParagraph("", .body), wrong = MVParagraph("", .callout)
  private final let list = MVPlaceButton("Show Requests", "networkPhoneList", NSNull(), #selector(pressed))
  private final let off = MVPlaceButton("Cancel", "networkPhoneOff", NSNull(), #selector(pressed))
  private final let fresh = MVPlaceButton("New Code", "networkPhoneFresh", NSNull(), #selector(pressed))
  private final let unpair = MVPlaceButton("Unpair", "networkPhoneUnpair", NSNull(), #selector(pressed))
  @nonobjc private final let plate: PhonePlate
  private final let state = MVParagraph("", .callout), left = MVText("", .callout)
  private final let addressMenu = FlushChoice()
  @nonobjc private final let server: PhoneValue
  @nonobjc private final let port = PhoneValue("Port", "networkPhoneCopyPort", copy: "Copy Port")
  private final let stepper: MVStepper = MVNewStepper()
  private final let values: NSStackView
  private final let parts = NSStackView(), scroll = NSScrollView()
  private final let agent = MVParagraph("", .callout)

  init(ask: @escaping (String, [AnyHashable: Any]?) -> Void) {
    self.ask = ask
    plate = PhonePlate(fresh: fresh)
    server = PhoneValue("Server", "networkPhoneCopyServer", copy: "Copy Server", choice: addressMenu)
    values = NSStackView(views: [server, port, NSView()])
    super.init(frame: .zero)
    identifier = NSUserInterfaceItemIdentifier("networkPhone")
    for button in [list, off, fresh, unpair] { button.target = self }
    dress()
    setContentHuggingPriority(.init(1), for: .vertical)
    setContentCompressionResistancePriority(.init(1), for: .vertical)
    place()
    say()
  }

  @available(*, unavailable)
  override init(frame _: NSRect) { fatalError("made with what it asks") }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  private final func dress() {
    for field in [title, words, wrong, state, left, agent] { MVHoldContent(field) }
    for field in [words, state, left] { field.textColor = MVQuietColor() }
    wrong.textColor = MVOrange()
    left.font = .monospacedDigitSystemFont(ofSize: 12, weight: .regular)
    addressMenu.identifier = NSUserInterfaceItemIdentifier("networkPhoneServer")
    addressMenu.setAccessibilityLabel(MVWord("Another address of this Mac"))
    addressMenu.toolTip = MVWord("Another address of this Mac")
    addressMenu.isBordered = false
    addressMenu.target = self
    addressMenu.action = #selector(addressChosen)
    values.spacing = 10
    agent.attributedStringValue = agentLine()
  }

  /// The agent's line, what a person says to it in the main ink.
  private final func agentLine() -> NSAttributedString {
    let quote = "“\(MVWord(agentPrompt))”", font = agent.font ?? .systemFont(ofSize: 12)
    let line = NSMutableAttributedString(
      string: MVFormat("Or ask your AI agent: %@ It asks you first, then does these steps.", [quote]),
      attributes: [.font: font, .foregroundColor: MVQuietColor()])
    let at = (line.string as NSString).range(of: quote)
    if at.location != NSNotFound { line.addAttribute(.foregroundColor, value: MVInkColor(), range: at) }
    return line
  }

  private final func place() {
    let head = MVPlaceRow(title, [list, off])
    let waits = MVPlaceRow(state, [left])
    let side = MVPlaceColumn([plate, waits, NSStackView(views: [unpair])], 12)
    side.widthAnchor.constraint(equalToConstant: PhonePlate.side).isActive = true
    parts.setViews([side, stepper], in: .leading)
    parts.alignment = .top
    parts.distribution = .fill
    parts.spacing = between
    let spark = MVInk(symbol: "sparkles", color: MVAgent(), size: 14)
    let ends = NSStackView(views: [spark, agent])
    ends.spacing = 10
    agent.setContentHuggingPriority(.init(1), for: .horizontal)
    let column = MVPlaceColumn([head, words, wrong, parts, MVSeparator(), ends], 6)
    column.setCustomSpacing(26, after: words)
    column.setCustomSpacing(26, after: wrong)
    column.setCustomSpacing(18, after: parts)
    column.setCustomSpacing(14, after: column.arrangedSubviews[4])
    hold(column)
  }

  /// In the middle of a room as high as the page, which scrolls where the page is lower than its column.
  private final func hold(_ column: NSStackView) {
    let room = PhoneRoom()
    scroll.drawsBackground = false
    scroll.hasVerticalScroller = true
    scroll.autohidesScrollers = true
    scroll.documentView = room
    room.addSubview(column)
    for view in [room, column] { view.translatesAutoresizingMaskIntoConstraints = false }
    MVPinEdges(scroll, self)
    let clip = scroll.contentView
    let middle = column.centerYAnchor.constraint(equalTo: room.centerYAnchor, constant: -edge / 2)
    middle.priority = .defaultLow
    let wide = column.widthAnchor.constraint(equalToConstant: widest)
    wide.priority = .defaultHigh
    let least = room.heightAnchor.constraint(equalTo: clip.heightAnchor)
    least.priority = .defaultLow
    NSLayoutConstraint.activate([
      room.topAnchor.constraint(equalTo: clip.topAnchor), room.leadingAnchor.constraint(equalTo: clip.leadingAnchor),
      room.widthAnchor.constraint(equalTo: clip.widthAnchor),
      room.heightAnchor.constraint(greaterThanOrEqualTo: clip.heightAnchor), least,
      column.centerXAnchor.constraint(equalTo: room.centerXAnchor), middle, wide,
      column.widthAnchor.constraint(lessThanOrEqualTo: room.widthAnchor, constant: -2 * edge),
      column.topAnchor.constraint(greaterThanOrEqualTo: room.topAnchor, constant: edge),
      room.bottomAnchor.constraint(greaterThanOrEqualTo: column.bottomAnchor, constant: edge)
    ])
  }

  /// Side by side where both have the room, else the code over the steps.
  override open func setFrameSize(_ size: NSSize) {
    super.setFrameSize(size)
    let way: NSUserInterfaceLayoutOrientation = size.width - 2 * edge >= twoColumns ? .horizontal : .vertical
    if way == parts.orientation { return }
    parts.orientation = way
    parts.alignment = way == .horizontal ? .top : .leading
    parts.spacing = way == .horizontal ? between : 20
  }

  /// A view put in a stack after it is made is held to its width only as weakly as what is in it pulls.
  override open func viewDidMoveToSuperview() {
    super.viewDidMoveToSuperview()
    if let column = superview as? NSStackView {
      widthAnchor.constraint(equalTo: column.widthAnchor).isActive = true
    }
  }

  // MARK: - What it is told

  private final func flag(_ key: String) -> Bool? { (told[key] as? NSNumber)?.boolValue }
  private final func name(_ key: String) -> String? { (told[key] as? String).flatMap { $0.isEmpty ? nil : $0 } }
  private final var addresses: [String] { told["addresses"] as? [String] ?? [] }
  /// The code's address, while the code is good.
  private final var url: String? { secondsLeft == 0 ? nil : name("url") }
  /// How long the code is good for, where the parent says till when.
  private final var secondsLeft: Int? {
    guard let until = told["until"] as? NSNumber else { return nil }
    return max(0, Int((until.doubleValue / 1000 - MVNow().timeIntervalSince1970).rounded(.up)))
  }

  func show(_ phone: [AnyHashable: Any]) {
    let was = (on: listens, paired: name("paired"))
    told = phone
    if !listens || name("paired") != was.paired { (hears, reads, before) = (false, false, latest) }
    if !listens {
      (isShown, asked) = (false, false)
    } else if !was.on || (was.paired != nil && !paired) {
      isShown = !trusts
    }
    if let url { draw(url) }
    say()
  }

  /// The phone trusts the certificate: seen by a request read whole, or by who set the phone up.
  var trusts: Bool { reads || flag("trusted") == true }

  @objc(heard:since:) func heard(_ entries: [Any], since: Date?) -> Bool {
    let own = entries.compactMap { $0 as? NSDictionary }, id = { (entry: NSDictionary) in entry["id"] as? Int ?? -1 }
    latest = (since?.timeIntervalSince1970 ?? 0, own.map(id).max() ?? -1)
    if !paired || reads { return false }
    let trusted = trusts, after = before.since == latest.since ? before.id : -1, its = own.filter { id($0) > after }
    let whole = its.contains {
      $0["method"] as? String != "CONNECT" && ($0["url"] as? String)?.hasPrefix("https:") == true
    }
    if its.isEmpty || (hears && !whole) { return false }
    (hears, reads) = (true, whole)
    let ends = stands && !asked && !trusted && trusts
    if ends { isShown = false }
    say()
    return ends
  }

  func open() {
    (isShown, asked) = (listens, listens)
    say()
  }

  func leave() {
    (isShown, asked) = (false, false)
    say()
  }

  // MARK: - What it says

  var steps: [String] {
    let done = [hears || flag("proxied") == true || trusts, paired, flag("installed") == true || trusts, trusts]
    let now = done.firstIndex(of: false)
    return done.enumerated().map { $1 ? "done" : $0 == now ? "now" : "later" }
  }

  private final func say() {
    let device = deviceName.isEmpty ? "iPhone" : deviceName, trusts = trusts
    title.stringValue = MVFormat(trusts ? "%@ connected" : "Connect %@", [device])
    title.toolTip = title.stringValue
    words.stringValue = MVWord(
      trusts ? "Its requests come here over Wi-Fi, HTTPS read whole."
        : "Do this once on the iPhone, on the same Wi-Fi as this Mac.")
    let moved = flag("moved") == true
    wrong.stringValue =
      fault.map { MVSentence($0) }
      ?? (moved ? MVWord("The port the iPhone was set to was taken: set its proxy to this one.") : "")
    wrong.isHidden = wrong.stringValue.isEmpty
    server.text = name("address") ?? ""
    port.text = (told["port"] as? NSNumber)?.stringValue ?? ""
    offerAddresses()
    sayPlate()
    saySteps()
    list.isHidden = !paired
    off.title = MVWord(paired ? "Turn Off…" : "Cancel")
    unpair.superview?.isHidden = !paired
    keepTime()
  }

  private final func offerAddresses() {
    addressMenu.isHidden = addresses.count < 2
    server.isChosen = !addressMenu.isHidden
    if addressMenu.itemTitles != addresses {
      addressMenu.removeAllItems()
      addressMenu.offer(addresses)
    }
    if let address = name("address") { addressMenu.selectItem(withTitle: address) }
  }

  private final func sayPlate() {
    plate.shows = paired ? .paired : url == nil ? .spent : .code
    plate.code.toolTip = url
    fresh.isHidden = paired
    plate.say(MVWord(paired ? "Paired" : "This code has expired"), paired ? name("paired") ?? "" : "")
    if !paired {
      state.stringValue = url == nil ? "" : MVWord("Waiting for the iPhone")
    } else if trusts {
      state.stringValue = ""
    } else if steps[0] == "done" {
      state.stringValue = MVWord("Its requests come through. Install and trust the certificate to read HTTPS too.")
    } else {
      state.stringValue = MVWord("None of its requests came yet. Check step 1, and that you tapped Save.")
    }
    state.superview?.isHidden = state.stringValue.isEmpty
    sayLeft()
  }

  private final func sayLeft() {
    let seconds = !paired && url != nil ? secondsLeft : nil
    left.stringValue = seconds.map { String(format: "%d:%02d", $0 / 60, $0 % 60) } ?? ""
    left.isHidden = seconds == nil
    left.setAccessibilityLabel(left.isHidden ? nil : MVFormat("The code is good for %@", [left.stringValue]))
  }

  private final func saySteps() {
    let profile = name("profile") ?? "appdyno", root = name("ca") ?? "appdyno"
    let about = [
      ("Set the Wi-Fi proxy", MVWord("Settings › Wi-Fi › ⓘ › Configure Proxy › Manual, then Save")),
      ("Scan the code", MVWord("Open it with the Camera, then tap Allow in Safari")),
      ("Install the profile", MVFormat("Settings › General › VPN & Device Management › %@ › Install", [profile])),
      ("Trust the certificate", MVFormat("Settings › General › About › Certificate Trust Settings: turn on %@", [root]))
    ]
    let states = steps
    stepLines = about.flatMap { [MVWord($0.0), $0.1] }
    stepper.showItems(
      about.enumerated().map { at, step in
        let item: [String: Any] = ["title": step.0, "detail": step.1, "state": states[at]]
        return at == 0 ? item.merging(["below": values]) { $1 } : item
      })
  }

  var said: String {
    let lines = [title, words, wrong, state, left].map(\.stringValue) + [server.text, port.text] + stepLines
    return lines.filter { !$0.isEmpty }.joined(separator: "\n")
  }

  // MARK: - The code

  /// Made once for each code, off the main thread.
  /// The code, for the screen the page is on: one drawn for another stands till this one is.
  private final func draw(_ url: String) {
    let scale = window?.backingScaleFactor ?? 2
    if url == drawn && scale == drawnAt { return }
    if url != drawn { plate.code.image = nil }
    (drawn, drawnAt) = (url, scale)
    begun += 1
    let points = PhonePlate.inside
    Task.detached(priority: .userInitiated) { [weak self] in
      let began = CFAbsoluteTimeGetCurrent(), made = PhoneCode.image(url, points: points, scale: scale)
      let took = (CFAbsoluteTimeGetCurrent() - began) * 1000
      await self?.drew(made?.code, side: made?.side ?? 0, of: url, at: scale, in: took)
    }
  }

  private final func drew(_ code: CGImage?, side: Double, of url: String, at scale: Double, in ms: Double) {
    guard url == drawn, scale == drawnAt else { return }
    took = ms
    plate.code.image = code.map {
      // a bitmap, which says its own pixels: an image of a CGImage says the main screen's
      let made = NSImage(size: NSSize(width: side, height: side)), rep = NSBitmapImageRep(cgImage: $0)
      rep.size = made.size
      made.addRepresentation(rep)
      return made
    }
  }

  /// The time left ticks while a person sees the page and a code is good.
  private final func keepTime() {
    let ticks = stands && window != nil && !paired && url != nil && MVSeen(self)
    if ticks == (tick != nil) { return }
    tick?.invalidate()
    tick = !ticks ? nil
      : .scheduledTimer(timeInterval: 1, target: self, selector: #selector(ticked), userInfo: nil, repeats: true)
  }

  private func ticked(_: Timer) {
    if url == nil || !MVSeen(self) { say() } else { sayLeft() }
  }

  override open func viewDidChangeBackingProperties() {
    super.viewDidChangeBackingProperties()
    if let url, window != nil { draw(url) }
  }

  override open func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    if let url, window != nil { draw(url) }
    keepTime()
  }

  // MARK: - What a person asks

  private func addressChosen(_: Any?) {
    if let address = addressMenu.titleOfSelectedItem { ask("on", ["address": address]) }
  }

  private func pressed(_ button: NSButton) {
    let acts = [list: "list", off: "off", fresh: "fresh", unpair: "unpair"]
    if let act = acts[button] { ask(act, nil) }
  }
}
