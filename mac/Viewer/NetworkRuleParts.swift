// What the form of a rule is made of: its names in a column of their own with a control beside each, what is wrong
// with one under it, and the lists a person adds rows to: conditions, headers and changes.
import AppKit

/// The names' column, and what stands between it and the controls.
let ruleNameWide = 132.0, ruleGap = 8.0
/// A column of rows, and a row with what is wrong with it.
let ruleRowGap = 8.0, ruleWrongGap = 3.0
/// The most rows of headers that stand unasked, and as many as do where there are more: an answer of a server has a
/// dozen, and its body stands under them.
private let rowsMost = 4, rowsFirst = 3

/// What is wrong with a field, under it, or what a person may write there.
final class RuleNote: NSStackView {
  private let words = MVPaneNote("")

  init(_ says: String = "", under: Bool = true) {
    super.init(frame: .zero)
    orientation = .horizontal
    alignment = .firstBaseline
    spacing = 0
    words.maximumNumberOfLines = 0
    words.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    addArrangedSubview(words)
    if under { edgeInsets.left = ruleNameWide + ruleGap }
    hint = says
    say(nil)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// What stands while nothing is wrong, in English.
  var hint = "" {
    didSet { if hint != oldValue { say(nil) } }
  }

  /// What is wrong is red; what is still to be written is only told, as a form just opened has done nothing wrong.
  func say(_ problem: RuleProblem?) {
    switch problem {
    case .wrong(let says): show(says, MVRed())
    case .lacks(let says): show(says, MVQuietColor())
    case nil: show(hint, MVQuietColor())
    }
  }

  private func show(_ says: String, _ ink: NSColor) {
    words.stringValue = MVWord(says)
    words.textColor = ink
    isHidden = says.isEmpty
  }

  override func layout() {
    super.layout()
    let wide = bounds.width - edgeInsets.left
    if wide > 0, words.preferredMaxLayoutWidth != wide { words.preferredMaxLayoutWidth = wide }
  }
}

/// A name of the form's first column, or the choice that stands in its place.
func ruleName(_ words: String) -> NSTextField {
  let name = MVText(words, .callout)
  name.textColor = MVQuietColor()
  name.widthAnchor.constraint(equalToConstant: ruleNameWide).isActive = true
  return name
}

/// A column each of whose rows is as wide as it is, whatever stands in the row: by the stack's own alignment one whose
/// words gave way first stood short of the column's start.
func ruleColumn(_ rows: [NSView], _ gap: CGFloat) -> NSStackView {
  let column = MVPaneStack(rows, gap)
  for row in rows { row.widthAnchor.constraint(equalTo: column.widthAnchor).isActive = true }
  return column
}

/// A control beside its name, its middle at the control's: `views` stand one after the other, the first of them that
/// may be as wide as it likes taking the room there is.
func ruleLine(_ name: NSView, _ views: [NSView]) -> NSStackView {
  let line = NSStackView(views: [name] + views)
  line.spacing = 6
  line.setCustomSpacing(ruleGap, after: name)
  line.alignment = .centerY
  line.setHuggingPriority(.init(1), for: .horizontal)
  return line
}

/// How high a control of the form is, and what a field keeps at its sides.
private let ruleHigh = 24.0, ruleInset = 7.0

/// A field on the palette's plate, with what stands at its end: as wide as the room it has, or `wide`.
func rulePlate(_ field: NSTextField, wide: CGFloat? = nil, end: NSView? = nil) -> NSView {
  (field.isBezeled, field.isBordered, field.drawsBackground) = (false, false, false)
  field.focusRingType = .none
  field.textColor = MVInkColor()
  field.usesSingleLineMode = true
  field.lineBreakMode = .byTruncatingTail
  ruleHold(field, field.placeholderString ?? "")
  let plate = MVPlate()
  for part in [field, end].compactMap({ $0 }) {
    part.translatesAutoresizingMaskIntoConstraints = false
    plate.addSubview(part)
    part.centerYAnchor.constraint(equalTo: plate.centerYAnchor).isActive = true
  }
  let ends = end?.leadingAnchor ?? plate.trailingAnchor
  NSLayoutConstraint.activate([
    plate.heightAnchor.constraint(equalToConstant: ruleHigh),
    field.leadingAnchor.constraint(equalTo: plate.leadingAnchor, constant: ruleInset),
    field.trailingAnchor.constraint(equalTo: ends, constant: end == nil ? -ruleInset : -2)
  ])
  end?.trailingAnchor.constraint(equalTo: plate.trailingAnchor, constant: -3).isActive = true
  if let wide { plate.widthAnchor.constraint(equalToConstant: wide).isActive = true }
  plate.setContentHuggingPriority(.init(1), for: .horizontal)
  return plate
}

/// What a field says while it is empty, in an ink that reads: the system's own is too faint.
func ruleHold(_ field: NSTextField, _ words: String) {
  let font = field.font ?? .systemFont(ofSize: NSFont.systemFontSize)
  let look: [NSAttributedString.Key: Any] = [.foregroundColor: MVQuietColor(), .font: font]
  field.placeholderAttributedString = NSAttributedString(string: words, attributes: look)
}

/// What a row of a list may be: by the wire's word for it, its name here, and what its fields wait for.
struct RuleRowKind {
  let key, title: String
  /// None: such a row has no name, only a value.
  let name: String?
  let value: String
}

/// A row of a list of the form: what it is, its name, its value, and the way to take it out.
private final class RuleRow: NSStackView {
  let kinds: [RuleRowKind]
  let kind = NSPopUpButton(), note = RuleNote()
  let name = MVSendField("", " ", "Name", NSNull(), #selector(RuleRows.submitted))
  let value = MVSendField("", " ", "Value", NSNull(), #selector(RuleRows.submitted))
  let remove = MVSymbolButton(
    named: "", symbol: "minus.circle", size: 14, label: "Remove", target: NSNull(),
    action: #selector(RuleRows.taken(_:)))
  private let namePlate: NSView
  /// The list's name, where it stands in the place of a choice: beside the first of its rows.
  let lead: NSTextField?

  init(_ kinds: [RuleRowKind], lead: NSTextField?, owner: RuleRows) {
    self.kinds = kinds
    self.lead = lead
    namePlate = rulePlate(name)
    super.init(frame: .zero)
    let valuePlate = rulePlate(value)
    for (at, one) in kinds.enumerated() {
      kind.addItem(withTitle: MVWord(one.title))
      kind.item(at: at)?.representedObject = one.key
    }
    kind.controlSize = .small
    kind.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
    kind.widthAnchor.constraint(equalToConstant: ruleNameWide).isActive = true
    for field in [name, value] { field.delegate = owner }
    for control in [kind, name, value, remove] as [NSControl] { control.target = owner }
    kind.action = #selector(RuleRows.turned(_:))
    let line = ruleLine(lead ?? kind, [namePlate, valuePlate, remove])
    // half and half: a header's name, or where a value lies, is as long as most values
    let share = namePlate.widthAnchor.constraint(equalTo: valuePlate.widthAnchor)
    share.priority = .defaultHigh
    share.isActive = true
    MVPinEdges(ruleColumn([line, note], ruleWrongGap), self)
    turn()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  var chosen: RuleRowKind { kinds[max(0, min(kind.indexOfSelectedItem, kinds.count - 1))] }

  var entry: RuleEntry {
    get {
      RuleEntry(kind: chosen.key, name: chosen.name == nil ? "" : name.stringValue, value: value.stringValue)
    }
    set {
      kind.selectItem(at: kinds.firstIndex { $0.key == newValue.kind } ?? 0)
      name.stringValue = newValue.name
      value.stringValue = newValue.value
      turn()
    }
  }

  /// Its fields as its kind has them.
  func turn() {
    let kind = chosen
    namePlate.isHidden = kind.name == nil
    ruleHold(name, MVWord(kind.name ?? ""))
    ruleHold(value, MVWord(kind.value))
  }

  func number(_ at: Int, in list: String) {
    kind.identifier = .init("\(list).\(at).kind")
    name.identifier = .init("\(list).\(at).name")
    value.identifier = .init("\(list).\(at).value")
    remove.identifier = .init("\(list).\(at).remove")
    remove.tag = at
    let what = kinds.count > 1 ? MVWord(chosen.title) : ""
    name.setAccessibilityLabel("\(what) \(MVWord("Name"))".trimmed)
    value.setAccessibilityLabel("\(what) \(name.stringValue) \(MVWord("Value"))".trimmed)
    kind.setAccessibilityLabel(MVWord("Kind"))
  }
}

/// A list of the form a person adds rows to and takes them from.
final class RuleRows: NSStackView, NSTextFieldDelegate {
  var onEdit: (() -> Void)?
  var onSubmit: (() -> Void)?
  private let list: String, title: String?, kinds: [RuleRowKind]
  private var rows: [RuleRow] = []
  private let stack = ruleColumn([], ruleRowGap)
  private let add: NSButton
  private let more = MVPlaceButton("", "", NSNull(), #selector(unfold))
  private var folded = false

  /// `title`: the name of the list, where every row of it is of one kind.
  init(_ list: String, title: String? = nil, kinds: [RuleRowKind], add words: String) {
    (self.list, self.title, self.kinds) = (list, title, kinds)
    add = MVPlaceButton(words, "\(list)Add", NSNull(), #selector(addRow))
    super.init(frame: .zero)
    more.identifier = .init("\(list)More")
    for button in [add, more] { button.target = self }
    let empty = title.map { ruleName($0) } ?? ruleName(" ")
    let foot = ruleLine(empty, [add, more, NSView()])
    lead = title == nil ? nil : empty
    MVPinEdges(ruleColumn([stack, foot], ruleRowGap), self)
    lay()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// The list's name beside its button while it has no row.
  private var lead: NSTextField?

  var entries: [RuleEntry] {
    get { rows.map(\.entry) }
    set {
      if newValue == entries { return }
      for row in rows { row.removeFromSuperview() }
      rows = []
      folded = newValue.count > rowsMost
      for one in newValue { append(one) }
      lay()
    }
  }

  private func append(_ entry: RuleEntry) {
    let row = RuleRow(kinds, lead: title == nil ? nil : ruleName(" "), owner: self)
    row.entry = entry
    rows.append(row)
    stack.addArrangedSubview(row)
    row.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
  }

  private func lay() {
    for (at, row) in rows.enumerated() {
      row.isHidden = folded && at >= rowsFirst
      row.lead?.stringValue = at == 0 ? MVWord(title ?? "") : " "
      row.number(at, in: list)
    }
    stack.isHidden = rows.isEmpty
    more.isHidden = !folded
    if folded { more.title = MVFormat("Show %@ More", [MVCount(UInt(rows.count - rowsFirst))]) }
    lead?.stringValue = rows.isEmpty ? MVWord(title ?? "") : " "
  }

  func say(_ problem: (Int) -> RuleProblem?) {
    for (at, row) in rows.enumerated() {
      let found = problem(at)
      row.note.say(found)
      // what keeps the rule from being saved is never folded away
      if found != nil, row.isHidden { unfold() }
    }
  }

  @objc private func addRow() {
    unfold()
    append(RuleEntry(kind: kinds.first?.key ?? ""))
    lay()
    if let row = rows.last { window?.makeFirstResponder(row.chosen.name == nil ? row.value : row.name) }
    onEdit?()
  }

  @objc private func unfold() {
    folded = false
    lay()
  }

  @objc func taken(_ sender: NSButton) {
    guard rows.indices.contains(sender.tag) else { return }
    rows.remove(at: sender.tag).removeFromSuperview()
    lay()
    onEdit?()
  }

  @objc func turned(_: Any?) {
    for row in rows { row.turn() }
    lay()
    onEdit?()
  }

  @objc func submitted() { onSubmit?() }

  func controlTextDidChange(_: Notification) { onEdit?() }
}
