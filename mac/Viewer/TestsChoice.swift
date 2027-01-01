// The card at the head of each page of Tests: the device and the app they all work on, chosen on any of them, and what
// is still to choose of the two.
import AppKit

private let appLeast = 120.0

/// The two choices, each by its name: in a line, or in a narrow window one under the other, both as wide as the card.
private final class ChoiceRow: NSView {
  /// What a device's name and the hint of an app's field take in a line.
  private static let line = 580.0
  private var beside: [NSLayoutConstraint] = [], under: [NSLayoutConstraint] = []

  init(_ device: [NSView], _ app: [NSView]) {
    super.init(frame: .zero)
    let first = NSStackView(views: device), second = NSStackView(views: app)
    for pair in [first, second] {
      pair.spacing = 8
      pair.translatesAutoresizingMaskIntoConstraints = false
      addSubview(pair)
    }
    NSLayoutConstraint.activate([
      first.topAnchor.constraint(equalTo: topAnchor), first.leadingAnchor.constraint(equalTo: leadingAnchor),
      second.bottomAnchor.constraint(equalTo: bottomAnchor), second.trailingAnchor.constraint(equalTo: trailingAnchor)
    ])
    beside = [
      second.leadingAnchor.constraint(equalTo: first.trailingAnchor, constant: MVPageApart),
      second.topAnchor.constraint(equalTo: topAnchor), first.bottomAnchor.constraint(equalTo: bottomAnchor)
    ]
    under = [
      second.leadingAnchor.constraint(equalTo: leadingAnchor), first.trailingAnchor.constraint(equalTo: trailingAnchor),
      second.topAnchor.constraint(equalTo: first.bottomAnchor, constant: 8),
      device[0].widthAnchor.constraint(equalTo: app[0].widthAnchor)
    ]
    NSLayoutConstraint.activate(beside)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override func setFrameSize(_ size: NSSize) {
    super.setFrameSize(size)
    let isUnder = size.width > 0 && size.width < Self.line
    if isUnder == under[0].isActive { return }
    NSLayoutConstraint.deactivate(isUnder ? beside : under)
    NSLayoutConstraint.activate(isUnder ? under : beside)
  }
}

@MainActor final class TestsChoice: NSObject, NSTextFieldDelegate {
  private(set) var card = NSView()
  /// The line under it.
  let asks = quietParagraph("")
  private let subject: TestsSubject, app = NSTextField(string: "")
  private var device = NSPopUpButton(), plate = NSView()
  /// The list of apps while it is open: what comes meanwhile is put in it.
  private weak var opened: NSMenu?
  /// A person types in the field: what is known of an app does not write over it.
  private var isTyping = false

  init(_ subject: TestsSubject) {
    self.subject = subject
    super.init()
    card = choices()
    // the names in it are an app's and a device's own
    MVHoldContent(asks)
  }

  /// It and its line in a page's column, under the page's head.
  func stand(in column: NSStackView, under head: NSView) {
    for part in [card, asks] { column.addArrangedSubview(part) }
    for (part, gap) in [(head, 16.0), (card, 8), (asks, 16)] { column.setCustomSpacing(gap, after: part) }
  }

  // MARK: its parts

  private func choices() -> NSView {
    device = MVDeviceChoice(self, #selector(deviceChosen))
    device.setContentCompressionResistancePriority(.dragThatCannotResizeWindow - 1, for: .horizontal)
    app.identifier = .init("app")
    app.placeholderString = MVWord("Choose an app, or type its id")
    // heard by the name beside it, as the placeholder is gone once an app is in it
    app.setAccessibilityLabel(MVWord("App"))
    app.delegate = self
    plate = appPlate(app, "appList", self, #selector(listApps))
    plate.setContentHuggingPriority(.init(1), for: .horizontal)
    plate.widthAnchor.constraint(greaterThanOrEqualToConstant: appLeast).isActive = true
    let row = ChoiceRow([quietLabel("Device"), device], [quietLabel("App"), plate])
    return MVCard(row, 10)
  }

  private func quietLabel(_ word: String) -> NSTextField {
    let label = MVText(word, .body)
    label.textColor = MVQuietColor()
    // whole, and no wider but where the other name under it is
    label.setContentCompressionResistancePriority(.required, for: .horizontal)
    label.setContentHuggingPriority(.defaultHigh, for: .horizontal)
    return label
  }

  // MARK: what it shows

  /// `said`: what its page has a person choose or start first, or nothing.
  func refresh(_ said: String?) {
    if !isTyping, app.stringValue != subject.appName { app.stringValue = subject.appName }
    app.toolTip = subject.app.isEmpty ? nil : subject.app
    asks.stringValue = said ?? ""
    asks.isHidden = said == nil
  }

  func fillDevices() { MVFillDeviceChoice(device, subject.devices, subject.device, nil) }

  /// The device's apps came: the list open on the screen is filled in where it stands.
  func showApps() {
    guard let opened else { return }
    let menu = appMenu()
    opened.removeAllItems()
    for item in menu.items {
      menu.removeItem(item)
      opened.addItem(item)
    }
  }

  // MARK: what is chosen

  @objc private func deviceChosen(_ sender: NSPopUpButton) {
    if let chosen = sender.selectedItem?.representedObject as? [AnyHashable: Any] { subject.onDevice?(chosen) }
  }

  func controlTextDidChange(_: Notification) {
    isTyping = true
    subject.choose(app.stringValue)
    subject.onType?()
  }

  func controlTextDidEndEditing(_: Notification) {
    // left as it was, nothing was chosen
    if !isTyping { return }
    isTyping = false
    subject.keepApp()
    subject.onChange?()
  }

  /// Under a click, read again meanwhile: a menu takes the screen, which a window kept behind never does.
  @objc private func listApps(_: NSButton) {
    subject.askApps()
    let menu = appMenu()
    opened = menu
    popMenu(menu, under: plate)
    opened = nil
  }

  /// The one in front, the person's own and the rest, by their names, and what is still to come of them.
  func appMenu() -> NSMenu {
    let menu = subject.offered.menu(chosen: subject.app, target: self, action: #selector(appPicked))
    guard let said = subject.appsSaid else { return menu }
    if menu.numberOfItems > 0 { menu.addItem(.separator()) }
    menu.addItem(withTitle: said, action: nil, keyEquivalent: "").isEnabled = false
    return menu
  }

  @objc private func appPicked(_ item: NSMenuItem) {
    subject.choose(item.representedObject as? String ?? "")
    subject.keepApp()
    subject.onChange?()
  }
}
