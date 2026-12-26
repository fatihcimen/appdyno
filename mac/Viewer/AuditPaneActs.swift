// What a person does in the Accessibility pane beyond reading it: checks the screen again with settings and puts back
// what was not, and chooses the baseline file the app's checks are judged against and writes it, each by the name the
// parent takes it by.
import AppKit

@objc(Acts) @implementation extension MVAuditPane {
  /// An item of ⋯, found by `name` as a real click finds its control.
  final func item(_ title: String, _ name: String, _ action: Selector) -> NSMenuItem {
    let item = NSMenuItem(title: MVWord(title), action: action, keyEquivalent: "")
    item.target = self
    item.identifier = .init(name)
    return item
  }

  /// The controls beyond the standard and Export: Check With Settings, Restore Settings, the baseline's.
  final func setUpActs() {
    setUpMore()
    sweepAll.toolTip = MVWord("Checks the screen under each setting in turn, restoring each one after")
    restoring.toolTip = MVWord("Restores each setting the check changed")
    restoring.isHidden = true
    sweeping.stop(with: "Stop", name: "auditSweepStop", target: self, action: #selector(stopSweep))
    sweeping.isHidden = true
    enableActs()
  }

  private final func setUpMore() {
    let menu = more.menu ?? NSMenu(), one = NSMenu()
    menu.autoenablesItems = false
    // a pull-down's first item is its face: the mark alone, as a toolbar's ⋯ is
    let face = menu.addItem(withTitle: "", action: nil, keyEquivalent: "")
    face.image = NSImage(systemSymbolName: "ellipsis.circle", accessibilityDescription: nil)
    (more.cell as? NSPopUpButtonCell)?.arrowPosition = .noArrow
    // with no arrow it is as tall as its mark alone: as tall as the standard's choice beside it
    more.heightAnchor.constraint(equalToConstant: 24).isActive = true
    more.identifier = .init("auditMore")
    more.setAccessibilityLabel(MVWord("More"))
    more.toolTip = MVWord("A check with one setting, and the baseline file")
    one.autoenablesItems = false
    for setting in AuditSetting.allCases {
      let item = item(setting.title, "auditSweep:\(setting.rawValue)", #selector(sweepChosen))
      item.representedObject = setting.rawValue
      one.addItem(item)
    }
    update.toolTip = MVWord("Writes this screen's findings to the baseline file, so only new ones count")
    for item in [sweepOne, .separator(), baseline, update] { menu.addItem(item) }
    // once it is the pull-down's, which gives an item with no action its own
    sweepOne.submenu = one
  }

  /// What stands to be done now: a sweep or a write while none runs, a baseline once a check names the app; and the
  /// wait of one that runs.
  final func enableActs() {
    let isRunning = swept?.state == .running, isReading = audit?.state == .reading, file = audit?.baselineFile
    sweepAll.isEnabled = !isRunning
    sweepOne.isEnabled = !isRunning
    for one in sweepOne.submenu?.items ?? [] { one.isEnabled = !isRunning }
    restoring.isHidden = isRunning || swept?.left.isEmpty != false || putBack?.isDone == true
    baseline.isEnabled = !isReading && found?.isWhole == true
    baseline.toolTip = isReading
      ? MVWord("Waits for the check under way")
      : file ?? MVWord("Chooses the baseline file this app's checks are judged against")
    update.isEnabled = file != nil && !isRunning
    update.isHidden = file == nil
    if isRunning, sweeping.isHidden {
      sweeping.since = Date()
      sweeping.stop?.isEnabled = true
    }
    sweeping.isHidden = !isRunning
    if isRunning, sweeping.stop?.isEnabled == true {
      sweeping.words = steps.last.map(stepSaid) ?? MVWord("Checking with settings")
    }
  }

  /// Every setting, or the one chosen: asked first, as each changes the device until it is restored.
  @objc final func sweepEach() { askSweep(AuditSetting.allCases.map(\.rawValue)) }

  private func sweepChosen(_ sender: NSMenuItem) {
    askSweep(AuditSetting.allCases.map(\.rawValue).filter { $0 == sender.representedObject as? String })
  }

  func sweep(_ settings: [String]) {
    var message: [String: Any] = [
      "op": "control", "name": "auditSweep", "settings": settings, "standard": standardChoice
    ]
    message["baseline"] = audit?.baselineFile
    MVPaneSend(self, message)
  }

  /// Stop: the setting under way is restored and what was checked before it is told; the wait says so until it is.
  private func stopSweep() {
    MVPaneSend(self, ["op": "control", "name": "auditSweepStop"])
    sweeping.stop?.isEnabled = false
    sweeping.words = MVWord("Stopping…")
  }

  /// What the sweep could not restore, restored as `set_device restore` restores it.
  @objc final func restoreLeft() {
    MVPaneSend(self, ["op": "control", "name": "auditRestore"])
    restoring.isEnabled = false
  }

  /// A JSON file chosen, as a project keeps its baseline in `.appdyno/a11y-baseline.json`. A panel takes the keyboard,
  /// which a window kept behind never does: a test gives the file as a person would pick it.
  @objc final func openBaseline() {
    if MVPlaceIsBehind() {
      MVOpenOutside("baseline panel")
      return
    }
    guard let window else { return }
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [.json]
    panel.showsHiddenFiles = true
    if let file = audit?.baselineFile { panel.directoryURL = URL(fileURLWithPath: file).deletingLastPathComponent() }
    panel.beginSheetModal(for: window) { [weak self] answer in
      if answer == .OK, let file = panel.url?.path { self?.chooseBaseline(file) }
    }
  }

  func chooseBaseline(_ file: String) {
    MVPaneSend(self, ["op": "control", "name": "auditBaseline", "file": file])
  }

  /// Update Baseline…: what it would put in and take out is asked of the parent first, and the person asked with it.
  @objc final func updateBaseline() {
    if audit?.baselineFile == nil { return }
    MVPaneSend(self, ["op": "control", "name": "auditBaselinePreview"])
    update.isEnabled = false
  }

  /// The person's yes is the consent to write it: the parent's policy may still refuse the folder, and says so.
  func writeBaseline() {
    guard let file = audit?.baselineFile else { return }
    MVPaneSend(self, ["op": "control", "name": "auditBaselineUpdate", "file": file, "standard": standardChoice])
    update.isEnabled = false
    // its answer comes into the band anew, though it say what the last one said
    head.clear()
  }

  /// A check with settings and a baseline file's write, as the parent answers them by the pane's name.
  @nonobjc final func take(_ answer: AuditAnswer) {
    switch answer {
    case let .step(line): steps.append(line)
    case let .putBack(said): putBack = said
    case let .exported(folder): showExported(folder)
    case let .preview(preview, said):
      update.isEnabled = true
      if said.isDone {
        ask(toWrite: preview)
      } else {
        head.tell(MVCapitalized(MVSentence(said.text)), what: "", tone: .failed)
      }
    case let .wrote(said):
      // what the write put in and took out, or the refusal whole with what to do, in the band under the head
      let words = said.isDone ? MVFindingWords(said.text) : MVCapitalized(MVSentence(said.text))
      let next = said.isDone ? "" : said.hint.map(MVSentence) ?? ""
      head.tell(words, what: next, tone: said.isDone ? .done : .failed)
    case let .swept(now):
      if now.state == .running { steps = [] }
      swept = now
      putBack = nil
    }
    enableActs()
    restoring.isEnabled = true
    listFound()
  }

  private final func showExported(_ folder: String) {
    exported = folder
    revealing.isHidden = false
    revealing.toolTip = "\(MVWord("Show in Finder"))\n\((folder as NSString).abbreviatingWithTildeInPath)"
    // what was saved is said once, under the toolbar, with Show in Finder: under the head the next check took it away
    // in seconds. The folder button beside Export stays, as the folder does
    _ = MVToastSaved(window, MVFormat("Saved to the Desktop as %@", [(folder as NSString).lastPathComponent]), folder)
  }

  /// A check with settings: its steps while it runs; then what each setting came to, what was not restored, plainly,
  /// and what a setting showed that the screen as it is does not.
  final func sweepRows() -> [MVRow] {
    guard let swept else { return [] }
    if swept.state == .running {
      let said = steps.isEmpty ? [MVWord("Auditing the screen shown")] : steps.map(stepSaid)
      return group("Checking with settings", said.map { wordsRow($0) }, counted: said.count)
    }
    let names = swept.names ?? AuditNames(Told(nil))
    let cut = swept.isCut ? [wordsRow(MVWord("More were found than listed: the audit stopped at its limit"))] : []
    return group("Settings checked", swept.rows(putBack), counted: swept.ran.count)
      + group("Found under a setting", swept.issues.map { $0.row(names) } + cut, counted: swept.issues.count)
  }
}
