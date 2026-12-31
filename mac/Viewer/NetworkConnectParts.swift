// What the page that connects an iPhone is made of: the code on its plate, which says in the code's place what became
// of it, and a thing to type on the phone, large and copied by a click.
import AppKit
import CoreImage

private let plateInset = 16.0, plateRound = 10.0, markSize = 40.0

/// Makes codes off the main thread: a context's first start takes tens of milliseconds, and every code shares one.
enum PhoneCode {
  nonisolated static let context = CIContext(options: nil)

  /// Each module a whole number of the screen's pixels, `scale` a point, so that it is sharp, in as many of `points` as
  /// that fills.
  nonisolated static func image(_ text: String, points: Double, scale: Double) -> (code: CGImage, side: Double)? {
    guard let filter = CIFilter(name: "CIQRCodeGenerator") else { return nil }
    filter.setValue(Data(text.utf8), forKey: "inputMessage")
    filter.setValue("M", forKey: "inputCorrectionLevel")
    guard let code = filter.outputImage, code.extent.width >= 1 else { return nil }
    let pixels = max(1, (points * scale / code.extent.width).rounded(.down))
    let sized = code.transformed(by: CGAffineTransform(scaleX: pixels, y: pixels))
    return context.createCGImage(sized, from: sized.extent).map { ($0, sized.extent.width / scale) }
  }
}

/// The code on its white plate; in its place, once it is spent or has done its work, what became of it.
final class PhonePlate: NSView {
  enum Shows { case code, spent, paired }
  /// Its side, and what the white round the code leaves of it: a camera finds the code by that.
  static let side = 236.0, inside = side - 2 * plateInset
  let code = NSImageView()
  private let mark = MVInk(symbol: "qrcode", color: MVQuietColor(), size: markSize)
  private let title = MVWrappedText("", .strong), name = MVWrappedText("", .callout)
  private let told: NSStackView
  var shows = Shows.code { didSet { if shows != oldValue { stand() } } }

  init(fresh: NSButton) {
    told = NSStackView(views: [mark, title, name, fresh])
    super.init(frame: .zero)
    code.imageScaling = .scaleNone
    code.setAccessibilityLabel(MVWord("QR code that pairs this iPhone"))
    told.orientation = .vertical
    told.spacing = 6
    told.setCustomSpacing(12, after: mark)
    told.setCustomSpacing(14, after: name)
    for said in [title, name] {
      MVHoldContent(said)
      said.alignment = .center
      MVWrapsAtItsWidth(said, PhonePlate.inside)
    }
    name.textColor = MVQuietColor()
    for part in [code, told] {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
      part.centerXAnchor.constraint(equalTo: centerXAnchor).isActive = true
      part.centerYAnchor.constraint(equalTo: centerYAnchor).isActive = true
    }
    NSLayoutConstraint.activate([
      widthAnchor.constraint(equalToConstant: PhonePlate.side),
      heightAnchor.constraint(equalToConstant: PhonePlate.side),
      told.widthAnchor.constraint(lessThanOrEqualToConstant: PhonePlate.inside)
    ])
    stand()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func say(_ title: String, _ name: String) {
    self.title.stringValue = title
    self.name.stringValue = name
    self.name.isHidden = name.isEmpty
  }

  private func stand() {
    code.isHidden = shows != .code
    told.isHidden = shows == .code
    mark.paint(
      shows == .paired ? "checkmark.circle.fill" : "qrcode", color: shows == .paired ? MVGreen() : MVQuietColor())
    needsDisplay = true
  }

  /// White in either look, as a camera needs it; what became of the code stands on the ground of a card.
  override func draw(_: NSRect) {
    let shape = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: plateRound, yRadius: plateRound)
    (shows == .code ? NSColor.white : MVGroupColor()).setFill()
    shape.fill()
    MVRule(shows == .code ? 0.12 : 0.2).setStroke()
    shape.stroke()
  }
}

/// A pop-up with no frame whose words begin where the words over it do, in the ink of a value.
final class FlushChoice: NSPopUpButton {
  override var alignmentRectInsets: NSEdgeInsets { NSEdgeInsets(top: 0, left: 5, bottom: 0, right: 0) }

  func offer(_ titles: [String]) {
    addItems(withTitles: titles)
    for item in itemArray {
      item.attributedTitle = NSAttributedString(
        string: item.title, attributes: [.font: font as Any, .foregroundColor: NSColor.labelColor])
    }
  }
}

/// One thing to type on the phone, large enough to read across a desk, and copied by a click.
final class PhoneValue: NSStackView {
  private let value = MVCodeText("")
  let copy: MVSymbolButton
  var text: String {
    get { value.stringValue }
    set { if value.stringValue != newValue { value.stringValue = newValue } }
  }
  var isChosen = false { didSet { value.isHidden = isChosen } }

  /// `choice` stands in the value's place where there is more than one to choose of.
  init(_ title: String, _ name: String, copy says: String, choice: NSPopUpButton? = nil) {
    copy = MVSymbolButton(
      named: name, symbol: "doc.on.doc", size: 13, label: says, target: NSNull(), action: #selector(copyValue))
    super.init(frame: .zero)
    copy.target = self
    let font = NSFont.monospacedSystemFont(ofSize: 15, weight: .medium)
    value.font = font
    // one line, whole: what is typed on the phone is read at a glance
    value.usesSingleLineMode = true
    value.maximumNumberOfLines = 1
    value.setContentCompressionResistancePriority(.required, for: .horizontal)
    choice?.font = font
    // the least a pointer is sure of, and the two plates of one height
    for one in [value, choice].compactMap({ $0 }) { one.heightAnchor.constraint(equalToConstant: 20).isActive = true }
    let words = NSStackView(views: [MVText(title, .sub), value] + [choice].compactMap { $0 })
    words.orientation = .vertical
    words.alignment = .leading
    words.spacing = 1
    let row = NSStackView(views: [words, copy])
    row.spacing = 14
    let card = MVCardInset(row, 7, 12)
    addArrangedSubview(card)
    // as wide as what it says, whatever room the steps have
    for part in [row, words, self] { part.setHuggingPriority(.required, for: .horizontal) }
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  @objc private func copyValue(_: Any?) {
    MVCopyText(text, MVPlaceBoard())
    copy.paint("checkmark", color: MVGreen())
    MVAnnounce("Copied")
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak copy] in
      copy?.paint("doc.on.doc", color: MVQuietColor())
    }
  }
}
