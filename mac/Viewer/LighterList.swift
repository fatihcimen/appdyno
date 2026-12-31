// What a light device goes without, a checkbox for each feature: in the sheet that makes a device, behind a chevron
// under its Lighter, and in the sheet of one that exists.
import AppKit

/// The most of the list that stands at once: a sheet over the smallest window keeps its buttons on the screen.
private let listTall = 200.0
/// How far a checkbox's words stand from its edge, where what is said of it begins.
private let wordsIn = 20.0

/// One feature as the parent tells it.
struct LighterFeature {
  enum State: String {
    case whole = "on", gone = "off", part
  }

  let key, name, stops: String
  let measured: String?
  /// Why it is on though it was turned off.
  let why: String?
  /// None: a device not made yet has it neither on nor off.
  let state: State?
  /// The device runs the other way still, until it starts next.
  let waits: Bool

  init?(told: Any?) {
    let told = Told(told).all
    // a number is no name and no sentence
    func words(_ key: String) -> String? { (told[key] as? String).flatMap { $0.isEmpty ? nil : $0 } }
    guard let key = words("id"), let name = words("name") else { return nil }
    (self.key, self.name) = (key, name)
    stops = words("stops") ?? ""
    measured = words("measured")
    why = words("why")
    state = words("state").flatMap(State.init(rawValue:))
    waits = told["waits"] as? Bool ?? false
  }

  /// What stands under its name: when it holds, where that is not now, why it does not, what stops without it, and what
  /// that saves, where it was measured.
  var says: String {
    [
      waits && state != .part ? MVWord(state == .whole ? "On from its next start." : "Off from its next start.") : nil,
      state == .part ? MVWord("Partly on.") : nil,
      why.map { MVFormat("It was turned off, but stays on: %@.", [MVSentence($0)]) },
      stops.isEmpty ? nil : MVFormat("When off, %@.", [MVWord(stops)]),
      measured.map { MVFormat("Saves memory: %@.", [MVWord($0)]) }
    ].compactMap { $0 }.joined(separator: " ")
  }
}

/// A checkbox the keyboard reaches scrolls into sight.
private final class LighterBox: NSButton {
  override func becomeFirstResponder() -> Bool {
    let row = superview ?? self
    row.scrollToVisible(row.bounds)
    return super.becomeFirstResponder()
  }
}

/// One feature: its box, and what is said of it.
final class LighterRow: NSStackView {
  let feature: LighterFeature
  let box: NSButton = LighterBox()

  init(_ feature: LighterFeature, isOn: Bool, target: AnyObject, pressed: Selector) {
    self.feature = feature
    super.init(frame: .zero)
    box.setButtonType(.switch)
    box.title = MVWord(feature.name)
    box.lineBreakMode = .byTruncatingTail
    box.identifier = .init("lighter.\(feature.key)")
    (box.target, box.action) = (target, pressed)
    box.allowsMixedState = feature.state == .part
    box.state = feature.state == .part ? .mixed : isOn ? .on : .off
    box.setAccessibilityHelp(feature.says)
    let says = MVWrappedText("", .note)
    MVHoldContent(says)
    says.stringValue = feature.says
    says.identifier = .init("lighterSays.\(feature.key)")
    MVWrapsAtItsWidth(says, 400)
    // heard as the box's help, and not a second time by itself
    says.setAccessibilityElement(false)
    says.isHidden = feature.says.isEmpty
    orientation = .vertical
    alignment = .leading
    spacing = 1
    let under = MVIndented(says, wordsIn)
    for part in [box, under] { addArrangedSubview(part) }
    NSLayoutConstraint.activate([
      box.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor),
      under.widthAnchor.constraint(equalTo: widthAnchor),
      // the least a pointer is sure to land on
      box.heightAnchor.constraint(greaterThanOrEqualToConstant: 20)
    ])
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func set(_ isOn: Bool) {
    box.allowsMixedState = false
    box.state = isOn ? .on : .off
  }

  /// Pressed: one partly on is turned on whole, and is on or off from then.
  func settle() {
    if box.allowsMixedState { set(true) }
  }

  /// What a person made of it, where that is not how it stood.
  var change: LighterFeature.State? {
    switch box.state {
    case .on where feature.state != .whole: .whole
    case .off where feature.state != .gone: .gone
    default: nil
    }
  }
}

@objc @implementation extension MVLighterList {
  var onChange: (() -> Void)?
  @objc(_fold) private final let fold: MVFoldButton
  private final let about = MVWrappedText("Checked features stay on. Unchecked ones are off.", .note)
  private final let column = MVPlaceColumn([], 8)
  private final let page: NSScrollView
  private final let folds: Bool
  @nonobjc private(set) final var rows: [LighterRow] = []

  @objc(initFolded:)
  init(folded: Bool) {
    folds = folded
    fold = MVFoldButton.foldNamed("lighterFold", target: NSNull(), action: #selector(turned))
    page = rulePage(column, edge: 2)
    super.init(frame: .zero)
    dressFold()
    MVWrapsAtItsWidth(about, 400)
    let top = MVPaneFoot([fold], [])
    top.isHidden = !folded
    let all = MVPlaceColumn([top, about, page], 6)
    MVPinEdges(all, self)
    page.identifier = .init("lighterList")
    // weaker than its words' hold on their own height: where they are taller than the page, they scroll
    let whole = page.heightAnchor.constraint(equalTo: column.heightAnchor, constant: 10)
    whole.priority = .defaultLow
    NSLayoutConstraint.activate([whole, page.heightAnchor.constraint(lessThanOrEqualToConstant: listTall)])
    setAccessibilityElement(true)
    setAccessibilityRole(.group)
    setAccessibilityLabel(MVWord("Features"))
    lay()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  /// Its words are part of it: a person presses them as they do the chevron beside them.
  private final func dressFold() {
    fold.target = self
    fold.title = MVWord("Choose What Stays On")
    fold.alternateTitle = fold.title
    fold.setAccessibilityLabel(fold.title)
    fold.font = .systemFont(ofSize: 12)
    fold.imagePosition = .imageLeading
    fold.imageHugsTitle = true
  }

  /// Open, or with no fold of its own, the features stand.
  private final func lay() {
    let isShut = folds && fold.state != .on
    for part in [about, page] { part.isHidden = isShut }
  }

  private func turned() {
    lay()
    onChange?()
  }

  private func pressed(_ sender: NSButton) {
    rows.first { $0.box === sender }?.settle()
    onChange?()
  }

  func show(_ features: [Any]?) {
    let was = Set(kept)
    rows = (features ?? []).compactMap { LighterFeature(told: $0) }.map { one in
      let isOn = one.state.map { $0 == .whole } ?? was.contains(one.key)
      return LighterRow(one, isOn: isOn, target: self, pressed: #selector(pressed(_:)))
    }
    for old in column.arrangedSubviews { old.removeFromSuperview() }
    for row in rows {
      column.addArrangedSubview(row)
      row.box.isEnabled = enabled
    }
  }

  var kept: [String] { rows.filter { $0.box.state == .on }.map(\.feature.key) }

  var enabled = true {
    didSet {
      fold.isEnabled = enabled
      for row in rows { row.box.isEnabled = enabled }
    }
  }

  /// Every one on, or every one off.
  final func setAll(_ isOn: Bool) {
    for row in rows { row.set(isOn) }
    onChange?()
  }

  /// Those a person turned on, or off.
  final func changed(to state: LighterFeature.State) -> [String] {
    rows.filter { $0.change == state }.map(\.feature.key)
  }
}
