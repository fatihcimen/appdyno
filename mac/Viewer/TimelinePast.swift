// A screen the device showed, over its picture, with the moment it was of and the way back.
import AppKit

private let inset = 12.0, mostWide = 420.0, ringSide = 34.0
/// The least room its words are said in beside the button; where there is less they stand over it.
private let leastWords = 96.0

@objc @implementation extension MVPastScreen {
  var onLive: (() -> Void)?
  var says: String { [words, when].map(\.stringValue).joined(separator: " · ") }
  var screen: NSImage? { shown }
  var offers: Bool { back.fittingSize.width + 2 * inset <= bounds.width }

  @nonobjc private final let card = FloatCard("pastCard")
  private final let words = MVText("", .strong), when = MVText("", .callout), picture = CALayer(), ring = CALayer()
  private lazy final var back = MVPlacePrimary("Back to Live", "pastLive", self, #selector(goLive))
  private final var touched: NSPoint?
  private final var shown: NSImage?

  override init(frame: NSRect) {
    super.init(frame: frame)
    identifier = .init("pastScreen")
    wantsLayer = true
    picture.contentsGravity = .resizeAspect
    picture.backgroundColor = .black
    ring.borderWidth = 3
    ring.cornerRadius = ringSide / 2
    layer?.addSublayer(picture)
    layer?.addSublayer(ring)
    layer?.masksToBounds = true
    words.identifier = .init("pastWords")
    when.identifier = .init("pastWhen")
    for label in [words, when] {
      label.lineBreakMode = .byTruncatingTail
      // an app's own words and a request's path, cut where the screen is narrow and whole under the pointer
      (label as? MVLabel)?.content = true
    }
    when.textColor = MVQuietColor()
    for view in [card, words, when, back] { addSubview(view) }
    autoresizingMask = [.width, .height]
    isHidden = true
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  @objc(show:title:detail:touched:) func show(_ screen: NSImage?, title: String, detail: String, touched: NSValue?) {
    shown = screen
    self.touched = touched?.pointValue
    words.stringValue = title
    when.stringValue = detail
    for label in [words, when] { label.toolTip = says }
    isHidden = screen == nil
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    picture.contents = screen?.cgImage(forProposedRect: nil, context: nil, hints: nil)
    CATransaction.commit()
    setAccessibilityLabel(MVFormat("Past screen: %@", [says]))
    needsLayout = true
  }

  private func goLive() { onLive?() }

  // a click where no device is touches none: it has the device back, as the button does
  // and a window behind another takes the first one, as the device's own picture does
  override open func acceptsFirstMouse(for _: NSEvent?) -> Bool { true }
  override open func mouseDown(with _: NSEvent) { goLive() }
  override open func rightMouseDown(with _: NSEvent) { goLive() }
  override open func scrollWheel(with _: NSEvent) {}
  override open func magnify(with _: NSEvent) {}
  override open func resetCursorRects() { addCursorRect(bounds, cursor: .arrow) }
  override open func isAccessibilityElement() -> Bool { false }

  override open func layout() {
    super.layout()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    layer?.cornerRadius = superview?.layer?.cornerRadius ?? 0
    picture.frame = bounds
    ring.isHidden = touched == nil
    if let touched {
      let at = NSPoint(x: touched.x * bounds.width, y: (1 - touched.y) * bounds.height)
      ring.frame = NSRect(x: at.x - ringSide / 2, y: at.y - ringSide / 2, width: ringSide, height: ringSide)
      ring.borderColor = MVColorIn(self, MVAccent()).cgColor
      ring.backgroundColor = MVColorIn(self, MVAccent().withAlphaComponent(0.2)).cgColor
    }
    CATransaction.commit()
    for view in [card, words, when, back] { view.isHidden = !offers }
    if offers { layChip() }
  }

  private final func layChip() {
    let button = back.fittingSize, title = words.fittingSize, detail = when.fittingSize, pad = inset / 1.5
    let free = min(bounds.width - 2 * inset, mostWide), said = max(title.width, detail.width)
    let isBeside = min(said, leastWords) + button.width + 2 * inset + pad <= free
    // over the button, its words have all the chip's width, where that holds any
    let hasWords = isBeside || free - 2 * inset >= leastWords
    let needs = isBeside ? said + button.width + pad : max(said, button.width)
    let wide = min(needs + 2 * inset, free)
    let high = isBeside ? 48 : button.height + 2 * pad + (hasWords ? title.height + detail.height + pad / 2 : 0)
    card.frame = NSRect(x: ((bounds.width - wide) / 2).rounded(), y: inset * 1.5, width: wide, height: high.rounded())
    let box = card.frame
    let stands =
      isBeside
      ? NSPoint(x: box.maxX - pad - button.width, y: box.midY - button.height / 2)
      : NSPoint(x: box.midX - button.width / 2, y: box.minY + pad)
    back.frame = NSRect(origin: stands, size: button)
    let left = box.minX + (isBeside ? inset : pad / 2), right = isBeside ? back.frame.minX - pad : box.maxX - pad / 2
    let foot = isBeside ? (box.midY - (title.height + detail.height) / 2).rounded() : back.frame.maxY + pad / 2
    when.frame = NSRect(x: left, y: foot, width: max(right - left, 0), height: detail.height)
    words.frame = NSRect(x: left, y: foot + detail.height, width: when.frame.width, height: title.height)
    for label in [words, when] {
      label.isHidden = !hasWords
      label.alignment = isBeside ? .natural : .center
    }
  }
}
