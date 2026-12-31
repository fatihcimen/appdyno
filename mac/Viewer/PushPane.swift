// The Push pane: a push to an app by `push`, the op an agent calls. Which types the device takes, how each goes, the
// fields each takes and the payload to start from are the op's: the pane shows them, and sends what a person fills in.
// Where a route goes by a token a person may type, a token typed here goes to the parent alone, never to an op.
import AppKit

/// How long a person's typing of an app's id pauses before the pane asks what that app takes.
private let typingSeconds = 0.4
/// What stands between the form and what came of it.
private let answerGap = 12.0

@objc @implementation extension MVPushPane {
  var onSend: (([AnyHashable: Any]) -> Void)?
  let answer = MVAnswerView()

  private lazy final var form = PushForm(self)
  @nonobjc private final var apps = OfferedApps()
  @nonobjc private final var types: [PushType] = []
  /// The payload the pane put there, which a type chosen replaces until a person changes it.
  private final var template = ""
  /// The form, and what came of it under it.
  private final let column = NSStackView()
  /// The app last asked for, and the one whose types the pane shows: Send waits for the app in the field's.
  private final var asked = "", shownFor = ""
  /// A type a person chose, which another app keeps where it takes it.
  private final var typePicked = false
  /// An app a person typed or chose, which the app in front no longer replaces: one who emptied the field types
  /// another.
  private final var appPicked = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    sizeChosen()
    let told = NotificationCenter.default
    told.addObserver(self, selector: #selector(sizeChosen), name: .MVPaneFontsChanged, object: nil)
    for part in [form.grid, answer] {
      column.addArrangedSubview(part)
      // each takes the panel's width, as a pane's parts do
      part.widthAnchor.constraint(equalTo: column.widthAnchor).isActive = true
    }
    column.orientation = .vertical
    column.alignment = .width
    column.spacing = answerGap
    column.translatesAutoresizingMaskIntoConstraints = false
    addSubview(column)
    // the panel is never too short for the form, whose Send stands at its end, nor for what came of it
    NSLayoutConstraint.activate([
      column.topAnchor.constraint(equalTo: topAnchor), column.leadingAnchor.constraint(equalTo: leadingAnchor),
      column.trailingAnchor.constraint(equalTo: trailingAnchor),
      column.bottomAnchor.constraint(lessThanOrEqualTo: bottomAnchor)
    ])
    list([])
    form.how.stringValue = MVWord("Asking the device what it takes")
    showRows()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  // what the self test reads of it by name
  @objc(_form) private final var grid: NSGridView { form.grid }
  @objc(_app) private final var app: NSTextField { form.app }
  @objc(_type) private final var type: NSPopUpButton { form.type }
  @objc(_how) private final var how: NSTextField { form.how }
  @objc(_cannot) private final var cannot: NSTextField { form.cannot }
  @objc(_payload) private final var payload: NSTextView { form.payload }
  @objc(_kind) private final var kind: NSPopUpButton { form.token.kind }
  @objc(_token) private final var token: NSTextField { form.token.field }
  @objc(_tokenNote) private final var tokenNote: NSTextField { form.token.note }
  @objc(_tokenCard) private final var tokenCard: NSView { form.token.view }
  @objc(_answer) private final var answered: MVAnswerView { answer }
  @objc(_inputs) private final var inputs: [String: NSTextField] {
    Dictionary(uniqueKeysWithValues: form.inputs.map { ($0.rawValue, $1) })
  }

  /// The payload's JSON at the size a person chose for the panes' text; Body and Data follow it themselves, and Title
  /// and Image, a line each, keep the system's size, as a form's fields do.
  private func sizeChosen() { form.payload.font = MVPaneMono(11, .regular) }

  /// The pane in sight: the device's apps, as the Apps pane lists them, for the chevron, and what the app in the field
  /// takes, asked again each time: the app in front may have changed, and an app's build may take other routes.
  func ask() {
    MVPaneSend(self, ["op": "app", "action": "list"])
    askTypes()
  }

  /// What the app in the field takes; none named, the device's for the app in front where it is the person's own.
  private final func askTypes() {
    NSObject.cancelPreviousPerformRequests(withTarget: self, selector: #selector(appChanged), object: nil)
    asked = appNamed
    enableSend()
    var message = ["op": "control", "name": "pushes"]
    if !asked.isEmpty { message["app"] = asked }
    MVPaneSend(self, message)
  }

  /// Another app in the field: what it takes, unless that is what the pane shows or has asked for already.
  private func appChanged() {
    NSObject.cancelPreviousPerformRequests(withTarget: self, selector: #selector(appChanged), object: nil)
    if !isCurrent, asked != appNamed { askTypes() }
  }

  /// The types shown are the app in the field's.
  private final var isCurrent: Bool { shownFor == appNamed }

  private final func enableSend() {
    form.send.isEnabled = isCurrent && !appNamed.isEmpty && chosen?.route != nil && !answer.waiting
  }

  /// None of it scrolls.
  var least: Double { column.fittingSize.height }
  var high: Double { least }
  var onHigh: ((Bool) -> Void)?

  func focus() { window?.makeFirstResponder(app.stringValue.isEmpty ? app : form.inputs[.title]) }

  /// The type chosen, as the op said it; none where the device takes none.
  @nonobjc private final var chosen: PushType? {
    type.selectedItem.flatMap { types.indices.contains($0.tag) ? types[$0.tag] : nil }
  }

  func show(_ message: [AnyHashable: Any]) {
    guard let askedFor = message["asked"] as? String else {
      // what a send did, or a line of it as it goes
      answer.show(message)
      enableSend()
      onHigh?(false)
      return
    }
    // what the device takes, and the apps to choose from: the app in front first, else the person's first
    if message["apps"] is NSArray { apps.own = OfferedApp.all(message["apps"]) }
    apps.front = message["app"] as? String
    if let suggest = apps.front ?? apps.own.first?.id, !appPicked, suggest != appNamed {
      showApp(suggest)
      sayToken()
    }
    // the parent asked for the app in front where none was named
    let answered = askedFor.isEmpty ? apps.front ?? "" : askedFor
    if answered != appNamed {
      // an answer for an app no longer in the field
      if asked != appNamed { askTypes() }
      enableSend()
      return
    }
    shownFor = answered
    let isAndroid = message["platform"] as? String == "android", told = message["types"] as? NSArray
    list((told ?? []).compactMap { PushType($0, isAndroid: isAndroid) })
    // nothing could be read for it, as an id that is none: why, where the types stand
    if told == nil, let why = message["text"] as? String {
      how.stringValue = ""
      cannot.stringValue = MVSentence(why)
      showRows()
    }
  }

  /// All the device lists, as the Apps pane shows them: under the person's own in the chevron's menu.
  func showApps(_ message: [AnyHashable: Any]) {
    apps.listed = OfferedApp.all(message["apps"])
    // the app suggested, named by them where the person's own did not
    if !appPicked { showApp(appNamed) }
  }

  @nonobjc private final func list(_ told: [PushType]) {
    let was = chosen?.name
    types = told
    type.removeAllItems()
    for (at, one) in types.enumerated() {
      type.addItem(withTitle: one.title)
      type.lastItem?.tag = at
      type.lastItem?.isEnabled = one.route != nil
      // in a person's words already, the parent's, which the table has; an app's id in one stays as it came
      type.lastItem?.toolTip = one.why.map(MVSentence)
    }
    cannot.stringValue = refusals(of: types)
    form.token.list(NSOrderedSet(array: types.flatMap(\.tokens)).compactMap { $0 as? String })
    // the type a person chose if this app takes it too, else the first it takes: one the pane chose for the app before
    // would hold another app's first to a type with fewer fields
    let same = typePicked ? types.lastIndex { $0.route != nil && $0.name == was } : nil
    if let keep = same ?? types.firstIndex(where: { $0.route != nil }) { type.selectItem(withTag: keep) }
    typeChosen(nil)
  }

  /// The app the field names, by its id, as the device names it or as typed, without the spaces around it.
  private var appNamed: String { apps.id(of: app.stringValue) }
  private final func showApp(_ id: String) { app.stringValue = apps.name(of: id) }

  /// The device's apps under the chevron: the one in front, the person's own, then the rest the device lists.
  private var appMenu: NSMenu { apps.menu(chosen: appNamed, target: self, action: #selector(appChosen)) }
  private func appChosen(_ item: NSMenuItem) {
    showApp(item.representedObject as? String ?? "")
    appPicked = true
    sayToken()
    appChanged()
  }

  var state: [AnyHashable: Any] {
    [
      "op": "pushState", "wide": bounds.width, "frames": form.frames(in: self), "app": app.stringValue,
      "apps": appMenu.items.compactMap(\.representedObject),
      "types": types.map { ["type": $0.name, "enabled": $0.route != nil] as [String: Any] },
      "chosen": chosen?.name ?? "", "how": how.stringValue,
      "cannot": form.row(.cannot).isHidden ? "" : cannot.stringValue,
      "fields": PushField.allCases.filter { !form.row(PushRow($0)).isHidden }.map(\.rawValue),
      "send": form.send.isEnabled, "said": answer.said
    ]
  }
}

extension MVPushPane: PushActs {
  /// The fields the type takes, what it does, and its payload to start from where a person has not changed it.
  func typeChosen(_ sender: Any?) {
    if sender as? NSPopUpButton === type { typePicked = true }
    let one = chosen
    how.stringValue = one?.route == nil ? "" : MVWord(one?.does ?? "")
    how.toolTip = one?.route
    if let written = one?.payload, payload.string.isEmpty || payload.string == template {
      template = written
      payload.string = written
    }
    showRows()
    enableSend()
    // the token this type goes by first
    if let first = one?.tokens.first { form.token.choose(first) }
    sayToken()
  }

  func showRows() {
    form.show(chosen)
    onHigh?(false)
  }

  func listApps() { popMenu(appMenu, under: form.plate) }

  /// What becomes of a token typed here, said before it is.
  func sayToken() { form.token.say(for: appNamed) }

  /// To the parent alone, and out of the field as it goes: a token is never shown back.
  func keepToken() {
    let typed = token.stringValue.trimmed
    guard !form.row(.token).isHidden, !typed.isEmpty, let kind = form.token.chosen, !answer.waiting else { return }
    token.stringValue = ""
    answer.sending(MVWord("Keeping the token"))
    enableSend()
    MVPaneSend(self, ["op": "control", "name": "pushToken", "app": appNamed, "token": typed, "kind": kind])
  }

  /// What the type takes, filled, to the app named, for Return in a field, or Send: a payload replaces the fields, as
  /// the op has it. Return in the app's field before its types have come asks for them, and sends nothing for another
  /// app's.
  func sendPush() {
    guard isCurrent else {
      appChanged()
      return
    }
    guard let one = chosen, one.route != nil, !appNamed.isEmpty, !answer.waiting else { return }
    var args: [String: Any] = ["type": one.name, "app": appNamed]
    if form.modes.chosen == 1 {
      args["payload"] = payload.string
    } else {
      for field in one.fields {
        let typed = form.inputs[field]?.stringValue ?? ""
        if !typed.isEmpty { args[field.rawValue] = field == .data ? pushData(of: typed) : typed }
      }
    }
    answer.sending(MVFormat("Sending %@", [one.title]))
    enableSend()
    MVPaneSend(self, ["op": "control", "name": "push", "args": args])
  }

  /// Once a person is done with the field, or has stopped typing a moment: what the app they named takes, before they
  /// send.
  public func controlTextDidEndEditing(_ told: Notification) { if told.object as? NSTextField === app { appChanged() } }
  public func controlTextDidChange(_ told: Notification) {
    guard told.object as? NSTextField === app else { return }
    appPicked = true
    // the token typed is for the app named
    sayToken()
    enableSend()
    NSObject.cancelPreviousPerformRequests(withTarget: self, selector: #selector(appChanged), object: nil)
    perform(#selector(appChanged), with: nil, afterDelay: typingSeconds)
  }

  /// Return in Body or Data begins a line, as Option-Return did. ⌘Return is Send's, which takes it first where it can
  /// send: where it cannot, it begins no line either.
  public func control(_ control: NSControl, textView: NSTextView, doCommandBy command: Selector) -> Bool {
    guard control is LinesField, command == #selector(NSResponder.insertNewline) else { return false }
    let flags = NSApp.currentEvent?.modifierFlags ?? []
    if !flags.contains(.command) { textView.insertNewlineIgnoringFieldEditor(self) }
    return true
  }
}

// what a test does to the pane as a person would
@objc(Picks) @implementation extension MVPushPane {
  func pick(_ what: [AnyHashable: Any]) -> [AnyHashable: Any] {
    var said: [AnyHashable: Any] = ["op": "picked"]
    if let app = what["app"] as? String {
      let menu = appMenu, at = menu.indexOfItem(withRepresentedObject: app)
      if at >= 0 { menu.performActionForItem(at: at) }
      said["app"] = at >= 0
    }
    if let name = what["type"] as? String {
      let at = types.lastIndex { $0.name == name }, takes = at.map { types[$0].route != nil } ?? false
      if let at, takes {
        type.selectItem(withTag: at)
        type.sendAction(type.action, to: type.target)
      }
      said["type"] = takes
    }
    return said
  }

  func fill(_ fields: [String: String]) {
    if let app = fields["app"] {
      showApp(app)
      appPicked = true
    }
    if let at = types.lastIndex(where: { $0.name == fields["type"] }) {
      type.selectItem(withTag: at)
      typePicked = true
    }
    typeChosen(nil)
    for (field, input) in form.inputs { input.stringValue = fields[field.rawValue] ?? "" }
    if let kind = fields["kind"] { form.token.choose(kind) }
    sayToken()
    token.stringValue = fields["token"] ?? ""
    appChanged()
  }
}
