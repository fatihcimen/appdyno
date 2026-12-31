// What a person writes for the agent on a device: a field in a popover, for a note it reads with its next call, or for
// why they cannot do what it asks.
import AppKit

private let wide = 268.0, inset = 14.0
/// As many characters as the parent keeps of a word for the agent.
private let most = 1000

@MainActor
final class AgentNote: NSObject, NSTextFieldDelegate {
  /// What asks: the name of its controls, the words over the field, in it and to a screen reader, and whether it may be
  /// sent with nothing in it.
  struct Asks {
    let name: String, about: String, place: String, label: String, isEmptySent: Bool
  }

  private let asks: Asks
  private let said: (String) -> Void
  private let popover = NSPopover()
  private var typed: NSTextField?
  private var send: NSButton?

  init(_ asks: Asks, said: @escaping (String) -> Void) {
    (self.asks, self.said) = (asks, said)
    super.init()
    let field = MVSendField(asks.name, asks.place, asks.label, self, #selector(sent))
    field.delegate = self
    let button = MVPlacePrimary("Send", "\(asks.name)Send", self, #selector(sent))
    button.keyEquivalent = "\r"
    (typed, send) = (field, button)
    let about = MVPaneNote(asks.about)
    about.preferredMaxLayoutWidth = wide - 2 * inset
    let column = MVPlaceColumn([about, MVFieldPlate(field, nil), MVPlaceRow(NSView(), [button])], 10)
    let holder = NSViewController()
    holder.view = MVInsetIn(
      NSView(), column, NSEdgeInsets(top: inset, left: inset, bottom: inset, right: inset))
    holder.preferredContentSize = NSSize(width: wide, height: holder.view.fittingSize.height)
    popover.behavior = .transient
    popover.contentViewController = holder
  }

  /// The field, while it asks.
  var field: NSTextField? { popover.isShown ? typed : nil }

  /// Asks over `button`, or over the foot of `stage` while that is away.
  func ask(at button: NSView, in stage: NSView, foot: Double) {
    typed?.stringValue = ""
    send?.isEnabled = asks.isEmptySent
    if button.isHiddenOrHasHiddenAncestor || button.window == nil {
      let from = NSRect(x: stage.bounds.midX, y: foot, width: 1, height: 1)
      popover.show(relativeTo: from, of: stage, preferredEdge: .maxY)
    } else {
      popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
    }
    typed?.window?.makeFirstResponder(typed)
  }

  func close() { popover.close() }

  private var text: String { typed?.stringValue.trimmingCharacters(in: .whitespacesAndNewlines) ?? "" }

  @objc private func sent() {
    let text = text
    if text.isEmpty, !asks.isEmptySent { return }
    typed?.stringValue = ""
    popover.close()
    said(text)
  }

  func controlTextDidChange(_: Notification) {
    guard let typed else { return }
    if typed.stringValue.count > most { typed.stringValue = String(typed.stringValue.prefix(most)) }
    send?.isEnabled = asks.isEmptySent || !text.isEmpty
  }
}
