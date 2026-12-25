// What stands in the middle of the Network window where no list does: before a capture, as its first request is
// waited for, where one did not start, and where nothing a person looks for is in the list. One look for all of them:
// a mark, a title, a sentence, and one button.
import AppKit

private let widest = 360.0, markSize = 28.0
/// Under the mark, the title and the words, and between what is offered.
private let underMark = 12.0, underTitle = 4.0, underWords = 16.0, between = 10.0
/// Where its middle stands in the room: at the half, words read as too low.
private let height = 0.9
private let leastOver = 24.0, leastUnder = 12.0

@objc @implementation extension MVNetworkRoomView {
  let title: NSTextField
  let words: NSTextField
  private final let picture: MVInk
  private final let wheel: NSProgressIndicator
  private final let more: MVFoldButton
  private final let about: NSTextField

  init(name: String, symbol: String, acts: [NSView]) {
    title = MVWrappedText("", .hero)
    words = MVWrappedText("", .body)
    picture = MVInk(symbol: symbol, color: MVQuietColor(), size: markSize)
    wheel = NSProgressIndicator()
    more = MVFoldButton.foldNamed(name + "More", target: NSNull(), action: #selector(turnMore))
    about = MVWrappedText("", .callout)
    super.init(frame: .zero)
    identifier = NSUserInterfaceItemIdentifier(name)
    dress(name)
    for part in [picture, wheel, title, words] + acts + [more, about] { addArrangedSubview(part) }
    setCustomSpacing(underMark, after: picture)
    setCustomSpacing(underMark, after: wheel)
    setCustomSpacing(underWords, after: words)
    more.target = self
    widthAnchor.constraint(lessThanOrEqualToConstant: widest).isActive = true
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
      MVWrapsAtItsWidth(field, widest)
      MVHoldContent(field)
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
    setCustomSpacing(words.isEmpty ? underWords : underTitle, after: self.title)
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

  /// A wheel no person sees turns for nothing.
  private final func turnWheel() {
    if waits && window != nil && !isHiddenOrHasHiddenAncestor {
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
