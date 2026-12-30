// A rule open in the card's place: its form, or its text for a person who takes it to an agent; which of the requests
// listed it would take, asked of the parent as a person types; and Save, dim while the rule cannot be set. Nothing a
// person typed goes without a question, and a rule the parent refuses stays open as it was typed.
import AppKit

/// How long after the last key the parent is asked what the rule takes, and after a list that grows.
private let tryAfter = 0.25, listAfter = 1.0
private let pageEdge = 2.0

/// A rule as the parent lists it.
struct RuleTold {
  let all: NSDictionary
  init(_ all: NSDictionary) {
    self.all = all
    form = RuleForm(all["form"])
  }
  let form: RuleForm?
  var id: String? { all["id"] as? String }
  var line: String { all["rule"] as? String ?? "" }
  var isOff: Bool { all["off"] as? Bool ?? false }
  /// The line of one an older parent told, or one with a word this window does not know.
  var sentence: String { form?.sentence ?? line }
}

final class RuleEditor: NSStackView {
  var onSend: (([AnyHashable: Any]) -> Void)?
  /// The form closed, whichever way; and the requests it takes changed.
  var onClosed: (() -> Void)?
  var onTakes: ((Set<String>?) -> Void)?
  /// The rules as they are listed now, for the one that hides this.
  var rules: [RuleTold] = []
  private(set) var isOpen = false, isFromRequest = false
  /// Its rule went from the list by another's doing.
  private(set) var isMoved = false
  var off: String? {
    didSet { if off != oldValue { enable() } }
  }
  var listed: [String] = [] {
    didSet {
      if listed == oldValue || !isOpen { return }
      sayTakes()
      ask(after: listAfter)
    }
  }

  let fields = RuleFormView()
  private let title = MVText("New Rule", .strong), maker = MVContentText("", .sub)
  private let movedNote = MVPaneNote(
    "This rule was changed elsewhere. What you typed is kept: save it again, or leave it.")
  private lazy var moved = NSStackView(views: [movedNote])
  /// What the rule does as it now stands, and what keeps it from being saved.
  private let effect = RuleNote(under: false), why = RuleNote(under: false)
  private let more = MVSymbolButton(
    named: "networkRuleMore", symbol: "ellipsis.circle", size: 15, label: "More", target: NSNull(),
    action: #selector(openMore(_:)))
  private var text = NSTextView()
  private var well = NSView()
  /// The fields scroll where the window is too short for them all, and the buttons under them stay in sight.
  private lazy var page = rulePage(fields, edge: pageEdge)
  private let remove = MVPlaceButton("Delete…", "networkRuleRemove", NSNull(), #selector(removeRule))
  private let twice = MVPlaceButton("Duplicate", "networkRuleDuplicate", NSNull(), #selector(duplicate))
  private let cancel = MVPlaceButton("Cancel", "networkRuleCancel", NSNull(), #selector(leaveNow))
  private let save = MVPlacePrimary("Save", "networkRuleSave", NSNull(), #selector(saveRule))

  /// The rule open, by its name: none while a new one is written.
  private var id: String?
  /// What the form held as it opened, and its text as it was last shown.
  private var opened: NSDictionary = [:], openedText = ""
  /// Its text stands in the place of its fields; the fields hold the rule, every word of it; and the form that a text
  /// typed over makes, as the parent read it.
  private var isAsText = false, isInFields = true
  private var read: RuleForm?
  /// The line the parent last made of the form, what it found wrong with it, and the requests it takes.
  private var line: String?, wrong: String?, takes: Set<String>?, unsure = 0, hiddenBy: String?
  /// Sent and not answered yet, with the turn its answer carries; and what is done once it is saved.
  private var isWaiting = false, saves = 0
  private var afterSave: (() -> Void)?
  private var turn = 0
  private var timer: Timer?

  init() {
    super.init(frame: .zero)
    text = MVNetworkEditor("Rule", "networkRule", &well)
    text.delegate = self
    for button in [remove, twice, cancel, save, more] as [NSControl] { button.target = self }
    save.keyEquivalent = "\r"
    save.keyEquivalentModifierMask = .command
    save.toolTip = MVWord("Save") + " (⌘↩)"
    movedNote.maximumNumberOfLines = 0
    movedNote.textColor = MVInkColor()
    maker.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    fields.onEdit = { [weak self] in self?.edited() }
    fields.onSubmit = { [weak self] in self?.saveRule() }
    let head = MVPaneFoot([title, maker], [more]), foot = MVPaneFoot([remove], [twice, cancel, save])
    movedNote.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    moved.distribution = .fill
    // what stands over and under the fields begins and ends where they do
    effect.identifier = .init("networkRuleEffect")
    for row in [head, moved, effect, why, foot] { (row.edgeInsets.left, row.edgeInsets.right) = (pageEdge, pageEdge) }
    let column = ruleColumn([head, moved, page, well, effect, why, foot], 10)
    MVPinEdges(column, self)
    well.setContentHuggingPriority(.init(1), for: .vertical)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  // MARK: What is open

  /// A rule of the list, or a new one: filled with `form` where it is made of something.
  func open(
    _ rule: RuleTold?, form: RuleForm? = nil, line: String? = nil, isFromRequest: Bool = false, lacks: String? = nil
  ) {
    let form = rule.map(\.form) ?? (line == nil ? form ?? .fresh : form)
    (id, isOpen, self.isFromRequest, isMoved, isWaiting) = (rule?.id, true, isFromRequest, false, false)
    (self.line, wrong, takes, hiddenBy, read, afterSave) = (rule?.line ?? line, nil, nil, nil, nil, nil)
    unsure = 0
    maker.stringValue = (rule?.all["by"] as? String).map { MVFormat("by %@", [$0]) } ?? ""
    isInFields = form != nil
    fields.form = form.map(withItsText) ?? RuleForm()
    opened = fields.form.told
    // a rule with a word this window has no place for is its text, whole
    turnText(!isInFields)
    fields.lacks(lacks)
    page.contentView.scroll(to: .zero)
    page.reflectScrolledClipView(page.contentView)
    lay()
    sayTakes()
    ask(after: 0)
  }

  /// A long body the parent keeps in a file of its own is the person's text all the same.
  private func withItsText(_ form: RuleForm) -> RuleForm {
    let own = "/mock [0-9a-f]{12}\\.(json|txt)$"
    guard let file = form.file, file.range(of: own, options: .regularExpression) != nil else { return form }
    guard let text = ruleText(ofFile: file) else { return form }
    var form = form
    (form.file, form.body) = (nil, text)
    return form
  }

  /// The rules were told again: the one open is followed by its name, and one that is gone is kept as a new one.
  func follow(_ rules: [RuleTold]) {
    self.rules = rules
    if isOpen { sayEffect() }
    guard isOpen, let id, !isWaiting, !rules.contains(where: { $0.id == id }) else { return }
    self.id = nil
    isMoved = true
    lay()
  }

  /// A person typed in its text, and that is the rule.
  private var isTyped: Bool { isAsText && text.string.trimmed != openedText }

  /// A person changed something in it.
  var isChanged: Bool { isOpen && (isTyped || fields.form.told != opened) }

  var form: NSDictionary? { isOpen ? fields.form.told : nil }

  private func lay() {
    title.stringValue = MVWord(id == nil ? "New Rule" : "Change This Rule")
    moved.isHidden = !isMoved
    // a copy, and one taken out elsewhere and kept, are the person's own
    maker.isHidden = id == nil
    remove.isHidden = id == nil
    twice.isHidden = id == nil
    enable()
  }

  private var canSave: Bool {
    if off != nil || isWaiting || wrong != nil { return false }
    return isAsText ? !text.string.trimmed.isEmpty : fields.form.problems.isEmpty
  }

  private func enable() {
    save.isEnabled = canSave
    remove.isEnabled = !isWaiting
    twice.isEnabled = !isAsText
    // what the parent alone could tell is wrong is said here, as its words name the field
    why.say((wrong.map { .wrong(MVSentence($0)) }) ?? off.map { .lacks($0) })
  }

  // MARK: What a person does

  private func edited() {
    (wrong, line) = (nil, isAsText ? line : nil)
    enable()
    // a text is a rule once the parent has read it, a moment later
    if !isAsText { sayEffect() }
    ask(after: tryAfter)
  }

  @objc func saveRule() {
    if !isOpen || !canSave { return }
    // the rule as it was is set already
    if id != nil, !isChanged {
      close()
      return
    }
    let isText = isTyped || !isInFields
    var more: [AnyHashable: Any] = isText ? ["rule": text.string.trimmed] : ["form": fields.form.told]
    if let id { more["id"] = id }
    saves += 1
    more["turn"] = saves
    isWaiting = true
    enable()
    send("networkRuleSave", more)
  }

  /// The parent's answer to a rule sent: set, the form closes; refused, it stands as it was typed, and the window's
  /// foot says why. One to a Save before it, of a form left since, is not this one's.
  func answered(_ isSet: Bool, turn: Int) {
    guard isWaiting, turn == saves else { return }
    isWaiting = false
    let then = afterSave
    afterSave = nil
    if isSet {
      close()
      then?()
    } else {
      follow(rules)
      enable()
    }
  }

  @objc private func removeRule() {
    if let id, let rule = rules.first(where: { $0.id == id }) { askToRemove(rule) }
  }

  /// A rule goes once a person says so, from this form or from its row, with what was typed here where it is the one
  /// open. Return says neither.
  func askToRemove(_ rule: RuleTold) {
    guard let id = rule.id, let window, window.attachedSheet?.identifier != Self.sheet else { return }
    let alert = NSAlert(), losing = isOpen && self.id == id && isChanged
    alert.messageText = MVWord("Delete this rule?")
    alert.informativeText = [
      rule.sentence,
      MVWord("The capture stops using it, and it cannot be brought back.")
        + (losing ? " " + MVWord("What you changed in it will be lost too.") : "")
    ].joined(separator: "\n\n")
    let yes = alert.addButton(withTitle: MVWord("Delete"))
    yes.identifier = .init("networkRuleRemoveGo")
    yes.hasDestructiveAction = true
    yes.keyEquivalent = ""
    MVAlertCancel(alert, "networkRuleRemoveCancel")
    alert.window.identifier = Self.sheet
    alert.beginSheetModal(for: window) { [weak self] answer in
      guard let self, answer == .alertFirstButtonReturn else { return }
      // one told while it was asked can have opened another form here, which stays
      if isOpen, self.id == id { close() }
      send("networkRuleRemove", ["id": id])
    }
  }

  @objc private func duplicate() {
    id = nil
    isMoved = false
    lay()
    ask(after: 0)
  }

  @objc func leaveNow() { leave {} }

  /// Closed, `then` done after: asked first where a person changed something in it.
  func leave(_ then: @escaping () -> Void) {
    guard isChanged, let window else {
      close()
      then()
      return
    }
    if window.attachedSheet?.identifier == Self.sheet { return }
    let alert = NSAlert(), saves = canSave
    alert.messageText = MVWord("Close this rule without saving it?")
    alert.informativeText = MVWord("What you changed in it will be lost.")
    if saves { alert.addButton(withTitle: MVWord("Save")).identifier = .init("networkRuleLeaveSave") }
    let drop = alert.addButton(withTitle: MVWord("Close Without Saving"))
    drop.identifier = .init("networkRuleLeaveDrop")
    drop.hasDestructiveAction = true
    MVAlertCancel(alert, "networkRuleLeaveCancel")
    alert.window.identifier = Self.sheet
    alert.beginSheetModal(for: window) { [weak self] answer in
      guard let self else { return }
      if answer == (saves ? .alertSecondButtonReturn : .alertFirstButtonReturn) {
        close()
        then()
      } else if saves, answer == .alertFirstButtonReturn {
        afterSave = then
        saveRule()
      }
    }
  }

  /// Either question of a rule's: one stands at a time.
  private static let sheet = NSUserInterfaceItemIdentifier("networkRuleAsks")

  private func close() {
    timer?.invalidate()
    (isOpen, takes, turn) = (false, nil, turn + 1)
    onTakes?(nil)
    onClosed?()
  }

  private func send(_ name: String, _ more: [AnyHashable: Any]) {
    onSend?(["op": "control", "name": name].merging(more) { first, _ in first })
  }

  /// A new rule waits for its host; one made of a request for what it answers.
  func focus() {
    let first = isAsText ? text : fields.first
    window?.makeFirstResponder(first)
    // in a low window it stands under the fields that are filled
    window?.layoutIfNeeded()
    first.scrollToVisible(first.bounds.insetBy(dx: 0, dy: -10))
  }

  override func cancelOperation(_: Any?) { leaveNow() }
}

/// Which requests it takes, as the parent counts them.
extension RuleEditor {
  private func ask(after seconds: TimeInterval) {
    timer?.invalidate()
    if seconds == 0 {
      askNow()
      return
    }
    timer = .scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.askNow() }
    }
  }

  private func askNow() {
    turn += 1
    let isText = isTyped || !isInFields
    guard isOpen, isText ? !text.string.trimmed.isEmpty : fields.form.problems.isEmpty else {
      (takes, line, hiddenBy) = (nil, nil, nil)
      sayTakes()
      return
    }
    var more: [AnyHashable: Any] = ["turn": turn]
    if isText { more["rule"] = text.string.trimmed } else { more["form"] = fields.form.told }
    if let id { more["id"] = id }
    send("networkRuleTry", more)
  }

  /// An answer to a form typed over since is another's.
  func tried(_ told: NSDictionary) {
    guard isOpen, told["turn"] as? Int == turn else { return }
    wrong = told["wrong"] as? String
    takes = (told["ids"] as? [NSNumber]).map { Set($0.map(\.stringValue)) }
    unsure = told["unsure"] as? Int ?? 0
    hiddenBy = told["hiddenBy"] as? String
    line = told["rule"] as? String ?? line
    read = RuleForm(told["form"])
    sayTakes()
    enable()
  }

  /// What it does, in one line: nothing yet while it is no rule or one that is off, and unsaid where it is a text with
  /// a word this window does not know.
  private func sayEffect() {
    let isText = isTyped || !isInFields, form = isText ? read : fields.form
    if wrong != nil || (isText ? text.string.trimmed.isEmpty : !fields.form.problems.isEmpty) {
      let field = "No effect yet: a field above is empty or wrong"
      effect.tell(MVWord(isText ? "No effect yet: the text is not a rule" : field), MVQuietColor())
      return
    }
    let isOff = rules.contains { $0.id == id && $0.id != nil && $0.isOff }, says = form?.effect ?? ""
    if isOff, !says.isEmpty {
      effect.tell(MVFormat("Off now: %@", [says]), MVQuietColor())
    } else {
      effect.tell(says)
    }
  }

  private func sayTakes() {
    sayEffect()
    let taken = takes?.intersection(listed)
    var notes: [String] = []
    if let hiddenBy, let above = rules.first(where: { $0.id == hiddenBy }) {
      notes.append(MVFormat("Never used: this rule above takes them first: %@", [above.sentence]))
    }
    if unsure > 0 {
      let words = "%@ more may match: their headers or bodies were not saved"
      notes.append(MVFormat(words, [MVCount(UInt(unsure))]))
    }
    fields.matches.say(taken?.count, of: listed.count, notes: notes)
    onTakes?(isOpen ? taken : nil)
  }
}

/// The rule as its text, for a person who gives it to an agent or has one of an agent's.
extension RuleEditor: NSTextViewDelegate, NSMenuItemValidation {
  /// More: the text in place of the fields and back, and a copy of it.
  var moreMenu: NSMenu {
    let menu = NSMenu()
    menu.addItem(withTitle: MVWord("As Text"), action: #selector(turnAsText), keyEquivalent: "").target = self
    menu.addItem(withTitle: MVWord("Copy as Text"), action: #selector(copyText), keyEquivalent: "").target = self
    return menu
  }

  @objc private func openMore(_ sender: NSView) {
    popMenu(moreMenu, under: sender)
  }

  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    if item.action == #selector(turnAsText) {
      item.state = isAsText ? .on : .off
      return isAsText ? hasFields : line != nil
    }
    return line != nil
  }

  /// Its text reads as a rule every word of which the form has a place for.
  private var hasFields: Bool { isTyped ? read != nil && wrong == nil : isInFields }

  @objc func turnAsText() {
    if isAsText, !hasFields { return }
    // what was typed as text is a change of the form it stands in from here
    if isTyped, let read { (fields.form, isInFields) = (read, true) }
    turnText(!isAsText)
    enable()
    focus()
  }

  private func turnText(_ asText: Bool) {
    isAsText = asText
    if asText {
      openedText = (line ?? "").trimmed
      text.string = openedText
      read = nil
    }
    page.isHidden = asText
    well.isHidden = !asText
  }

  @objc private func copyText() {
    guard let line else { return }
    MVCopyText(isAsText ? text.string : line, MVPlaceBoard())
    if let window { MVToast(window, MVWord("Copied"), nil, nil) }
  }

  func textDidChange(_: Notification) { edited() }
}
