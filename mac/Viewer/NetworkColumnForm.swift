// The form that asks for a column of a person's own in the Network window's list, in a popover at the columns' names: a
// header by its name, or a path in a JSON body. Return adds it.
import AppKit

@objc @implementation extension MVNetworkColumnForm {
  private final let field = NSPopUpButton()
  private final let note = MVPaneNote("")
  private final var then: ((String) -> Void)?
  private final lazy var name = MVSendField("networkColumnName", "", "Header name", self, #selector(add))
  private final lazy var done = formButton("Add", "networkColumnAdd", self, #selector(add))
  private final lazy var popover = AskPopover(
    [field, rulePlate(name), note, MVPlaceRow(NSView(), [done])], named: "networkColumnForm", label: "Add Column")

  private final var asked: AskedField { .of(field.selectedItem?.representedObject as? String ?? "header") }

  @objc(openAt:then:) func open(at view: NSView, then: @escaping (String) -> Void) {
    self.then = then
    if field.numberOfItems == 0 {
      field.identifier = NSUserInterfaceItemIdentifier("networkColumnField")
      field.setAccessibilityLabel(MVWord("Field"))
      field.target = self
      field.action = #selector(lay)
      for one in ["header", "json"] {
        field.addItem(withTitle: MVWord(AskedField.of(one).words))
        field.lastItem?.representedObject = one
      }
      name.delegate = self
      note.identifier = NSUserInterfaceItemIdentifier("networkColumnWrong")
    }
    name.stringValue = ""
    lay()
    popover.open(at: view, first: name)
  }

  @objc private final func lay() {
    if let named = asked.named {
      ruleHold(name, named.looks)
      name.setAccessibilityLabel(MVWord(named.words))
    }
    say()
  }

  /// Nothing written yet is no mistake to point at, as in a condition's form.
  private final func say() {
    let written = name.stringValue.trimmed
    let wrong = asked.name == "json" && !written.isEmpty && !pathReads(written)
    done.isEnabled = !written.isEmpty && !wrong
    note.stringValue = wrong ? MVWord("Write a path, such as $.items[0].id") : ""
    note.isHidden = !wrong
    popover.fit()
  }

  @objc private final func add() {
    guard done.isEnabled else { return }
    popover.close()
    then?("\(asked.name):\(name.stringValue.trimmed)")
  }
}

extension MVNetworkColumnForm: NSTextFieldDelegate {
  public func controlTextDidChange(_: Notification) { say() }
}
