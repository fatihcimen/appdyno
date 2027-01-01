// The note of a request, written in a popover at its card. Return keeps it and ⌥Return begins a line, as in a field of
// several lines anywhere on the Mac; one left empty is no note.
import AppKit

private let noteTall = 72.0, noteIn = 8.0, notePointsAt = 40.0

@objc @implementation extension MVNetworkNote {
  private final var onDone: ((String) -> Void)?
  private final let field = NSTextField(wrappingLabelWithString: "")
  private lazy final var popover = AskPopover(
    [plate(), MVPlaceRow(NSView(), [formButton("Save", "networkNoteSave", self, #selector(save))])],
    named: "networkNoteForm", label: "Note")

  func open(on note: String?, at view: NSView, then done: @escaping (String) -> Void) {
    onDone = done
    field.stringValue = note ?? ""
    popover.open(at: view, first: field, top: notePointsAt)
    field.currentEditor()?.selectedRange = NSRange(location: field.stringValue.utf16.count, length: 0)
  }

  /// The field on the ground every field of a form has.
  private final func plate() -> NSView {
    (field.isEditable, field.isSelectable, field.drawsBackground, field.focusRingType) = (true, true, false, .none)
    field.identifier = NSUserInterfaceItemIdentifier("networkNote")
    field.setAccessibilityLabel(MVWord("Note"))
    field.textColor = MVInkColor()
    field.maximumNumberOfLines = 0
    (field.target, field.action) = (self, #selector(save))
    field.cell?.sendsActionOnEndEditing = false
    let plate = MVPlate()
    plate.heightAnchor.constraint(equalToConstant: noteTall).isActive = true
    let inset = NSEdgeInsets(top: noteIn, left: noteIn, bottom: noteIn, right: noteIn)
    MVInsetIn(plate, field, inset)
    return plate
  }

  private func save() {
    let note = field.stringValue.trimmed
    popover.close()
    onDone?(note)
    onDone = nil
  }
}
