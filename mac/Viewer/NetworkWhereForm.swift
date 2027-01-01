// The form of one condition of the Network window's list, in a popover at its chip or at what it was asked from: its
// field, how it compares and its value, each by the keyboard alone as well, and Return to set it. And the small one
// that asks for the name a set of conditions is kept under.
import AppKit

private let formWide = 300.0, formInset = 14.0, formGap = 8.0

/// What a popover of the list's own holds: a column on its glass, as tall as it asks.
@MainActor final class AskPopover {
  /// One to each opening: one that closes still says that it is shown till it has faded, and would take no other place.
  private var popover: NSPopover?
  private let holder = NSViewController()
  private let column: NSStackView

  private let wide: Double
  /// It stays till it is closed from here, whatever else is pressed.
  var stays = false {
    didSet { popover?.behavior = stays ? .applicationDefined : .transient }
  }

  init(_ rows: [NSView], named name: String, label: String, wide: Double = formWide) {
    self.wide = wide
    column = ruleColumn(rows, formGap)
    holder.view = MVInsetIn(
      NSView(), column, NSEdgeInsets(top: formInset, left: formInset, bottom: formInset, right: formInset))
    holder.view.identifier = NSUserInterfaceItemIdentifier(name)
    holder.view.setAccessibilityRole(.group)
    holder.view.setAccessibilityLabel(MVWord(label))
    column.widthAnchor.constraint(equalToConstant: wide - 2 * formInset).isActive = true
  }

  /// As tall as the rows that stand now.
  func fit() {
    let size = NSSize(width: wide, height: holder.view.fittingSize.height)
    if holder.preferredContentSize != size { holder.preferredContentSize = size }
  }

  /// At the whole of a view, or at a line of it so high along its top.
  func open(at view: NSView, first: NSView, top: Double? = nil) {
    close()
    fit()
    let now = NSPopover()
    now.behavior = stays ? .applicationDefined : .transient
    now.contentViewController = holder
    popover = now
    var place = view.bounds
    if let top {
      place = NSRect(x: 0, y: view.isFlipped ? 0 : place.height - top, width: place.width, height: top)
    }
    now.show(relativeTo: place, of: view, preferredEdge: view.isFlipped ? .maxY : .minY)
    first.window?.makeFirstResponder(first)
  }

  func close() {
    popover?.close()
    popover = nil
  }
}

/// A button of such a form: the one Return presses stands out.
@MainActor func formButton(_ words: String, _ name: String, _ target: AnyObject, _ act: Selector) -> NSButton {
  let button = MVPlacePrimary(words, name, target, act)
  button.keyEquivalent = "\r"
  return button
}

@MainActor final class WhereForm: NSObject, NSTextFieldDelegate {
  /// It is set, and the one it stands for is no more.
  var onSet: ((Condition) -> Void)?
  var onRemove: (() -> Void)?

  private let field = NSPopUpButton(), how = NSPopUpButton()
  private lazy var name = MVSendField("networkWhereName", "", "Header name", self, #selector(set))
  private lazy var value = MVSendField("networkWhereValue", "", "Value", self, #selector(set))
  private lazy var namePlate = rulePlate(name)
  private lazy var valuePlate = rulePlate(value)
  private let note = MVPaneNote("")
  private lazy var done = formButton("Add", "networkWhereSet", self, #selector(set))
  private lazy var remove = MVPlaceButton("Remove", "networkWhereRemove", self, #selector(removed))
  /// What takes it away stands apart from what sets it.
  private lazy var ends: NSStackView = {
    let row = NSStackView()
    row.addView(remove, in: .leading)
    row.addView(done, in: .trailing)
    return row
  }()
  private lazy var popover = AskPopover(
    [field, namePlate, how, valuePlate, note, ends], named: "networkWhereForm", label: "Condition")
  private(set) var condition = Condition(of: AskedField.all[0])

  override init() {
    super.init()
    for (choice, called, label) in [(field, "networkWhereField", "Field"), (how, "networkWhereHow", "Comparison")] {
      choice.identifier = NSUserInterfaceItemIdentifier(called)
      choice.setAccessibilityLabel(MVWord(label))
      choice.target = self
      choice.action = #selector(chosen(_:))
    }
    for one in AskedField.all {
      // what is read of a request's own line first, and under a line what is in its headers and bodies
      if one.name == "header" { field.menu?.addItem(.separator()) }
      field.addItem(withTitle: MVWord(one.words))
      field.lastItem?.representedObject = one.name
    }
    for one in [name, value] { one.delegate = self }
    note.preferredMaxLayoutWidth = formWide - 2 * formInset
    note.identifier = NSUserInterfaceItemIdentifier("networkWhereWrong")
  }

  /// On one that stands, or on a new one, which has nothing to remove.
  func open(_ condition: Condition, isNew: Bool, at view: NSView) {
    self.condition = condition
    remove.isHidden = isNew
    done.title = MVWord(isNew ? "Add" : "Done")
    (name.stringValue, value.stringValue) = (condition.name, condition.value)
    lay()
    let isNamed = namePlate.isHidden || !condition.name.isEmpty
    popover.open(at: view, first: !isNamed ? name : valuePlate.isHidden ? field : value)
  }

  /// What the field asks for, each in its own words.
  private func lay() {
    let asked = condition.asked
    field.selectItem(at: field.indexOfItem(withRepresentedObject: asked.name))
    how.removeAllItems()
    for one in asked.comparisons {
      how.addItem(withTitle: MVWord(one.words))
      how.lastItem?.representedObject = one.name
    }
    if !asked.comparisons.contains(where: { $0.name == condition.how }) { condition.how = asked.comparisons[0].name }
    how.selectItem(at: how.indexOfItem(withRepresentedObject: condition.how))
    namePlate.isHidden = asked.named == nil
    if let named = asked.named {
      ruleHold(name, named.looks)
      name.setAccessibilityLabel(MVWord(named.words))
    }
    valuePlate.isHidden = !condition.comparison.takesValue
    ruleHold(value, asked.looks == "Value" ? MVWord(asked.looks) : asked.looks)
    say()
  }

  /// Why it cannot be set yet; what is only not written yet holds the button, and is no mistake.
  private func say() {
    let wrong = condition.wrong
    done.isEnabled = wrong == nil
    note.stringValue = (wrong ?? "").isEmpty ? "" : MVWord(wrong ?? "")
    note.isHidden = note.stringValue.isEmpty
    popover.fit()
  }

  @objc private func chosen(_ choice: NSPopUpButton) {
    guard let name = choice.selectedItem?.representedObject as? String else { return }
    if choice == field { condition.field = name } else { condition.how = name }
    lay()
  }

  func controlTextDidChange(_: Notification) {
    (condition.name, condition.value) = (name.stringValue.trimmed, value.stringValue.trimmed)
    say()
  }

  @objc private func set() {
    guard condition.wrong == nil else { return }
    popover.close()
    onSet?(condition)
  }

  @objc private func removed() {
    popover.close()
    onRemove?()
  }
}

/// A name asked for: a new one, or another in the place of the one there is.
@MainActor final class NameForm: NSObject, NSTextFieldDelegate {
  private var onName: ((String) -> Void)?
  private lazy var name = MVSendField("networkWhereTitle", "Name", "Name", self, #selector(set))
  private lazy var done = formButton("Save", "networkWhereSave", self, #selector(set))
  private lazy var popover = AskPopover(
    [rulePlate(name), MVPlaceRow(NSView(), [done])], named: "networkWhereNaming", label: "Save Filter")

  func open(_ first: String, at view: NSView, then onName: @escaping (String) -> Void) {
    self.onName = onName
    name.delegate = self
    name.stringValue = first
    controlTextDidChange(Notification(name: NSControl.textDidChangeNotification))
    popover.open(at: view, first: name)
  }

  func controlTextDidChange(_: Notification) { done.isEnabled = !name.stringValue.trimmed.isEmpty }

  @objc private func set() {
    let words = name.stringValue.trimmed
    if words.isEmpty { return }
    popover.close()
    onName?(words)
  }
}
