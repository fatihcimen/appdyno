// The card of what floats over a window's stage: the strip at a device's foot, and a toast.
import AppKit

/// What floats over the stage has a body: a ground of its own, a shadow, and an edge, in the colour of the ring round
/// the device's screen where that says the same. No glass: that takes the colour of the plain stage behind it, and left
/// loose words there.
final class FloatCard: NSView {
  private static let round = 14.0, edgeWide = 1.5, edgeAlpha = 0.55
  /// The ring's colour, where there is one.
  var ring: NSColor? {
    didSet { if ring != oldValue { needsDisplay = true } }
  }

  init(_ name: String) {
    super.init(frame: .zero)
    identifier = .init(name)
    wantsLayer = true
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override var wantsUpdateLayer: Bool { true }

  override func updateLayer() {
    guard let layer else { return }
    let isDark = MVIsDark(effectiveAppearance)
    let edge = MVStrongContrast() ? MVCardEdge() : ring?.withAlphaComponent(Self.edgeAlpha) ?? MVRule(0.12)
    layer.cornerRadius = Self.round
    layer.cornerCurve = .continuous
    layer.backgroundColor = MVFloatColor().cgColor
    layer.borderColor = edge.cgColor
    layer.borderWidth = Self.edgeWide
    // on by itself before macOS 14, and it cuts the shadow away
    layer.masksToBounds = false
    layer.shadowColor = .black
    layer.shadowOpacity = isDark ? 0.45 : 0.14
    layer.shadowRadius = isDark ? 12 : 10
    layer.shadowOffset = CGSize(width: 0, height: isDark ? -8 : -6)
  }

  /// Its shape told, a moving picture beside it has the shadow measured from its layers at no frame.
  override func layout() {
    super.layout()
    layer?.shadowPath = CGPath(
      roundedRect: bounds, cornerWidth: Self.round, cornerHeight: Self.round, transform: nil)
  }
}
