// A window's title drawn by the app, in inks that stand with the window behind others: two lines at a toolbar's start,
// or one in the middle of a title bar.
import AppKit

private let least = 40.0, apart = 8.0

@objc @implementation extension MVWindowTitle {
  var most: CGFloat = 0 {
    didSet { if most != oldValue { fit() } }
  }

  private final let name = MVContentText("", .strong), about = MVContentText("", .sub)
  /// The bar measures an item by its constraints: as wide as its words, up to the most it was given.
  private lazy final var wide = widthAnchor.constraint(equalToConstant: least)
  private final var watches: [NSKeyValueObservation] = []

  @objc(initOfWindow:)
  convenience init(of window: NSWindow) {
    self.init(following: window)
    window.titleVisibility = .hidden
  }

  @nonobjc fileprivate convenience init(following window: NSWindow) {
    self.init(frame: .zero)
    identifier = .init("windowTitle")
    setViews([name, about], in: .leading)
    (orientation, alignment, spacing) = (.vertical, .leading, 0)
    for line in [name, about] {
      line.lineBreakMode = .byTruncatingTail
      line.setContentCompressionResistancePriority(.init(1), for: .horizontal)
      line.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor).isActive = true
    }
    // told of each change, whoever makes it: the window's own words are the ones that say it
    watches = [
      window.observe(\.title, options: .initial) { [weak self] window, _ in
        MainActor.assumeIsolated { self?.say(window) }
      },
      window.observe(\.subtitle) { [weak self] window, _ in MainActor.assumeIsolated { self?.say(window) } }
    ]
  }

  override init(frame: NSRect) { super.init(frame: frame) }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  /// In a title bar: its words side by side, in the middle, as far from the window's buttons as from its other edge,
  /// and on the line `at` stands on.
  fileprivate final func stand(in bar: NSView, at line: NSView, beside button: NSView) {
    (orientation, alignment, spacing) = (.horizontal, .firstBaseline, apart)
    translatesAutoresizingMaskIntoConstraints = false
    wide.isActive = false
    // whole while the bar has the room, and what stands beside the name is the first to be cut
    name.setContentCompressionResistancePriority(.defaultHigh, for: .horizontal)
    about.setContentCompressionResistancePriority(.defaultHigh - 1, for: .horizontal)
    bar.addSubview(self)
    NSLayoutConstraint.activate([
      centerXAnchor.constraint(equalTo: bar.centerXAnchor), centerYAnchor.constraint(equalTo: line.centerYAnchor),
      widthAnchor.constraint(lessThanOrEqualTo: bar.widthAnchor, constant: -2 * (button.frame.maxX + apart))
    ])
  }

  private final func say(_ window: NSWindow) {
    (name.stringValue, about.stringValue) = (window.title, window.subtitle)
    about.isHidden = window.subtitle.isEmpty
    toolTip = [window.title, window.subtitle].filter { !$0.isEmpty }.joined(separator: "\n")
    fit()
  }

  private final func fit() {
    if orientation == .horizontal { return }
    let needs = [name, about].filter { !$0.isHidden }.map { ceil($0.intrinsicContentSize.width) }.max() ?? 0
    wide.constant = max(least, most > 0 ? min(needs, most) : needs)
    if !wide.isActive { wide.isActive = true }
  }

  // the window is moved by its words as by the bar round them
  override open var mouseDownCanMoveWindow: Bool { true }
}

@_cdecl("MVTitleInBar") @MainActor func titleInBar(_ window: NSWindow) {
  // past the last of the window's buttons that shows, whose row the system's title stands in
  let buttons = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].compactMap {
    window.standardWindowButton($0)
  }
  guard let bar = buttons.first?.superview, let last = buttons.max(by: { $0.frame.maxX < $1.frame.maxX })
  else { return }
  guard window.toolbar != nil else {
    MVWindowTitle(of: window).stand(in: bar, at: last, beside: last)
    return
  }
  // over a settings window's tabs the system's own keeps its line, seen by no one: with that title hidden the tabs move
  // up into it. One that is not found stays as it is.
  let own = bar.subviews.lazy.compactMap { $0 as? NSTextField }.first { $0.stringValue == window.title }
  guard let own else { return }
  own.alphaValue = 0
  MVWindowTitle(following: window).stand(in: bar, at: own, beside: last)
}
