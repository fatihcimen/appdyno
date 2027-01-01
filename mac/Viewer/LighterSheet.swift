// The sheet of one device's features: how each stands on it, as the parent read them, changed by their boxes and saved
// together. What is changed on a device that runs holds from its next start, which the sheet says before Save.
import AppKit

private let sheetWide = 420.0, sheetInset = 20.0

@objc @implementation extension MVLighterSheet {
  var onSave: (([String], [String]) -> Void)?
  @objc(_list) final let list = MVLighterList(folded: false)
  @objc(_answer) final let answer = MVAnswerView()
  private final let panel = NSPanel(contentRect: .zero, styleMask: .titled, backing: .buffered, defer: false)
  private final let page = NSView()
  private final let later: NSTextField
  private final let allOn = MVPlaceButton("Turn All On", "lighterAllOn", NSNull(), #selector(turnAll(_:)))
  private final let allOff = MVPlaceButton("Turn All Off", "lighterAllOff", NSNull(), #selector(turnAll(_:)))
  private final let cancelButton = MVPlaceButton("Cancel", "lighterCancel", NSNull(), #selector(cancel))
  private final let saveButton = MVPlacePrimary("Save", "lighterSave", NSNull(), #selector(save))
  private final var saving = false

  init(device: [AnyHashable: Any]) {
    let told = Told(device), isRunning = told.words("state") == "running"
    later = MVWrappedText("It is running, so what you change takes effect when it starts next.", .note)
    super.init()
    later.isHidden = !isRunning
    let title = MVContentText(MVFormat("Lighter: %@", [told.words("name") ?? ""]), .strong)
    title.lineBreakMode = .byTruncatingMiddle
    title.identifier = .init("lighterTitle")
    title.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    for button in [allOn, allOff, cancelButton, saveButton] { button.target = self }
    (cancelButton.keyEquivalent, saveButton.keyEquivalent) = ("\u{1b}", "\r")
    list.onChange = { [weak self] in self?.enable() }
    list.isHidden = true
    answer.widest = sheetWide - 2 * sheetInset
    MVWrapsAtItsWidth(later, answer.widest)
    let foot = MVPaneFoot([allOn, allOff], [cancelButton, saveButton])
    let column = MVPlaceColumn([title, later, list, answer, foot], 12)
    column.widthAnchor.constraint(equalToConstant: answer.widest).isActive = true
    _ = MVInsetIn(
      page, column, NSEdgeInsets(top: sheetInset, left: sheetInset, bottom: sheetInset, right: sheetInset))
    panel.contentView = page
    panel.setAccessibilityLabel(title.stringValue)
    answer.sending(MVWord("Reading what is on…"))
    enable()
  }

  var standing: Bool { panel.sheetParent != nil }

  func stand(in window: NSWindow) {
    fit()
    window.beginSheet(panel)
  }

  /// As tall as what it holds now.
  private final func fit() {
    page.layoutSubtreeIfNeeded()
    panel.setContentSize(page.fittingSize)
  }

  private final func enable() {
    let isReady = !list.rows.isEmpty && !saving, states = list.rows.map(\.box.state)
    list.enabled = !saving
    allOn.isEnabled = isReady && states.contains { $0 != .on }
    allOff.isEnabled = isReady && states.contains { $0 != .off }
    saveButton.isEnabled = isReady && list.rows.contains { $0.change != nil }
  }

  private func turnAll(_ sender: NSButton) { list.setAll(sender === allOn) }

  private func cancel() { panel.sheetParent?.endSheet(panel) }

  private func save() {
    if !saveButton.isEnabled { return }
    saving = true
    enable()
    answer.sending(MVWord("Saving…"))
    fit()
    onSave?(list.changed(to: .whole), list.changed(to: .gone))
  }

  func heard(_ features: [AnyHashable: Any]) {
    let told = Told(features), problem = told["problem"]
    if let said = problem.words("said") {
      // what a person changed stays as they left it, for them to save again
      saving = false
      answer.tell(MVSentence(said), what: MVSentence(problem.words("fix") ?? ""), tone: .failed)
    } else if saving {
      cancel()
      return
    } else {
      answer.clear()
      list.show(told.list("features") as? [Any])
      if list.rows.isEmpty {
        answer.tell(MVWord("This system version only supports standard mode."), what: "", tone: .note)
      }
    }
    list.isHidden = list.rows.isEmpty
    // Tab goes through the boxes too: AppKit laid its way through the sheet before they were read
    panel.recalculateKeyViewLoop()
    // with no feature to change, only Cancel is left
    if list.rows.isEmpty { for hidden in [allOn, allOff, saveButton, later] { hidden.isHidden = true } }
    enable()
    fit()
  }
}
