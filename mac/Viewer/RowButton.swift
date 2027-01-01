// The rows of a page that are one button each. The press is the row's own: its words are fields it lays out and no hit
// ever reaches, and the plate under the pointer is the one every button of the app has.
import AppKit

private let markSize = 16.0, markWide = 20.0, wordsAt = 32.0, chevronSize = 11.0
private let tall = 11.0, foldTall = 10.0, underFold = 10.0, foldWords = 20.0, apart = 12.0, underTitle = 1.0
/// A plate reaches this far past the row's words, on both sides.
private let past = 8.0, round = 6.0, pressed = 0.08

@objc @implementation extension MVRowButton {
  var onPress: (() -> Void)?
  var tells = "" {
    didSet { if tells != oldValue { tell() } }
  }
  var open = false {
    didSet { if open != oldValue { turn() } }
  }
  var says = "" {
    didSet { if says != oldValue { tell() } }
  }
  @nonobjc private final let folds: Bool
  @nonobjc private final let named: String
  @nonobjc private final let about = MVText("", .sub)
  @nonobjc private final var titled: NSTextField?
  @nonobjc private final let telling = MVText("", .sub)
  @nonobjc private final let chevron: MVInk

  init(name: String, symbol: String, title: String, says: String) {
    folds = false
    named = title
    self.says = says
    chevron = MVInk(symbol: "chevron.right", color: MVQuietColor(), size: chevronSize)
    super.init(frame: .zero)
    dress(name)
    let mark = MVInk(symbol: symbol, color: MVAccent(), size: markSize)
    let text = MVPlaceColumn([MVParagraph(title, .strong), MVParagraph(says, .callout)], underTitle)
    (text.arrangedSubviews.last as? NSTextField)?.textColor = MVQuietColor()
    lay(mark, text, wordsAt, tall)
    NSLayoutConstraint.activate([
      mark.leadingAnchor.constraint(equalTo: leadingAnchor),
      mark.widthAnchor.constraint(equalToConstant: markWide),
      text.trailingAnchor.constraint(equalTo: telling.leadingAnchor, constant: -apart),
      telling.trailingAnchor.constraint(equalTo: chevron.leadingAnchor, constant: -apart / 2),
      chevron.trailingAnchor.constraint(equalTo: trailingAnchor)
    ])
  }

  init(fold name: String, title: String, says: String) {
    folds = true
    named = title
    self.says = says
    chevron = MVInk(symbol: "chevron.right", color: MVQuietColor(), size: chevronSize)
    super.init(frame: .zero)
    dress(name)
    about.lineBreakMode = .byTruncatingTail
    about.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    let words = MVText(title, .body)
    titled = words
    let text = NSStackView(views: [words, about])
    text.spacing = apart
    text.alignment = .firstBaseline
    lay(chevron, text, foldWords, foldTall)
    NSLayoutConstraint.activate([
      chevron.leadingAnchor.constraint(equalTo: leadingAnchor),
      text.trailingAnchor.constraint(lessThanOrEqualTo: telling.leadingAnchor, constant: -apart),
      telling.trailingAnchor.constraint(equalTo: trailingAnchor)
    ])
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  @nonobjc private final func dress(_ name: String) {
    identifier = NSUserInterfaceItemIdentifier(name)
    setButtonType(.momentaryChange)
    isBordered = false
    title = ""
    wantsLayer = true
    answersPointer = true
    target = self
    action = #selector(wasPressed)
    telling.setContentCompressionResistancePriority(.required, for: .horizontal)
    telling.setContentHuggingPriority(.required, for: .horizontal)
    chevron.setContentHuggingPriority(.required, for: .horizontal)
    tell()
  }

  /// Every part on the row's middle, `text` from `from` and as far as the caller says, the row as tall as it.
  @nonobjc private final func lay(_ first: NSView, _ text: NSView, _ from: Double, _ over: Double) {
    let parts: [NSView] = folds ? [first, text, telling] : [first, text, telling, chevron]
    for part in parts {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
      part.centerYAnchor.constraint(equalTo: centerYAnchor).isActive = true
    }
    NSLayoutConstraint.activate([
      text.leadingAnchor.constraint(equalTo: leadingAnchor, constant: from),
      text.topAnchor.constraint(equalTo: topAnchor, constant: over)
    ])
  }

  @nonobjc private final func tell() {
    telling.stringValue = MVWord(tells)
    telling.isHidden = tells.isEmpty
    about.stringValue = MVWord(says)
    setAccessibilityLabel([named, says, tells].filter { !$0.isEmpty }.map(MVWord).joined(separator: ", "))
  }

  @nonobjc private final func turn() {
    // what it holds, in a few words, stands under it whole now
    about.isHidden = folds && open
    // the one that is open is what a person reads now
    titled?.font = MVText("", open ? .strong : .body).font
    chevron.paint(open ? "chevron.down" : "chevron.right", color: MVQuietColor())
    NSAccessibility.post(element: self, notification: .valueChanged)
  }

  private func wasPressed() {
    if folds { open.toggle() }
    onPress?()
  }

  /// The words are the button's: a press on them is a press on it.
  override public func hitTest(_ point: NSPoint) -> NSView? { super.hitTest(point) == nil ? nil : self }

  override public var intrinsicContentSize: NSSize {
    NSSize(width: NSView.noIntrinsicMetric, height: NSView.noIntrinsicMetric)
  }
  override public var pointerPlate: NSRect { bounds.insetBy(dx: -past, dy: 0) }
  override public var focusRingMaskBounds: NSRect { pointerPlate }
  override public func drawFocusRingMask() {
    NSBezierPath(roundedRect: pointerPlate, xRadius: round, yRadius: round).fill()
  }

  /// Its words and marks are its subviews': what it draws itself is that it is pressed.
  override public func draw(_: NSRect) {
    if !isHighlighted { return }
    MVInkColor().withAlphaComponent(pressed).setFill()
    NSBezierPath(roundedRect: bounds, xRadius: round, yRadius: round).fill()
  }

  override public func accessibilityRole() -> NSAccessibility.Role? { folds ? .disclosureTriangle : .button }
  override public func isAccessibilityExpanded() -> Bool { open }
  /// Only a fold says it is open or closed: a row that goes to a page was heard as “collapsed”.
  override public func isAccessibilitySelectorAllowed(_ selector: Selector) -> Bool {
    (folds || selector != #selector(isAccessibilityExpanded)) && super.isAccessibilitySelectorAllowed(selector)
  }

  func over(_ under: NSView) -> NSStackView {
    let kept = MVInsetIn(NSView(), under, NSEdgeInsets(top: 0, left: foldWords, bottom: underFold, right: 0))
    kept.isHidden = !open
    onPress = { [weak self, weak kept] in kept?.isHidden = self?.open != true }
    return MVPlaceColumn([self, kept], 0)
  }
}
