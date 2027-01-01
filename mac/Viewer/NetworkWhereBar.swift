// The row of conditions under the Network window's scope bar: a chip for each, which opens its form and goes by its
// mark; whether all of them are asked or any; one more; and at its end, Save and Clear. It stands while there is a
// condition and takes as many lines as its chips need.
import AppKit

private let lineHigh = 28.0, below = 4.0, sideRoom = 14.0, chipGap = 6.0
/// The most letters of a header's name, a path or a value in a chip, which says it whole under the pointer.
private let mostLetters = 36

@objc @implementation extension MVNetworkWhereBar {
  var onAsk: (() -> NSView?)?
  var whyOff: (() -> String?)?
  var onKept: (() -> Void)?
  var onRange: (() -> Void)?

  private final let filter: MVFilterField
  private final let form = WhereForm(), naming = NameForm()
  private lazy final var together = MVScopeMenu(
    named: "networkWhereAny", words: " ", tip: MVWord("Whether a request fits all of the conditions or any one"))
  private lazy final var more = MVScopeChip(
    named: "networkWhereAdd", words: "", tip: MVWord("Add Condition"), target: self, action: #selector(added))
  private lazy final var keeps = MVScopeChip(
    named: "networkWhereKeep", words: MVWord("Save…"),
    tip: MVWord("Keeps these conditions under a name, for other captures too"),
    target: self, action: #selector(kept))
  private lazy final var clears = MVScopeChip(
    named: "networkWhereClear", words: MVWord("Clear"), tip: MVWord("Removes all of the conditions"), target: self,
    action: #selector(cleared))
  /// The time the list is narrowed to, which the line over it has: a press goes there, and its mark lets it go.
  private lazy final var range = MVScopeMenu(named: "networkWhereRange", words: "", tip: "")
  private final var chips: [MVScopeMenu] = []
  @nonobjc private final var shown: [Condition] = []
  private final var mayStand = false
  /// The name one was last kept under or taken by, which Save begins with.
  private final var lastName = ""
  private lazy final var high = heightAnchor.constraint(equalToConstant: lineHigh + below)

  init(filter: MVFilterField) {
    self.filter = filter
    super.init(frame: .zero)
    translatesAutoresizingMaskIntoConstraints = false
    high.isActive = true
    isHidden = true
    setAccessibilityRole(.group)
    setAccessibilityLabel(MVWord("Conditions"))
    more.symbol = "plus"
    for any in [false, true] {
      let item = together.list.addItem(
        withTitle: MVWord(any ? "Any Condition" : "All Conditions"), action: #selector(joined(_:)), keyEquivalent: "")
      (item.target, item.tag) = (self, any ? 1 : 0)
    }
    subviews = [together, range, more, keeps, clears]
    range.setAccessibilityLabel(MVWord("Time"))
    range.onOpen = { [weak self] in self?.onRange?() }
    range.onClear = { [weak self] in
      self?.filter.narrow.range = nil
      self?.filter.changed(nil)
    }
    form.onRemove = { [weak self] in self?.change(nil) }
    form.onSet = { [weak self] in self?.change($0) }
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override open var isFlipped: Bool { true }

  private final var conditions: [Condition] {
    get { filter.narrow.conditions.map(Condition.init) }
    set {
      filter.narrow.conditions = newValue.map(\.wire)
      filter.changed(nil)
    }
  }

  var said: [String] { shown.map { $0.says() } }
  var keepsAny: Bool { !KeptConditions.all.isEmpty }

  func stand(_ stands: Bool) {
    mayStand = stands
    tell()
  }

  func tell() {
    let now = conditions, any = filter.narrow.anyOf
    isHidden = !mayStand || filter.narrow.where == nil
    range.isHidden = filter.narrow.range == nil
    range.choice = filter.narrow.range.map(MVNetworkRangeSays)
    if now != shown {
      shown = now
      place(now)
    }
    together.isHidden = now.count < 2
    together.name = MVWord(any ? "Any of" : "All of")
    together.title = together.name
    for item in together.list.items { item.state = (item.tag == 1) == any ? .on : .off }
    let standing = KeptConditions.standing(in: filter.narrow)
    if let standing { lastName = standing }
    keeps.isHidden = standing != nil || now.isEmpty
    // what may be kept is what the parent gave back, with nothing in it that the capture hides
    keeps.isEnabled = filter.narrow.safe != nil
    needsLayout = true
  }

  /// A chip to each, those that are there told anew: the one with the keyboard keeps it.
  private final func place(_ now: [Condition]) {
    while chips.count > now.count { chips.removeLast().removeFromSuperview() }
    while chips.count < now.count {
      let at = chips.count, chip = MVScopeMenu(named: "networkWhere.\(at)", words: "", tip: "")
      chip.onClear = { [weak self] in self?.remove(at) }
      chip.onOpen = { [weak self] in self?.edit(at) }
      chips.append(chip)
      addSubview(chip, positioned: .below, relativeTo: more)
    }
    for (at, condition) in now.enumerated() {
      chips[at].choice = condition.says(most: mostLetters)
      // whole for the eye under the pointer, and as the value of a control that a screen reader has by its place
      chips[at].toolTip = condition.says()
      chips[at].setAccessibilityLabel(MVFormat("Condition %@", [MVCount(UInt(at + 1))]))
    }
  }

  /// Which of them the form stands for: one that stands, or none yet.
  private final var editing: Int?

  private final func edit(_ at: Int) {
    guard shown.indices.contains(at) else { return }
    editing = at
    form.open(shown[at], isNew: false, at: chips[at])
  }

  private final func change(_ condition: Condition?) {
    var now = conditions
    let at = editing.flatMap { now.indices.contains($0) ? $0 : nil }
    if let condition {
      if let at { now[at] = condition } else if !now.contains(condition) { now.append(condition) }
    } else if let at { now.remove(at: at) }
    conditions = now
  }

  private final func remove(_ at: Int) {
    var now = conditions
    if !now.indices.contains(at) { return }
    now.remove(at: at)
    conditions = now
    // the keyboard goes on to the one that took its place, and not to nowhere
    if window?.firstResponder === window, let next = chips.last { window?.makeFirstResponder(next) }
  }

  func write(for field: String?) {
    let at = isHidden ? onAsk?() : more
    guard whyOff?() == nil, let at, at.window != nil else { return }
    editing = nil
    form.open(Condition(of: field.map(AskedField.of) ?? AskedField.all[0]), isNew: true, at: at)
  }

  func take(_ condition: [String: String]) {
    editing = nil
    change(Condition(condition))
  }

  private func added(_ chip: MVScopeChip) {
    chip.state = .off
    write(for: nil)
  }

  private func joined(_ item: NSMenuItem) {
    filter.narrow.anyOf = item.tag == 1
    filter.changed(nil)
  }

  private func cleared(_ chip: MVScopeChip) {
    chip.state = .off
    filter.narrow.range = nil
    conditions = []
  }

  private func kept(_ chip: MVScopeChip) {
    chip.state = .off
    naming.open(lastName, at: chip) { [weak self] name in
      guard let self else { return }
      KeptConditions.keep(filter.narrow, as: name)
      tell()
      onKept?()
    }
  }

  // MARK: the menus it is asked from

  @objc(joinMenu:field:) func join(_ menu: NSMenu, field: String?) {
    menu.addItem(.separator())
    let item = menu.addItem(withTitle: MVWord("Add Condition…"), action: #selector(asked(_:)), keyEquivalent: "")
    (item.target, item.representedObject) = (self, field)
    item.identifier = NSUserInterfaceItemIdentifier("networkCondition")
    if !keepsAny { return }
    let under = menu.addItem(withTitle: MVWord("Saved Filters"), action: nil, keyEquivalent: "")
    under.submenu = NSMenu(title: under.title)
    under.submenu.map(fillKept)
  }

  func fillKept(_ menu: NSMenu) {
    menu.removeAllItems()
    let standing = KeptConditions.standing(in: filter.narrow)
    for name in KeptConditions.names {
      let item = menu.addItem(withTitle: name, action: #selector(taken(_:)), keyEquivalent: "")
      item.target = self
      item.state = name == standing ? .on : .off
    }
  }

  private func asked(_ item: NSMenuItem) { write(for: item.representedObject as? String) }

  private func taken(_ item: NSMenuItem) {
    KeptConditions.take(item.title, to: filter.narrow)
    filter.changed(nil)
  }

  /// Its chips one after another, on as many lines as they need, and what is done to all of them at the last one's end.
  override open func layout() {
    super.layout()
    let scale = MVPaneTextScale(), line = round(lineHigh * scale), edge = bounds.width - sideRoom
    var at = NSPoint(x: sideRoom, y: 0), lines = 1.0
    func set(_ view: NSView, from x: CGFloat) {
      let size = view.intrinsicContentSize
      let wide = min(ceil(size.width), edge - sideRoom), tall = ceil(size.height)
      view.frame = NSRect(x: x, y: at.y + round((line - tall) / 2), width: wide, height: tall)
    }
    func turn() { (at, lines) = (NSPoint(x: sideRoom, y: at.y + line), lines + 1) }
    for view in [range, together] + chips + [more] where !view.isHidden {
      let wide = ceil(view.intrinsicContentSize.width)
      if at.x > sideRoom, at.x + wide > edge { turn() }
      set(view, from: at.x)
      at.x += wide + chipGap
    }
    let ends = [keeps, clears].filter { !$0.isHidden }
    let wide = ends.reduce(0) { $0 + ceil($1.intrinsicContentSize.width) + chipGap } - chipGap
    if at.x + wide > edge { turn() }
    at.x = edge - wide
    for view in ends {
      set(view, from: at.x)
      at.x += ceil(view.intrinsicContentSize.width) + chipGap
    }
    let asks = lines * line + below
    if high.constant != asks { high.constant = asks }
  }
}

extension MVNetworkWhereBar: NSMenuItemValidation {
  public func validateMenuItem(_ item: NSMenuItem) -> Bool {
    if item.identifier?.rawValue != "networkCondition" { return true }
    let why = whyOff?()
    item.toolTip = why.map(MVWord)
    return why == nil
  }
}

extension MVNetworkWhereBar: MVTakesTextSize {
  public func take() {
    for part in subviews {
      part.invalidateIntrinsicContentSize()
      part.needsDisplay = true
    }
    needsLayout = true
  }
}
