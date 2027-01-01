// What stands where there is nothing to show: in the Network window before a capture, as its first request is waited
// for and where one did not start; in a pane as what it shows is first read, or where it cannot be; and in both where
// a search finds nothing. One look for all of them: a mark, a title, a sentence, and one button.
import AppKit

/// How it is drawn in a window and in a pane: how wide its words run at most, its mark, and the room under the mark and
/// the words.
private struct EmptyLook {
  let widest, mark, underMark, underWords: Double
  let title, words: MVStyle
  var isPane: Bool { title == .strong }

  static let window = EmptyLook(widest: 360, mark: 28, underMark: 12, underWords: 16, title: .hero, words: .body)
  static let pane = EmptyLook(widest: 240, mark: 28, underMark: 12, underWords: 16, title: .strong, words: .callout)
}

/// Under the title, and between what is offered.
private let underTitle = 4.0, between = 10.0
/// The sizes of a pane's words, before the text size chosen.
private let titleSize = 13.0, wordsSize = 12.0
/// Where its middle stands in the room, of the room's height: at the half, words read as too low.
private let height = 0.45
private let leastOver = 24.0, leastUnder = 12.0
/// A pane's state stands where every pane's does, and in the middle only of a room lower than this.
private let leastPlaced = 160.0
/// A wait's wheel is seen only past this, so that a quick answer never flashes one; and how long what appears takes to.
private let wheelAfter = 0.3, comesIn = 0.18

@objc @implementation extension MVEmptyState {
  let title: NSTextField
  let words: NSTextField
  @nonobjc private final let look: EmptyLook
  private final let picture: MVInk
  private final let wheel: NSProgressIndicator
  private final let more: MVFoldButton
  private final let about: NSTextField
  /// The room has no height for its mark.
  @nonobjc private final var isShort = false
  /// Its middle in its room, or its title at the height every pane of the Inspector has it.
  @nonobjc private final var middle: NSLayoutConstraint?
  @nonobjc private final var line: NSLayoutConstraint?

  init(name: String, symbol: String, acts: [NSView], inPane: Bool) {
    look = inPane ? .pane : .window
    title = MVWrappedText("", look.title)
    words = MVWrappedText("", look.words)
    picture = MVInk(symbol: symbol, color: MVQuietColor(), size: look.mark)
    wheel = NSProgressIndicator()
    more = MVFoldButton.foldNamed(name + "More", target: NSNull(), action: #selector(turnMore))
    about = MVWrappedText("", .callout)
    super.init(frame: .zero)
    identifier = NSUserInterfaceItemIdentifier(name)
    dress(name)
    for part in [picture, wheel, title, words] + acts + [more, about] { addArrangedSubview(part) }
    setCustomSpacing(look.underMark, after: picture)
    setCustomSpacing(look.underMark, after: wheel)
    setCustomSpacing(look.underWords, after: words)
    more.target = self
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  private final func dress(_ name: String) {
    orientation = .vertical
    alignment = .centerX
    spacing = between
    for (field, part) in [(title, "Title"), (words, "Words"), (about, "Detail")] {
      field.identifier = NSUserInterfaceItemIdentifier(name + part)
      field.maximumNumberOfLines = 0
      field.alignment = field == about ? .natural : .center
      MVWrapsAtItsWidth(field, look.widest)
      MVHoldContent(field)
      field.widthAnchor.constraint(lessThanOrEqualToConstant: look.widest).isActive = true
    }
    words.textColor = MVQuietColor()
    about.textColor = MVQuietColor()
    about.isHidden = true
    wheel.identifier = NSUserInterfaceItemIdentifier(name + "Waits")
    wheel.style = .spinning
    wheel.controlSize = .small
    wheel.isHidden = true
    wheel.setAccessibilityTitleUIElement(title)
    // its words are part of it: a person presses them as they do the mark beside them
    more.title = MVWord("What it captures")
    more.alternateTitle = more.title
    more.font = .systemFont(ofSize: 12)
    more.imagePosition = .imageLeading
    more.imageHugsTitle = true
    more.setAccessibilityLabel(more.title)
    more.isHidden = true
  }

  func mark(_ symbol: String, color: NSColor) {
    picture.paint(symbol, color: color)
  }

  var waits: Bool {
    get { !wheel.isHidden }
    set {
      if newValue == waits { return }
      wheel.isHidden = !newValue
      picture.isHidden = newValue || isShort
      holdWheel()
      turnWheel()
    }
  }

  /// The wheel's place is its own from the first, and the wheel comes into it a moment later; at once for a person who
  /// asked for less motion.
  private final func holdWheel() {
    guard waits, MVMoves() else { return }
    wheel.alphaValue = 0
    DispatchQueue.main.asyncAfter(deadline: .now() + wheelAfter) { [weak wheel] in
      guard let wheel, wheel.alphaValue == 0 else { return }
      wheel.alphaValue = 1
      if let layer = wheel.layer { MVFade(layer, 0, 1, comesIn) }
    }
  }

  func offer(_ acts: [NSView]) {
    let under = (arrangedSubviews.firstIndex(of: words) ?? 0) + 1
    for (place, act) in acts.enumerated() { insertArrangedSubview(act, at: under + place) }
  }

  /// It comes into sight as one, where a list or its room was.
  override open var isHidden: Bool {
    didSet {
      if oldValue, !isHidden, window != nil, !isHiddenOrHasHiddenAncestor, let layer { MVFade(layer, 0, 1, comesIn) }
    }
  }

  var detail: String? {
    get { more.isHidden ? nil : about.stringValue }
    set {
      about.stringValue = newValue ?? ""
      more.isHidden = newValue == nil
      about.isHidden = newValue == nil || more.state == .off
    }
  }

  func say(_ title: String, words: String) {
    if self.title.stringValue != title { self.title.stringValue = title }
    if self.words.stringValue != words { self.words.stringValue = words }
    self.words.isHidden = words.isEmpty
    setCustomSpacing(words.isEmpty ? look.underWords : underTitle, after: self.title)
  }

  func sayWhole(_ sentences: String) {
    let first = sentences.range(of: ". "), title = first.map { String(sentences[..<$0.lowerBound]) } ?? sentences
    say(
      title.hasSuffix(".") ? String(title.dropLast()) : title,
      words: first.map { String(sentences[$0.upperBound...]) } ?? "")
  }

  func takeTextSize() {
    title.font = MVPaneFont(titleSize, .semibold)
    words.font = MVPaneFont(wordsSize, .regular)
  }

  /// With its mark where all of it has the height, and without where not; whether that changed.
  fileprivate final func fit(_ high: Double) -> Bool {
    let mark = look.mark + look.underMark, stands = picture.isHidden && wheel.isHidden ? 0 : mark
    let isShort = high > 0 && fittingSize.height - stands + mark + leastOver + leastUnder > high
    if isShort == self.isShort { return false }
    self.isShort = isShort
    picture.isHidden = waits || isShort
    return true
  }

  func room() -> NSView {
    let room = EmptyRoom(self)
    room.setContentHuggingPriority(NSLayoutConstraint.Priority(1), for: .vertical)
    translatesAutoresizingMaskIntoConstraints = false
    room.addSubview(self)
    // a distance, which the room's own height gives as it is laid out: a share of it would ask for a higher room
    let middle = centerYAnchor.constraint(equalTo: room.topAnchor)
    let line = title.topAnchor.constraint(equalTo: room.topAnchor)
    for way in [middle, line] { way.priority = .defaultLow }
    (self.middle, self.line) = (middle, line)
    // in a room too short for all of it the window keeps its size, and what stands last gives way
    let under = room.bottomAnchor.constraint(greaterThanOrEqualTo: bottomAnchor, constant: leastUnder)
    under.priority = NSLayoutConstraint.Priority(NSLayoutConstraint.Priority.windowSizeStayPut.rawValue - 1)
    NSLayoutConstraint.activate([
      centerXAnchor.constraint(equalTo: room.centerXAnchor), middle, under,
      widthAnchor.constraint(lessThanOrEqualTo: room.widthAnchor),
      topAnchor.constraint(greaterThanOrEqualTo: room.topAnchor, constant: leastOver)
    ])
    return room
  }

  /// Its title on the line every pane of the Inspector has it on, whatever stands over the room or under it, or its
  /// middle at its share of the room; whether that moved it.
  fileprivate final func place(in room: NSView) -> Bool {
    guard let line, let middle else { return false }
    let share = height * room.bounds.height, isShared = middle.isActive && abs(middle.constant - share) >= 0.5
    middle.constant = share
    guard look.isPane, let inspector = room.inspector else { return isShared }
    let at = inspector.convert(room.bounds, from: room), high = inspector.bounds.height
    // on a page that scrolls, where it stands at the page's top
    let scrolled = room.enclosingScrollView?.contentView.bounds.minY ?? 0
    let over = (inspector.isFlipped ? at.minY : high - at.maxY) + scrolled
    let half = (title.font.map { $0.ascender - $0.descender } ?? 0) / 2
    let want = inspector.stateLine - over - half, isPlaced = room.bounds.height >= leastPlaced
    if line.isActive == isPlaced, !isPlaced || abs(line.constant - want) < 0.5 { return isShared }
    line.constant = want
    (isPlaced ? middle : line).isActive = false
    (isPlaced ? line : middle).isActive = true
    return true
  }

  /// A wheel no person sees turns for nothing, and one stands still for a person who asked for less motion.
  private final func turnWheel() {
    if waits && window != nil && !isHiddenOrHasHiddenAncestor && MVMoves() {
      wheel.startAnimation(nil)
    } else {
      wheel.stopAnimation(nil)
    }
  }

  override open func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    turnWheel()
  }

  override open func viewDidHide() {
    super.viewDidHide()
    turnWheel()
  }

  override open func viewDidUnhide() {
    super.viewDidUnhide()
    turnWheel()
  }

  private func turnMore(_: Any?) {
    about.isHidden = more.state == .off
  }
}

/// The room a state stands in the middle of.
private final class EmptyRoom: NSView {
  private weak var state: MVEmptyState?

  init(_ state: MVEmptyState) {
    self.state = state
    super.init(frame: .zero)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override func layout() {
    super.layout()
    guard let state else { return }
    let isFitted = state.fit(bounds.height), isMoved = state.place(in: self)
    if isFitted || isMoved { super.layout() }
  }
}

extension NSView {
  /// The Inspector this stands in.
  fileprivate var inspector: MVInspector? {
    sequence(first: self, next: \.superview).lazy.compactMap { $0 as? MVInspector }.first
  }
}

/// Why a page that lays itself out shows nothing, in the middle of the room it would take, wherever that is: made the
/// first time there is something to say.
@MainActor final class PageNone {
  private let mark: String
  private(set) var said = ""
  private var state: MVEmptyState?, room: NSView?

  init(_ mark: String) {
    self.mark = mark
  }

  func say(_ said: String, waits: Bool = false, on page: NSView) {
    self.said = said
    if !said.isEmpty, state == nil {
      let state = MVEmptyState(name: "networkPageNone", symbol: mark, acts: [], inPane: true), room = state.room()
      state.takeTextSize()
      page.addSubview(room)
      (self.state, self.room) = (state, room)
    }
    // its words before it is shown, and they stay as it goes
    if !said.isEmpty {
      state?.sayWhole(said)
      state?.waits = waits
    }
    room?.isHidden = said.isEmpty
  }

  func stand(in place: NSRect) { room?.frame = place }
  func take() { state?.takeTextSize() }
}
