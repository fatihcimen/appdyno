// A token a push goes by, which a person may type where a route takes one: it goes to the parent alone, for the app in
// the form and of the kind chosen, and what becomes of it is said before it is typed.
import AppKit

/// A kind of token in English, by the op's name for it, where the window has a word.
private func kindTitle(_ kind: String) -> String {
  switch kind {
  case "device": "Device"
  case "activity": "Activity"
  case "start": "Push to Start"
  case "voip": "VoIP"
  case "widget": "Widget"
  default: kind
  }
}

@MainActor final class PushToken {
  let field = MVSecretField("push:token", "Push token", "Push token", NSNull(), #selector(PushActs.keepToken))
  let kind = NSPopUpButton(), note = MVPaneNote(""), view: NSStackView
  private let keep = MVPlaceButton("Keep", "pushTokenGo", NSNull(), #selector(PushActs.keepToken))

  init() {
    kind.identifier = .init("pushTokenKind")
    kind.action = #selector(PushActs.sayToken)
    kind.setAccessibilityLabel(MVWord("Kind of token"))
    keep.setAccessibilityLabel(MVWord("Keep push token"))
    let line = NSStackView(views: [MVFieldPlate(field, nil), keep])
    line.spacing = 8
    MVHoldContent(note)
    view = NSStackView(views: [kind, line, note])
    view.orientation = .vertical
    view.alignment = .leading
    view.spacing = 6
    for part in view.arrangedSubviews { part.widthAnchor.constraint(equalTo: view.widthAnchor).isActive = true }
  }

  func act(on pane: any PushActs) { for control in [field, kind, keep] { control.target = pane } }

  /// The kinds the types' routes go by: none until a person sets APNs or FCM up for this device.
  func list(_ kinds: [String]) {
    kind.removeAllItems()
    for one in kinds {
      kind.addItem(withTitle: MVWord(kindTitle(one)))
      kind.lastItem?.representedObject = one
    }
  }

  func choose(_ one: String) {
    let at = kind.indexOfItem(withRepresentedObject: one)
    if at >= 0 { kind.selectItem(at: at) }
  }

  var chosen: String? { kind.selectedItem?.representedObject as? String }

  /// Whose it is, which, and for how long: the app's id is its own.
  func say(for app: String) {
    let whole = MVWord("Kept for this session only, for the app above")
    let named = chosen.map { MVFormat("Kept for this session only, as %@'s %@ token", [app, MVWord(kindTitle($0))]) }
    note.stringValue = app.isEmpty ? whole : named ?? whole
  }
}
