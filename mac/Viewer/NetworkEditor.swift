// The editor of a request, in the place of its card: what it is and what sends it, its method and address, or an
// answer's status, and under tabs its query, its headers and its body. A paused request goes on as it was when its time
// is up; one sent again, and a new one, go from this Mac. The parent tells what changed from what it showed, and a
// refusal leaves what was typed.
import AppKit

/// How much time a press on Add 30 s adds, in ms.
private let longerMs = 30_000.0
private let gap = 8.0, pageLeast = 48.0
private let queryTab = "networkFormQuery", headersTab = "networkFormHeaders", bodyTab = "networkFormBody"

@objc @implementation extension MVRequestEditor {
  var onSend: (([AnyHashable: Any]) -> Void)?
  var onReal: (() -> Void)?
  var real = false {
    didSet { if real != oldValue { turnedReal() } }
  }

  @nonobjc private final var use = EditorUse.paused
  private final var entry: NSDictionary = [:]
  /// What the parent gave, till then none, and what the fields were filled with of it.
  private final var given: [AnyHashable: Any]?
  @nonobjc private final var shown = RequestDraft()
  /// What was sent is not answered yet: nothing is sent again till it is.
  private final var isWaiting = false
  /// A send was tried with something wrong in it, which is said till it is put right.
  private final var isTried = false

  private final let title = EditorTitle()
  private final let longer = MVPlaceButton("Add 30 s", "networkHoldLonger", NSNull(), #selector(longerChosen))
  private final let line = SendingLine()
  private final let method = MethodChoice("networkHeldMethod", other: "networkHeldOtherMethod", wide: 84)
  private final let url = MVSendField("networkHeldUrl", "https://", "Address", NSNull(), #selector(submitted))
  private final let status = MVSendField("networkHeldStatus", "200", "Status", NSNull(), #selector(submitted))
  private final let statusSays = MVContentText("", .callout)
  private final let fieldNote = RuleNote(under: false)
  /// What a pasted command filled the fields with and what is said of it, while they stand so.
  @nonobjc private final var pasted: (draft: RequestDraft, says: String)?
  private final let shows = MVCheckbox(MVWord("Show Real Values"), NSNull(), #selector(realChosen))
  private final let tabs = MVCardTabs()
  private final let body = BodyEditor()
  private final let query = RuleRows(
    "networkHeldQuery", kinds: [RuleRowKind(key: "", title: "Query item", name: "Name", value: "Value")],
    add: "Add Query Item")
  private final let headers = RuleRows(
    "networkHeldHeader", kinds: [RuleRowKind(key: "", title: "Header", name: "Name", value: "Value")],
    add: "Add Header")
  private final let why = RuleNote(under: false)
  private final let fail = NSPopUpButton()
  private final let cancel = MVPlaceButton("Cancel", "networkRepeatCancel", NSNull(), #selector(cancelled))
  private final let same = MVPlaceButton("Send Unchanged", "networkReleaseSame", NSNull(), #selector(sendSame))
  private final let send = MVPlacePrimary("Send", "networkRelease", NSNull(), #selector(submitted))
  private lazy final var request = editorLine([method, rulePlate(url)])
  private lazy final var answer = editorLine([MVText("Status", .callout), rulePlate(status, wide: 72), statusSays])
  private lazy final var tabsWide = tabs.widthAnchor.constraint(greaterThanOrEqualToConstant: 0)
  private lazy final var pages: [String: NSView] = [
    queryTab: rulePage(query, edge: 2), headersTab: rulePage(headers, edge: 2), bodyTab: body
  ]

  override init(frame: NSRect) {
    super.init(frame: frame)
    let holder = NSView(), parts = editorLine([tabs, body.says, body.format])
    for page in pages.values { MVPinEdges(page, holder) }
    let rows = [
      title, editorLine([line, longer]), ruleColumn([request, answer, fieldNote], ruleWrongGap), shows, parts, holder,
      why, MVPaneFoot([fail], [cancel, same, send])
    ]
    MVToastAbove(rows[rows.count - 1])
    let column = ruleColumn(rows, gap)
    // what is sent and how it goes read as one
    column.setCustomSpacing(gap / 2, after: rows[0])
    MVPinEdges(column, self)
    NSLayoutConstraint.activate([
      holder.heightAnchor.constraint(greaterThanOrEqualToConstant: pageLeast),
      shows.heightAnchor.constraint(greaterThanOrEqualToConstant: 20)
    ])
    holder.setContentHuggingPriority(.init(1), for: .vertical)
    // the tabs stand whole before what is said beside them
    tabsWide.priority = .defaultHigh
    tabsWide.isActive = true
    wire()
    layForUse()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  private final func wire() {
    for control in [longer, url, status, shows, cancel, same, send] as [NSControl] { control.target = self }
    (url.delegate, status.delegate) = (self, self)
    url.lineBreakMode = .byTruncatingMiddle
    for says in [statusSays, body.says] { says.setContentCompressionResistancePriority(.init(1), for: .horizontal) }
    statusSays.setContentHuggingPriority(.init(1), for: .horizontal)
    (title.words.identifier, shows.identifier) = (.init("networkHeldTitle"), .init("networkHeldReal"))
    longer.toolTip = MVWord("Holds it 30 seconds longer, up to 10 minutes from when it was paused")
    (send.toolTip, same.toolTip) = (MVWord("Send") + " (⌘↩)", MVWord("Sends it as it was, without your changes"))
    fieldNote.identifier = .init("networkFormNote")
    fail.pullsDown = true
    fail.identifier = .init("networkHeldFail")
    fail.setAccessibilityLabel(MVWord("Fail"))
    fail.toolTip = MVWord("Fail it as a rule would, before the app has it")
    fail.addItems(withTitles: [MVWord("Fail")] + RuleForm.fails.map { MVWord($0.1) })
    (fail.target, fail.action) = (self, #selector(failChosen))
    tabs.onChoose = { [weak self] _ in self?.lay() }
    method.onEdit = { [weak self] in self?.edited() }
    headers.onEdit = { [weak self] in self?.headersEdited() }
    query.onEdit = { [weak self] in self?.queryEdited() }
    method.onSubmit = { [weak self] in self?.sendIt() }
    headers.onSubmit = { [weak self] in self?.sendIt() }
    query.onSubmit = { [weak self] in self?.sendIt() }
    body.onEdit = { [weak self] in self?.edited() }
    body.onEscape = { [weak self] in self?.escaped() == true }
    line.onLonger = { [weak self] in self?.askLonger($0) }
    line.onTick = { [weak self] in self?.sayTime() }
  }

  // MARK: What is open

  private final var isAnswer: Bool {
    use == .paused && (entry["holding"] as? NSDictionary)?["at"] as? String == "answer"
  }

  var addressed: Bool { !isAnswer }

  func showEntry(_ entry: [AnyHashable: Any]) {
    let was = self.entry as? [AnyHashable: Any] ?? [:]
    let hold = MVHoldIdentity(entry), before = MVHoldIdentity(was)
    let name = { (one: [AnyHashable: Any]) in one["id"].map { "\($0)" } }
    let isSame = hold == nil && before == nil ? name(entry) == name(was) : hold == before
    self.entry = entry as NSDictionary
    if !isSame { begin(.paused) }
    // a held request is one a rule holds, whatever was open on another
    if hold != nil { use = .paused }
    layForUse()
    if use == .paused { line.start() }
  }

  func showHeld(_ held: [AnyHashable: Any]) {
    // a late request form must never populate the response editor
    let at = (entry["holding"] as? NSDictionary)?["at"] as? String
    if isMine(held), use != .paused || held["at"] as? String == at { fill(held) }
  }

  func showRepeat(_ form: [AnyHashable: Any]) {
    let opens = use != .again || given == nil
    if opens { begin(.again) }
    if isMine(form) { fill(form) }
    // opened by a person to change it: the keyboard starts at its address, and stays as its parts come again
    if opens { url.takeKeyboard(at: 0) }
  }

  func showNew(_ address: String) {
    let isLeft = use == .new && given != nil && draft != shown
    if !isLeft {
      begin(.new)
      fill(["method": "GET", "url": address, "size": 0])
    }
    url.takeKeyboard(at: url.stringValue.utf16.count)
  }

  private final func isMine(_ form: [AnyHashable: Any]) -> Bool {
    form["id"].map { "\($0)" } == entry["id"].map { "\($0)" }
  }

  /// Another request, or the same for something else: nothing of the last stands.
  @nonobjc private final func begin(_ use: EditorUse) {
    self.use = use
    (given, shown, isWaiting, isTried, pasted) = (nil, RequestDraft(), false, false, nil)
    draft = shown
    line.forget()
    why.say(nil)
    layForUse()
  }

  /// The same side of the same request may come again, as Show Real Values asks for it while its time runs: what a
  /// person typed stays, with what was hidden in it shown.
  private final func fill(_ form: [AnyHashable: Any]) {
    let now = RequestDraft(form), isFirst = given == nil
    draft = isFirst ? now : draft.kept(from: shown, to: now)
    (given, shown) = (form, now)
    if isFirst { tabs.chosen = firstTab }
    layForUse()
  }

  /// The tab of what a person most likely changes.
  private final var firstTab: String {
    if use != .new, isAnswer || !shown.body.isEmpty { return bodyTab }
    return use == .new || shown.headers.isEmpty || !query.entries.isEmpty ? queryTab : headersTab
  }

  /// What its fields hold.
  @nonobjc private final var draft: RequestDraft {
    get {
      var all = RequestDraft()
      (all.method, all.url, all.status) = (method.method ?? "", url.stringValue, status.stringValue)
      (all.headerRows, all.body) = (headers.entries, body.string)
      return all
    }
    set {
      // the same text put in a field again would lose the place of a person who types in it
      method.method = newValue.method.isEmpty ? nil : newValue.method
      if url.stringValue != newValue.url { url.stringValue = newValue.url }
      if status.stringValue != newValue.status { status.stringValue = newValue.status }
      body.string = newValue.body
      headers.put(newValue.headerRows)
      query.put(AddressQuery(newValue.url).rows)
    }
  }

  /// A body that is no text, or past what a pause keeps, goes as it was: it is shown so, and not edited.
  private final var isText: Bool {
    given != nil && (given?["body"] is String || (given?["size"] as? NSNumber)?.intValue ?? 0 == 0)
  }

  // MARK: How it stands

  /// Its words and its buttons, by what it is open for.
  private final func layForUse() {
    let isPaused = use == .paused, names = isAnswer ? [headersTab, bodyTab] : [queryTab, headersTab, bodyTab]
    title.show(MVWord(isAnswer ? "Response" : use.names.title), of: isPaused && !isAnswer ? entry : nil)
    send.identifier = .init(use.names.send)
    (longer.isHidden, fail.isHidden, cancel.isHidden) = (!isPaused, !isPaused, isPaused)
    (request.isHidden, answer.isHidden) = (isAnswer, !isAnswer)
    tabs.offer(names)
    if !names.contains(tabs.chosen) { tabs.chosen = bodyTab }
    body.text.setAccessibilityLabel(MVWord(isAnswer ? "Response Body" : "Request Body"))
    // nothing to change until its parts are read: a person's edit is always of what they were shown
    (url.isEnabled, status.isEnabled, method.isEnabled) = (given != nil, given != nil, given != nil)
    body.text.isEditable = isText
    lay()
    sayTime()
  }

  /// What stands of it as a person writes.
  private final func lay() {
    for (name, page) in pages { page.isHidden = name != tabs.chosen }
    tabs.setCount(query.written, of: queryTab)
    tabs.setCount(headers.written, of: headersTab)
    tabsWide.constant = tabs.whole
    let canAct = given != nil && !isWaiting
    for control in [send, same, fail] as [NSControl] { control.isEnabled = canAct }
    same.isHidden = use != .paused || given == nil || draft == shown
    shows.isHidden = use == .new || !(real || shown.isHiding)
    statusSays.stringValue = statusWords(status.stringValue)
    sayWrong()
  }

  // MARK: What is wrong

  @nonobjc private final var problems: [DraftField: String] {
    draft.problems(isAnswer: isAnswer, shown: shown, rows: headers.entries)
  }

  /// What is wrong stands at its field once a person tried to send it, till it is put right.
  private final func sayWrong() {
    let found = isTried ? problems : [:]
    if found.isEmpty { isTried = false }
    let field = [DraftField.status, .method, .url].compactMap { found[$0] }.first
    fieldNote.hint = use == .new && given != nil && draft == shown ? "You can paste a cURL command here" : ""
    fieldNote.say(field.map { .wrong($0) })
    if field == nil, let pasted, pasted.draft == draft { fieldNote.tell(pasted.says, MVQuietColor()) }
    headers.say { found[.header($0)].map { .wrong($0) } }
    body.say(shows: tabs.chosen == bodyTab, wrong: found[.body].map { MVWord($0) })
  }

  var wrong: String {
    let found = isTried ? problems : [:]
    let fields = [DraftField.status, .method, .url] + headers.entries.indices.map { .header($0) } + [.body]
    return fields.compactMap { found[$0] }.first.map { MVWord($0) } ?? why.said
  }

  /// The first field with something wrong in it is brought into sight, with the keyboard in it. Only what is wrong is
  /// announced, and never what the field holds.
  private final func isReady() -> Bool {
    let found = problems
    if found.isEmpty { return true }
    isTried = true
    if found[.status] != nil {
      window?.makeFirstResponder(status)
    } else if found[.method] != nil {
      window?.makeFirstResponder(method.field)
    } else if found[.url] != nil {
      window?.makeFirstResponder(url)
    } else if let row = headers.entries.indices.first(where: { found[.header($0)] != nil }) {
      tabs.chosen = headersTab
      lay()
      headers.focus(row)
    } else {
      tabs.chosen = bodyTab
      window?.makeFirstResponder(body.text)
    }
    lay()
    MVAnnounce(wrong)
    return false
  }

  // MARK: What a person types

  func controlTextDidChange(_ note: Notification) {
    if note.object as? NSTextField === url {
      if use == .new, let command = curlRequest(in: url.stringValue) {
        take(command)
        return
      }
      query.put(AddressQuery(url.stringValue).rows)
    }
    edited()
  }

  /// A cURL command in the address is the whole request it makes: each of its parts goes to its own field.
  @nonobjc private final func take(_ command: CurlRequest) {
    draft = command.draft
    pasted = (draft, command.says)
    // the keyboard stays in the address, over what else came with it
    let more = draft.headers.isEmpty || !query.entries.isEmpty ? queryTab : headersTab
    tabs.chosen = draft.body.isEmpty ? more : bodyTab
    edited()
    MVAnnounce(command.says)
  }

  private final func edited() {
    why.say(nil)
    lay()
  }

  private final func queryEdited() {
    url.stringValue = AddressQuery(url.stringValue).address(with: query.entries)
    edited()
  }

  /// Headers pasted in the place of a name, a line each, are rows of their own; and a name typed with its colon goes on
  /// in the value.
  private final func headersEdited() {
    if let (rows, last) = RequestDraft.spread(headers.entries) {
      headers.entries = rows
      headers.focus(last, inValue: true)
    }
    edited()
  }

  // MARK: What sends it

  private func submitted(_: Any?) { sendIt() }

  /// ⌘Return sends what is written here, wherever in the window the keyboard is. While it cannot go the key does
  /// nothing, and never goes on to Repeat, which would send the request as it was.
  override open func performKeyEquivalent(with event: NSEvent) -> Bool {
    let held = event.modifierFlags.intersection([.command, .shift, .option, .control])
    let isReturn = held == .command && event.charactersIgnoringModifiers == "\r"
    if !isReturn || isHiddenOrHasHiddenAncestor { return super.performKeyEquivalent(with: event) }
    sendIt()
    return true
  }

  /// What the editor holds: the parent sends on only what changed of what it showed.
  private final func sendIt() {
    // Return in a field reaches this even while its button is disabled
    if given == nil || isWaiting || !isReady() { return }
    tell(draft.form(isAnswer: isAnswer, isText: isText))
  }

  private func sendSame(_: Any?) { tell([:]) }

  private func failChosen(_: Any?) {
    let at = fail.indexOfSelectedItem - 1
    if RuleForm.fails.indices.contains(at) { tell(["fail": RuleForm.fails[at].0]) }
  }

  private final func tell(_ more: [AnyHashable: Any]) {
    guard let given, !isWaiting, let onSend else { return }
    var control = more
    (control["op"], control["name"], control["id"]) = ("control", use.names.control, given["id"])
    // what is typed is an edit of what was shown, hidden or real, which the switch may have left since
    if given["real"] as? Bool == true { control["real"] = true }
    isWaiting = true
    why.say(nil)
    lay()
    sayTime()
    onSend(control)
  }

  func answered(_ answer: [AnyHashable: Any]) -> Bool {
    let isMine = use == .new ? answer["new"] as? Bool == true : answer["id"] != nil && isMine(answer)
    if !isWaiting || !isMine { return false }
    isWaiting = false
    if answer["ok"] as? Bool == true {
      // sent: the next begins anew. What was paused goes from the list by itself
      if use != .paused { given = nil }
      return true
    }
    why.say(.wrong(MVSentence(answer["text"] as? String ?? "")))
    MVAnnounce(why.said)
    lay()
    sayTime()
    return true
  }

  /// Closed with nothing sent.
  private func cancelled(_: Any?) {
    given = nil
    onSend?([:])
  }

  /// Esc is its Cancel, where it has one.
  private final func escaped() -> Bool {
    if use == .paused { return false }
    cancelled(nil)
    return true
  }

  override open func cancelOperation(_: Any?) { _ = escaped() }

  // MARK: Real values

  private final func turnedReal() {
    shows.state = real ? .on : .off
    // a held request's parts are asked for again by the list, once for each pause; one to send again, by its editor
    if use == .again, let id = given?["id"] { onSend?(["op": "control", "name": "networkRepeatForm", "id": id]) }
    lay()
  }

  /// The pane turns them on or off, and says so back: the switch wears what it says, not the click.
  private func realChosen(_: Any?) {
    shows.state = real ? .on : .off
    onReal?()
  }

  // MARK: Its time

  private var editing: Bool { isTypedIn }

  /// Its holder holds it `ms` longer: the list says its new time as the holder takes it.
  private final func askLonger(_ ms: Double) {
    guard use == .paused, !isWaiting, let id = given?["id"] else { return }
    onSend?(["op": "control", "name": "networkHoldLonger", "id": id, "ms": ms])
  }

  private func longerChosen(_: Any?) { askLonger(longerMs) }

  var said: String { line.said }

  private final func sayTime() {
    let until = (entry["holding"] as? NSDictionary)?["until"] as? String ?? ""
    var state = EditorState(use: use, isAnswer: isAnswer, isLoading: given == nil, isWaiting: isWaiting, until: until)
    state.isTyping = given != nil && !isWaiting && editing
    state.most = (given?["most"] as? NSNumber)?.doubleValue ?? 0
    longer.isEnabled = line.say(state) && given != nil && !isWaiting
  }
}
