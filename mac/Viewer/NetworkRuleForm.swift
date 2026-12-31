// The form of a rule, in one column: when a request is what it takes, and what then happens. Every field has a name
// at its left and says under it what keeps the rule from being saved; what the rule says that no field has is shown as
// it is, and kept.
import AppKit

private let numberWide = 72.0

/// One of the things a rule may do: as the menu names it and says it under the pointer, and the fields it has.
private struct RuleDeed {
  let does: RuleForm.Does, title: String, tip: String, part: NSView?

  init(_ does: RuleForm.Does, _ title: String, _ tip: String, _ part: NSView?) {
    (self.does, self.title, self.tip, self.part) = (does, title, tip, part)
  }
}

final class RuleFormView: NSStackView {
  var onEdit: (() -> Void)?
  var onSubmit: (() -> Void)?
  /// The hosts of the capture, to choose from.
  var hosts: [String] = [] {
    didSet { hostChoice.isHidden = hosts.isEmpty }
  }
  /// Which of the requests listed it takes, under what it asks of them.
  let matches = RuleMatches()

  /// What it was given last: the words no field has stay from there.
  private var given = RuleForm()
  /// What the capture lacks of the body the answer was made of.
  private var lacking: String?
  /// How many answers were asked of the parent, each by its number.
  private var asks = 0
  /// How long it pauses, as its field was filled with it.
  private var givenPause = ""

  private let method = MethodChoice("networkRuleMethod", other: "networkRuleOtherMethod", any: "Any", wide: 110)
  private let host = RuleFormView.field("networkRuleHost", "api.example.com", "Host"), hostNote = RuleNote()
  private let hostChoice = MVSymbolButton(
    named: "networkRuleHosts", symbol: "chevron.down", size: 11, label: "Hosts of the capture", target: NSNull(),
    action: #selector(offerHosts(_:)))
  private let path = RuleFormView.field("networkRulePath", "/v1/items/*", "Path")
  private let pathNote = RuleNote("* stands for any part")
  private let conditions = RuleRows(
    "networkRuleCondition",
    kinds: [
      RuleRowKind(key: "query", title: "Query item", name: "Name", value: "Value"),
      RuleRowKind(key: "header", title: "Header", name: "Name", value: "Value, * for any part"),
      RuleRowKind(key: "text", title: "Body contains", name: nil, value: "Text"),
      RuleRowKind(key: "value", title: "Body value", name: "items[0].name", value: "Value"),
      RuleRowKind(key: "operation", title: "Operation", name: nil, value: "GetCart")
    ], add: "Add Condition")
  private let also = MVContentText("", .callout)
  private lazy var alsoLine = ruleLine(ruleName("Also"), [also])

  private let does = NSPopUpButton()
  private let answer = RuleAnswer()
  private let changes = RuleRows(
    "networkRuleChange",
    kinds: [
      RuleRowKind(key: "value", title: "Response value", name: "items[0].name", value: "New value"),
      RuleRowKind(key: "answer", title: "Response header", name: "Name", value: "New value"),
      RuleRowKind(key: "request", title: "Request header", name: "Name", value: "New value"),
      RuleRowKind(key: "status", title: "Status", name: nil, value: "200")
    ], add: "Add Change")
  private let changesNote = RuleNote()
  private let fail = NSPopUpButton()
  private let to = RuleFormView.field("networkRuleTo", "staging.example.com", "Another Host")
  private let toNote = RuleNote("Cookies and tokens go there too.")
  private let pauses = NSPopUpButton()
  private let hold = RuleFormView.field("networkRuleHoldMs", "30", "For"), holdNote = RuleNote()
  private let delay = RuleFormView.field("networkRuleDelay", "0", "Delay in ms"), delayNote = RuleNote()
  private let often = NSPopUpButton()
  private let times = RuleFormView.field("networkRuleTimes", "1", "Times"), timesNote = RuleNote()
  private lazy var timesPlate = rulePlate(times, wide: 48)
  private let timesWord = MVText("times", .callout)
  /// Each thing a rule may do, with its fields: only those of the one chosen stand.
  private var deeds: [RuleDeed] = []
  /// A person turned to an answer that the parent is to give.
  var onLike: (([AnyHashable: Any]) -> Void)?
  /// Beside Answer, the answer of the request that worked, where the rule is made of one that did not.
  var like: RuleLike? {
    didSet { offerLike() }
  }

  private static func field(_ name: String, _ holds: String, _ label: String) -> NSTextField {
    MVSendField(name, holds, label, NSNull(), #selector(submitted))
  }

  init() {
    super.init(frame: .zero)
    fillChoices()
    let columns = [asking, doing]
    let column = ruleColumn(columns, 14)
    column.insertArrangedSubview(MVSeparator(), at: 1)
    MVPinEdges(column, self)
    for field in [host, path, to, hold, delay, times] { (field.target, field.delegate) = (self, self) }
    for rows in [conditions, changes] {
      rows.onEdit = { [weak self] in self?.edited() }
      rows.onSubmit = { [weak self] in self?.onSubmit?() }
    }
    method.onEdit = { [weak self] in self?.edited() }
    method.onSubmit = { [weak self] in self?.onSubmit?() }
    answer.onEdit = { [weak self] in self?.edited() }
    answer.onSubmit = { [weak self] in self?.onSubmit?() }
    hostChoice.target = self
    hostChoice.isHidden = true
    lay()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// When a request is this.
  private var asking: NSStackView {
    also.maximumNumberOfLines = 0
    also.lineBreakMode = .byWordWrapping
    also.isSelectable = true
    also.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    alsoLine.toolTip = MVWord("The rule says this too. The form has no field for it, and keeps it as it is.")
    let methodLine = ruleLine(ruleName("Method"), [method, NSView()])
    let hostLine = ruleLine(ruleName("Host"), [rulePlate(host, end: hostChoice)])
    let pathLine = ruleLine(ruleName("Path"), [rulePlate(path)])
    return ruleColumn([
      MVText("When a request is", .strong), methodLine, ruleColumn([hostLine, hostNote], ruleWrongGap),
      ruleColumn([pathLine, pathNote], ruleWrongGap), conditions, alsoLine, matches
    ], ruleRowGap)
  }

  /// What then happens.
  private var doing: NSStackView {
    let ms = MVText("ms", .callout), seconds = MVText("seconds", .callout)
    toNote.identifier = .init("networkRuleToNote")
    let toLine = ruleColumn([ruleLine(ruleName("Host"), [rulePlate(to)]), toNote], ruleWrongGap)
    let holdLine = ruleLine(ruleName("For"), [rulePlate(hold, wide: numberWide), seconds, NSView()])
    deeds = [
      RuleDeed(.answer, "Answer", "Answers in the server's place, with this status and body", answer),
      RuleDeed(
        .change, "Change", "Lets the server answer, and changes what it said or what it was asked",
        ruleColumn([changes, changesNote], ruleWrongGap)),
      RuleDeed(
        .fail, "Fail", "Fails it as the network would, before the app has an answer",
        ruleLine(ruleName("Failure"), [fail, NSView()])),
      RuleDeed(.send, "Send to Another Host", "Sends it to another host, the rest of its address kept", toLine),
      RuleDeed(
        .pause, "Pause", "Pauses it until you continue it, or the time passes",
        ruleColumn([
          ruleLine(ruleName("Pause"), [pauses, NSView()]), ruleColumn([holdLine, holdNote], ruleWrongGap)
        ], ruleRowGap)),
      RuleDeed(.wait, "Only Wait", "Only waits the delay before it goes on as it was", nil)
    ]
    for (at, one) in deeds.enumerated() {
      does.addItem(withTitle: MVWord(one.title))
      does.lastItem?.toolTip = MVWord(one.tip)
      does.lastItem?.tag = at
    }
    let then = MVText("Then", .strong)
    then.widthAnchor.constraint(equalToConstant: ruleNameWide).isActive = true
    let delayLine = ruleLine(ruleName("Delay"), [rulePlate(delay, wide: numberWide), ms, NSView()])
    let oftenLine = ruleLine(ruleName("How often"), [often, timesPlate, timesWord, NSView()])
    return ruleColumn([ruleLine(then, [does, NSView()])] + deeds.compactMap(\.part) + [
      ruleColumn([delayLine, delayNote], ruleWrongGap), ruleColumn([oftenLine, timesNote], ruleWrongGap)
    ], ruleRowGap)
  }

  private func fillChoices() {
    fill(does, "networkRuleDoes", "Does", [])
    fill(fail, "networkRuleFail", "Failure", RuleForm.fails.map { MVWord($0.1) })
    fill(pauses, "networkRulePauses", "Pause", ["Request", "Response"].map { MVWord($0) })
    fill(often, "networkRuleOften", "How often", ["Every time", "The first"].map { MVWord($0) })
  }

  private func fill(_ choice: NSPopUpButton, _ name: String, _ label: String, _ titles: [String]) {
    choice.identifier = .init(name)
    choice.setAccessibilityLabel(MVWord(label))
    choice.addItems(withTitles: titles)
    (choice.target, choice.action) = (self, #selector(chosen))
  }

  private var deed: RuleForm.Does { deeds[does.selectedItem?.tag ?? 0].does }

  /// What stands of it, by what is chosen in it.
  private func lay() {
    for one in deeds { one.part?.isHidden = one.does != deed }
    timesPlate.isHidden = often.indexOfSelectedItem != 1
    timesWord.isHidden = timesPlate.isHidden
    alsoLine.isHidden = given.also.isEmpty
  }
}

/// The form's fields as a rule, and a rule in them.
extension RuleFormView {
  var form: RuleForm {
    get {
      var form = given
      form.method = method.method
      form.host = host.stringValue
      form.path = said(path)
      form.conditions = conditions.entries
      form.does = deed
      answer.read(into: &form)
      form.changes = changes.entries
      form.fail = RuleForm.fails[max(0, fail.indexOfSelectedItem)].0
      form.to = said(to)
      form.pausesAnswer = pauses.indexOfSelectedItem == 1
      form.holdMs = hold.stringValue == givenPause ? given.holdMs : Self.milliseconds(hold.stringValue)
      form.delayMs = said(delay)
      form.times = often.indexOfSelectedItem == 1 ? said(times) ?? "" : nil
      return form
    }
    set {
      given = newValue
      method.method = newValue.method
      host.stringValue = newValue.host
      path.stringValue = newValue.path ?? ""
      // a pattern among the words with no field says the path
      path.isEnabled = !newValue.byPattern
      conditions.entries = newValue.conditions
      also.stringValue = newValue.also.joined(separator: "\n")
      does.selectItem(withTag: deeds.firstIndex { $0.does == newValue.does } ?? 0)
      if deed == .answer, like?.isChosen == true { does.select(likeItem) }
      answer.show(newValue)
      changes.entries = newValue.changes
      fail.selectItem(at: RuleForm.fails.firstIndex { $0.0 == newValue.fail } ?? 0)
      to.stringValue = newValue.to ?? ""
      pauses.selectItem(at: newValue.pausesAnswer ? 1 : 0)
      givenPause = newValue.holdMs.map(Self.seconds) ?? ""
      hold.stringValue = givenPause
      delay.stringValue = newValue.delayMs ?? ""
      often.selectItem(at: newValue.times == nil ? 0 : 1)
      times.stringValue = newValue.times ?? ""
      lay()
      say(newValue.problems)
    }
  }

  private func said(_ field: NSTextField) -> String? { field.stringValue.isEmpty ? nil : field.stringValue }

  /// A pause is written in seconds: what is no number stays as it was typed, to be said wrong.
  private static func milliseconds(_ seconds: String) -> String? {
    if seconds.trimmed.isEmpty { return nil }
    let number = Double(seconds.trimmed.replacingOccurrences(of: ",", with: "."))
    return number.flatMap { Int(exactly: ($0 * 1000).rounded()) }.map(String.init) ?? seconds
  }

  private static func seconds(_ milliseconds: String) -> String {
    guard let number = Int(milliseconds) else { return milliseconds }
    return number.isMultiple(of: 1000) ? String(number / 1000) : String(Double(number) / 1000)
  }

  /// What keeps it from being saved, each beside its field.
  func say(_ problems: [RuleField: RuleProblem]) {
    hostNote.say(problems[.host])
    pathNote.say(problems[.path])
    conditions.say { problems[.condition($0)] }
    answer.say(problems)
    changes.say { problems[.change($0)] }
    changesNote.say(problems[.changes])
    toNote.say(problems[.to])
    holdNote.say(problems[.hold])
    delayNote.say(problems[.delay])
    timesNote.say(problems[.times])
  }

  /// The field a person writes in first: the host of a new rule, else what the rule answers or does.
  var first: NSView {
    if host.stringValue.isEmpty { return host }
    return deed == .answer ? answer.first : deed == .send ? to : host
  }

  /// The first field that keeps it from being a rule, from the top, once a person has tried to save it: what each wants
  /// is said in red then, as they meant it as done.
  func tried() -> NSView? {
    let problems = form.problems
    guard let first = problems.keys.min(by: { $0.place < $1.place }) else { return nil }
    say(problems.mapValues(\.tried))
    switch first {
    case .condition(let at): return conditions.field(of: at)
    case .change(let at): return changes.field(of: at)
    case .header(let at): return answer.field(ofHeader: at)
    default:
      let own: [RuleField: NSView] = [
        .host: host, .path: path, .status: answer.first, .changes: changes, .to: to, .hold: hold, .delay: delay,
        .times: times
      ]
      return own[first]
    }
  }

  /// What the capture kept of the body the rule was made of: a `part`, or `none`.
  func lacks(_ kept: String?) {
    lacking = kept
    answer.lacks(kept)
  }

  /// A file the rule answers with, as a person chose it.
  func use(_ path: String) { answer.use(path) }

  private func edited() {
    say(form.problems)
    onEdit?()
  }

  @objc private func chosen() {
    if deed == .answer { turnLike(does.selectedItem === likeItem) }
    lay()
    if !timesPlate.isHidden, times.stringValue.isEmpty { times.stringValue = "1" }
    edited()
  }

  @objc private func submitted() { onSubmit?() }

  private var likeItem: NSMenuItem? { does.menu?.items.first { $0.representedObject is String } }

  /// Its choice after Answer, which it is a way of; and gone with the form it was offered for.
  private func offerLike() {
    let item = likeItem
    guard let like else {
      if let item { does.menu?.removeItem(item) }
      return
    }
    let title = MVFormat("Answer Like #%@", [like.worked]), shown = item ?? NSMenuItem()
    (shown.title, shown.representedObject) = (title, like.worked)
    shown.toolTip = MVWord("Answers with what the last request like it that worked got")
    if item == nil { does.menu?.insertItem(shown, at: 1) }
    if deed == .answer { does.select(like.isChosen ? shown : does.menu?.item(at: 0)) }
  }

  /// From the one answer to the other: what stood is kept as it was left, and one not here yet is asked for.
  private func turnLike(_ isLike: Bool) {
    guard var like, like.isChosen != isLike else { return }
    asks += 1
    let turned = like.turn(leaving: (form, lacking), asking: asks)
    self.like = like
    if let ask = turned.ask { onLike?(ask) }
    guard let shown = turned.shown else { return }
    answer.show(shown.form)
    lacks(shown.lacks)
  }

  /// The answer asked for has come: it takes the fields, and the rest of the form stays as a person has it.
  func take(_ answered: RuleForm, lacks: String?) {
    form = form.answering(as: answered)
    self.lacks(lacks)
    edited()
  }

  /// The capture's hosts, the one written checked.
  var hostMenu: NSMenu {
    let menu = NSMenu()
    for one in hosts {
      let item = menu.addItem(withTitle: one, action: #selector(hostChosen(_:)), keyEquivalent: "")
      item.target = self
      item.state = one == host.stringValue.trimmed ? .on : .off
    }
    return menu
  }

  @objc private func offerHosts(_: NSView) {
    if let plate = host.superview { popMenu(hostMenu, under: plate) }
  }

  @objc private func hostChosen(_ item: NSMenuItem) {
    host.stringValue = item.title
    edited()
  }
}

extension RuleFormView: NSTextFieldDelegate {
  func controlTextDidChange(_: Notification) { edited() }
}

/// How many of the requests listed the rule would take, as the parent counts them by the code that takes one; Show
/// brings the next of them into sight.
final class RuleMatches: NSStackView {
  var onShow: (() -> Void)?
  private let says = MVContentText("", .strong), more = MVPaneNote("")
  private let show = MVPlaceButton("Show", "networkRuleShow", NSNull(), #selector(showNext))

  init() {
    super.init(frame: .zero)
    more.maximumNumberOfLines = 0
    let line = NSStackView(views: [says, show, NSView()])
    line.spacing = 10
    // it keeps its room before it is known, so that no field moves under a person who types
    line.heightAnchor.constraint(equalToConstant: show.intrinsicContentSize.height).isActive = true
    MVPinEdges(ruleColumn([line, more], ruleWrongGap), self)
    show.target = self
    show.toolTip = MVWord("Brings the next of them into sight")
    say(nil, of: 0)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// `taken` of the requests listed; none known: nothing is said.
  func say(_ taken: Int?, of listed: Int, notes: [String] = []) {
    show.isHidden = taken == nil
    more.isHidden = taken == nil || notes.isEmpty
    guard let taken else {
      says.stringValue = ""
      return
    }
    let counts = [MVCount(UInt(taken)), MVCount(UInt(listed))]
    let words = listed == 1 ? "Matches %@ of %@ listed request" : "Matches %@ of %@ listed requests"
    says.stringValue = MVFormat(words, counts)
    show.isEnabled = taken > 0
    more.stringValue = notes.joined(separator: "\n")
  }

  @objc private func showNext() { onShow?() }
}
