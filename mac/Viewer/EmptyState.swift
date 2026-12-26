// What stands where there is nothing to show: in the Network window before a capture, as its first request is waited
// for and where one did not start; in a pane as what it shows is first read, or where it cannot be; and in both where
// a search finds nothing. One look for all of them: a mark, a title, a sentence, and one button.
import AppKit

/// How it is drawn in a window and in a pane: how wide its words run at most, its mark, and the room under the mark and
/// the words.
private struct EmptyLook {
  let widest, mark, underMark, underWords: Double
  let title, words: MVStyle

  static let window = EmptyLook(widest: 360, mark: 28, underMark: 12, underWords: 16, title: .hero, words: .body)
  static let pane = EmptyLook(widest: 240, mark: 22, underMark: 8, underWords: 12, title: .strong, words: .callout)
}

/// Under the title, and between what is offered.
private let underTitle = 4.0, between = 10.0
/// Where its middle stands in the room: at the half, words read as too low.
private let height = 0.9
private let leastOver = 24.0, leastUnder = 12.0

@objc @implementation extension MVEmptyState {
  let title: NSTextField
  let words: NSTextField
  @nonobjc private final let look: EmptyLook
  private final let picture: MVInk
  private final let wheel: NSProgressIndicator
  private final let more: MVFoldButton
  private final let about: NSTextField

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
      picture.isHidden = newValue
      turnWheel()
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

  func room() -> NSView {
    let room = NSView()
    room.setContentHuggingPriority(NSLayoutConstraint.Priority(1), for: .vertical)
    translatesAutoresizingMaskIntoConstraints = false
    room.addSubview(self)
    let middle = NSLayoutConstraint(
      item: self, attribute: .centerY, relatedBy: .equal, toItem: room, attribute: .centerY, multiplier: height,
      constant: 0)
    middle.priority = .defaultLow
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
