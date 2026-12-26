// The app's own question, for a client that cannot ask: a sheet on the device's window with Allow Once and Deny and
// nothing more, as allowing ahead is the flag a person gives when they start the server. Its words are in the window's
// language, and what changes in them, an app's name or a link, stays as it came.
import AppKit

/// What an agent asks to do, as the parent tells it: what it does and what is lost by it, on what device, for whom.
private struct ApprovalAsked {
  let id: String
  let doing: String, lost: String, device: String
  let client: String?
  let isHeard: Bool

  init?(_ told: [AnyHashable: Any]) {
    let asked = Told(told)
    guard let id = asked.words("id") else { return nil }
    self.id = id
    (doing, lost) = (asked.words("doing") ?? "", asked.words("lost") ?? "")
    (device, client) = (asked.words("device") ?? "", asked.words("client"))
    isHeard = asked.flag("sound") ?? false
  }

  /// The title is what a person answers; the tool asked for, by its name, is the agent's word and no person's.
  @MainActor func alert() -> NSAlert {
    let alert = NSAlert(), nameless = MVFormat("An agent asks for this on %@.", [device])
    let asks = client.map { MVFormat("%@ asks for this on %@.", [$0, device]) } ?? nameless
    alert.alertStyle = .warning
    alert.messageText = MVSentence(doing + "?")
    alert.informativeText = MVSentence(lost + ".") + "\n\n" + asks
    // Deny stands first, so Return says no: a yes is a click on a button of its own
    alert.addButton(withTitle: MVWord("Deny")).identifier = .init("approvalDeny")
    alert.addButton(withTitle: MVWord("Allow Once")).identifier = .init("approvalAllow")
    return alert
  }
}

@objc(Approval) @MainActor @implementation extension MVWindow {
  /// Each device's own, as two in a room share one window.
  private final var approvalSheet: NSUserInterfaceItemIdentifier { .init("approval" + (MVStageOf(screenView) ?? "")) }

  func askApproval(_ message: [AnyHashable: Any]) {
    let window = nsWindow, name = approvalSheet
    // answered, out of time or asked anew elsewhere: the question standing goes, and says nothing
    for sheet in window.sheets where sheet.identifier == name { window.endSheet(sheet, returnCode: .abort) }
    guard let asked = ApprovalAsked(message) else { return }
    let alert = asked.alert(), view = screenView
    alert.window.identifier = name
    alert.beginSheetModal(for: window) { answer in
      if answer == .abort { return }
      // a boolean on the wire, as the server takes nothing less for a yes
      MVEmitFrom(view, ["op": "done", "id": asked.id, "allow": answer == .alertSecondButtonReturn])
    }
    raise()
    if asked.isHeard {
      NSSound(named: "Glass")?.play()
      NSApp.requestUserAttention(.criticalRequest)
    }
  }
}
