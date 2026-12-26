// What the Accessibility pane asks a person before it changes anything: a check with settings changes the device's
// settings until each is restored, and Update Baseline writes a file a project keeps. Each says what it will do first,
// by name, and does nothing until the person agrees.
import AppKit

/// The findings a question names, at most: the rest are counted.
private let mostNamed = 6
/// The sheet's own, so that a second ask waits for the first.
private let sheetName = "auditAsk"

/// A question of the pane's: its act and Cancel by the names a click finds them by, and whether Return is the act's.
private struct AuditAsk {
  let question, says, act, actName, cancelName: String
  var returns = true
}

/// Some findings by name, a line each, the rest counted.
private func named(_ found: [String]) -> [String] {
  let rest = found.count - mostNamed
  return found.prefix(mostNamed) + (rest > 0 ? [MVFormat("and %@ more", [MVCount(UInt(rest))])] : [])
}

@objc(Asks) @implementation extension MVAuditPane {
  @nonobjc private final func ask(_ ask: AuditAsk, then yes: @escaping () -> Void) {
    guard let window, window.attachedSheet?.identifier?.rawValue != sheetName else { return }
    let alert = NSAlert()
    alert.messageText = MVWord(ask.question)
    alert.informativeText = ask.says
    let act = alert.addButton(withTitle: MVWord(ask.act))
    act.identifier = .init(ask.actName)
    if !ask.returns { act.keyEquivalent = "" }
    MVAlertCancel(alert, ask.cancelName)
    alert.window.identifier = .init(sheetName)
    alert.beginSheetModal(for: window) { if $0 == .alertFirstButtonReturn { yes() } }
  }

  func askSweep(_ settings: [String]) {
    let names = settings.map(settingWords), many = MVCount(UInt(names.count))
    let says = names.count == 1
      ? MVFormat("Changes %@, then restores it.", names)
      : MVFormat("Changes %@ settings, each restored after.", [many]) + "\n" + names.joined(separator: ", ")
    let question = AuditAsk(
      question: "Check the screen with settings?", says: says, act: "Check", actName: "auditSweepCheck",
      cancelName: "auditSweepCancel")
    ask(question) { [weak self] in self?.sweep(settings) }
  }

  func askUpdate(_ preview: [AnyHashable: Any]) { ask(toWrite: AuditPreview(Told(preview))) }

  @nonobjc final func ask(toWrite preview: AuditPreview) {
    let names = found?.names ?? AuditNames(Told(nil)), issues = found?.issues ?? []
    let added = preview.added.map { id in issues.last { $0.id == id }?.name(names) ?? id }
    let removed = preview.removed.map { $0.name(names) }
    var lines = [(preview.file as NSString).abbreviatingWithTildeInPath]
    if !added.isEmpty { lines += ["", MVFormat("Puts in %@:", [MVCount(UInt(added.count))])] + named(added) }
    if !removed.isEmpty {
      lines += ["", MVFormat("Takes out %@, no longer found here:", [MVCount(UInt(removed.count))])] + named(removed)
    }
    if added.isEmpty, removed.isEmpty { lines += ["", MVWord("Changes nothing: the file holds this screen as it is")] }
    // the file is the project's, kept in its history: Return writes nothing in it
    let question = AuditAsk(
      question: "Update the baseline file?", says: lines.joined(separator: "\n"), act: "Update",
      actName: "auditBaselineWrite", cancelName: "auditBaselineCancel", returns: false)
    // the file it named, and not the one of an app that was checked while it stood
    ask(question) { [weak self] in self?.writeBaseline(preview.file) }
  }
}
