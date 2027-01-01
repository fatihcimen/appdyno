// What a person did in a window with no question before it, said with what takes it back: by the toast's button, and by
// Edit › Undo under its own name once the toast has gone. Each window keeps its own deeds, as a Mac app's documents do.
import AppKit

/// Longer than a result stands: a person sees what a deed did before they want it back.
private let undoStands = 12.0

/// A deed and what takes it back, once, whichever of the toast and the Edit menu it is taken back by.
@MainActor private final class Deed: NSObject {
  private var back: (() -> Void)?
  init(_ back: @escaping () -> Void) { self.back = back }
  func takeBack() {
    let back = back
    self.back = nil
    back?()
  }
}

@_cdecl("MVToastUndo") @MainActor
func toastUndo(
  _ at: NSResponder?, _ words: NSString, _ action: NSString, _ name: NSString?, _ back: @escaping () -> Void
) -> MVToastView? {
  let deed = Deed(back), undoes = name == nil ? nil : toastWindow(at)?.undoManager
  // the window's own, which Edit › Undo and ⌘Z ask after what a person typed since; it keeps the deed, not its target
  undoes?.registerUndo(withTarget: deed) { [deed] _ in deed.takeBack() }
  undoes?.setActionName(name as String? ?? "")
  let shown = toast(at, words, action, teaching: undoes == nil ? "" : MVWord("Undo it with ⌘Z.")) {
    undoes?.removeAllActions(withTarget: deed)
    deed.takeBack()
  }
  shown?.ends = Date(timeIntervalSinceNow: undoStands)
  return shown
}

/// What Edit › Undo calls each deed the parent can put back, by the control that did it.
private let deeds = [
  "networkRuleRemove": "Delete Rule", "dataSet": "Change Value", "dataPush": "Replace File",
  "auditBaselineUpdate": "Update Baseline", "networkDrop": "Remove Kept Settings"
]

@_cdecl("MVToastAnswered") @MainActor
func toastAnswered(
  _ at: NSResponder?, _ answer: NSDictionary, _ send: @escaping (NSDictionary) -> Void
) -> MVToastView? {
  guard let id = answer["undo"] as? Int, let name = deeds[answer["undoes"] as? String ?? ""] else { return nil }
  let words = MVCapitalized(MVSentence(answer["text"] as? String ?? ""))
  return toastUndo(at, words as NSString, "Undo", name as NSString) {
    send(["op": "control", "name": "undo", "id": id])
  }
}
