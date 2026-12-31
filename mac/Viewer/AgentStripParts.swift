// What the strip at a device's foot is made of: the card it stands on, and the tile that says who is there.
import AppKit

/// What floats over the stage has a body: a ground of its own, an edge in the colour of the ring round the device's
/// screen, and a shadow. No glass: that takes the colour of the plain stage behind it, and left loose words there.
final class AgentCard: NSView {
  private static let round = 14.0, edgeWide = 1.5, edgeAlpha = 0.55
  /// The ring's colour, where there is one.
  var ring: NSColor? {
    didSet { if ring != oldValue { needsDisplay = true } }
  }

  override init(frame: NSRect) {
    super.init(frame: frame)
    identifier = .init("agentCard")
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

/// Who the strip speaks of: an agent by the icon of its client's app, or by its name's first letter where that app is
/// not on this Mac; or the person who has the device, or is needed there.
final class AgentTile: NSView {
  enum Who: Equatable {
    /// `isHere`: it is at work now, and its letter stands on its colour.
    case agent(name: String, app: String?, isHere: Bool)
    case person
    /// A person is needed: a hand.
    case needed
  }

  static let side = 28.0
  private static let round = 0.28, symbolPart = 0.56, letterPart = 0.46
  /// An app's icon stands in its picture with a margin, which a tile has none of: 824 of 1,024 points are the icon's.
  private static let margin = (1024.0 / 824 - 1) / 2

  var who = Who.person {
    didSet {
      if who == oldValue { return }
      if case .agent(_, let app?, _) = who, app != file {
        (file, icon) = (app, NSWorkspace.shared.icon(forFile: app))
      }
      needsDisplay = true
    }
  }
  /// The icon read last, and of which app.
  private var file = "", icon: NSImage?

  init(side: Double = AgentTile.side) {
    super.init(frame: .zero)
    identifier = .init("agentTile")
    widthAnchor.constraint(equalToConstant: side).isActive = true
    heightAnchor.constraint(equalToConstant: side).isActive = true
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// For a test: the app whose icon stands, the letter, `person` or `needed`.
  @objc var shows: String {
    switch who {
    case let .agent(name, app, _): app ?? Self.letter(of: name)
    case .person: "person"
    case .needed: "needed"
    }
  }

  private static func letter(of name: String) -> String {
    name.first { $0.isLetter || $0.isNumber }?.uppercased() ?? ""
  }

  override func draw(_: NSRect) {
    let round = bounds.width * Self.round
    NSBezierPath(roundedRect: bounds, xRadius: round, yRadius: round).addClip()
    let isDark = MVIsDark(effectiveAppearance)
    switch who {
    case .agent(_, .some, _):
      icon?.draw(in: bounds.insetBy(dx: -bounds.width * Self.margin, dy: -bounds.height * Self.margin))
    case let .agent(name, nil, isHere):
      (isHere ? MVAgent() : MVRule(isDark ? 0.14 : 0.1)).setFill()
      bounds.fill()
      // the agent's colour is a light one in the dark look, where white on it reads at 2:1
      write(Self.letter(of: name), isHere ? (isDark ? MVGroundColor() : .white) : MVQuietColor())
    case .person: mark(.yours, MVAccent(), isDark)
    case .needed: mark(.you, MVMarkAmber(), isDark)
    }
  }

  /// The symbol the toolbar's capsule has for it, on its colour.
  private func mark(_ tone: MVTone, _ color: NSColor, _ isDark: Bool) {
    color.withAlphaComponent(isDark ? 0.24 : 0.14).setFill()
    bounds.fill()
    if let symbol = MVSymbol(MVToneSymbol(tone), color, bounds.width * Self.symbolPart, .semibold) {
      symbol.draw(in: middle(symbol.size))
    }
  }

  private func write(_ letter: String, _ ink: NSColor) {
    let font = NSFont.systemFont(ofSize: bounds.width * Self.letterPart, weight: .bold)
    let words = NSAttributedString(string: letter, attributes: [.font: font, .foregroundColor: ink])
    words.draw(at: middle(words.size()).origin)
  }

  private func middle(_ size: NSSize) -> NSRect {
    NSRect(x: bounds.midX - size.width / 2, y: bounds.midY - size.height / 2, width: size.width, height: size.height)
  }
}
