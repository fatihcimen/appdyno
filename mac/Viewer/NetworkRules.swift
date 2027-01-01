// The rules of the Network window in the card's place: the list of them, in the order they are tried, and the form of
// the one that is open in the list's place.
import AppKit

private let ruleHigh = 40.0, rulesSide = 12.0

@_cdecl("MVNetworkFailWord") func networkFailWord(_ fail: NSString) -> NSString {
  let name = RuleForm.fails.first { $0.0 == fail as String }?.1
  return name.map { MVWord($0) as NSString } ?? fail
}

@objc @implementation extension MVNetworkRules {
  var onSend: (([AnyHashable: Any]) -> Void)?
  var onClose: (() -> Void)?
  var onBack: (() -> Void)?
  var onTakes: ((Set<String>?) -> Void)?
  var onShow: (() -> Void)?
  private let editor = RuleEditor()
  @objc(_table) private let table = RuleTable()
  @objc(_strict) private let strict = MVCheckbox(
    MVWord("Fail an action when a request fails"), NSNull(), #selector(keep(_:)))
  @objc(_unmatched) private let unmatched = MVCheckbox(
    MVWord("Fail requests no rule takes"), NSNull(), #selector(keep(_:)))
  private let first = MVPaneNote("The first rule that matches a request is used.")
  private let empty = MVPaneNote(
    "Answer a request yourself, change what comes back, or make it fail, without touching the server. "
      + "Rules hold until you remove them.")
  private let add = MVPlaceButton("New Rule…", "networkRuleNew", NSNull(), #selector(newRule))
  private let scenario = NSPopUpButton(), scenarioName = MVText("Scenario", .callout)
  @nonobjc private var rules: [RuleTold] = []
  private var listCard = NSView()
  private var listPage = NSView()
  private var listHigh: NSLayoutConstraint?
  private var projects: [String] = []
  var scenarios: [String] { projects }

  override init(frame: NSRect) {
    super.init(frame: frame)
    makeTable()
    makeChoices()
    let title = MVText("Rules", .strong)
    let close = MVSymbolButton(
      named: "networkRulesClose", symbol: "xmark", size: 12, label: "Hide Rules", target: self,
      action: #selector(closeRules))
    add.target = self
    for note in [first, empty] { note.maximumNumberOfLines = 0 }
    let keeps = NSStackView(views: [MVPaneHeading("When a Request Fails"), strict, unmatched])
    (keeps.orientation, keeps.alignment, keeps.spacing) = (.vertical, .leading, 6)
    let swaps = MVPaneFoot([scenarioName, scenario], [])
    listPage = ruleColumn([MVPaneFoot([title], [add, close]), first, listCard, empty, swaps, keeps, MVPaneGap()], 10)
    for page in [listPage, editor] {
      _ = MVInsetIn(self, page, NSEdgeInsets(top: 10, left: rulesSide, bottom: rulesSide, right: rulesSide))
    }
    wire()
    showScenarios([], chosen: nil)
    lay()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  private final func makeTable() {
    table.addTableColumn(NSTableColumn(identifier: .init("rule")))
    table.headerView = nil
    table.style = .plain
    table.rowHeight = ruleHigh
    table.intercellSpacing = .zero
    table.backgroundColor = .clear
    table.columnAutoresizingStyle = .firstColumnOnlyAutoresizingStyle
    table.setAccessibilityLabel(MVWord("Rules"))
    (table.dataSource, table.delegate, table.target) = (self, self, self)
    table.action = #selector(rowClicked)
    table.onKey = { [weak self] in self?.keyed($0) ?? false }
    let scroll = NSScrollView()
    scroll.documentView = table
    scroll.drawsBackground = false
    scroll.hasVerticalScroller = true
    scroll.autohidesScrollers = true
    listCard = MVCardInset(scroll, 4, 4)
    // as high as its rows, and less where the window has not the room: the list then scrolls
    let high = scroll.heightAnchor.constraint(equalToConstant: ruleHigh)
    high.priority = .defaultLow
    scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: ruleHigh).isActive = true
    high.isActive = true
    listHigh = high
  }

  private final func makeChoices() {
    scenario.identifier = .init("networkScenario")
    (scenario.target, scenario.action) = (self, #selector(scenarioChosen))
    scenario.setAccessibilityLabel(MVWord("Scenario"))
    scenario.toolTip = MVWord("Swaps in the rules of a file in the project's appdyno-network folder")
    scenarioName.textColor = MVQuietColor()
    strict.identifier = .init("networkStrict")
    unmatched.identifier = .init("networkUnmatched")
    strict.toolTip = MVWord("An AI client's action fails on a 5xx or a failed request that no rule made")
    unmatched.toolTip = MVWord("A request no rule takes fails, as if offline: nothing leaves unseen")
    // neither makes the window wider than it is, whatever its language; each the least a pointer is sure to land on
    for box in [strict, unmatched] {
      box.target = self
      box.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
      box.heightAnchor.constraint(greaterThanOrEqualToConstant: 20).isActive = true
    }
  }

  private final func wire() {
    editor.onSend = { [weak self] in self?.onSend?($0) }
    editor.onTakes = { [weak self] in self?.onTakes?($0) }
    editor.onClosed = { [weak self] in self?.formClosed() }
    editor.onBack = { [weak self] in self?.formBack() }
    editor.fields.matches.onShow = { [weak self] in self?.onShow?() }
  }

  /// The list or the form: one stands at a time, in the same place.
  private final func lay() {
    listPage.isHidden = editor.isOpen
    editor.isHidden = !editor.isOpen
    let any = !rules.isEmpty
    first.isHidden = !any
    listCard.isHidden = !any
    empty.isHidden = any
    listHigh?.constant = Double(rules.count) * ruleHigh
  }

  var off: String? {
    get { editor.off }
    set { editor.off = newValue }
  }

  func show(_ told: [[AnyHashable: Any]]) {
    let chosen = table.selectedRow
    let name = rules.indices.contains(chosen) ? rules[chosen].id : nil
    rules = told.map { RuleTold($0 as NSDictionary) }
    table.reloadData()
    // the rule chosen stays so by its name, wherever the list moved it
    var at = rules.firstIndex { $0.id == name && name != nil }
    // one taken out by a key leaves it on the one that took its place, and the next press goes on from there
    if at == nil, name != nil, window?.firstResponder === table, !rules.isEmpty { at = min(chosen, rules.count - 1) }
    table.selectRowIndexes(at.map { [$0] } ?? [], byExtendingSelection: false)
    editor.follow(rules)
    lay()
  }

  func fill(_ told: [AnyHashable: Any]) {
    let lacks = told["lacks"] as? String
    editor.open(
      nil, form: RuleForm(told["form"]), line: told["rule"] as? String, isFromRequest: true, like: RuleLike(told),
      lacks: lacks)
    lay()
    editor.focus()
  }

  func takesAnswer(_ told: [AnyHashable: Any]) -> Bool { editor.takes(told) }

  func showTrying(_ trying: [AnyHashable: Any]) { editor.tried(trying as NSDictionary) }
  func answered(_ isSet: Bool, turn: Int) { editor.answered(isSet, turn: turn) }

  func list(_ keys: [String], hosts: [String]) {
    editor.listed = keys
    editor.fields.hosts = hosts
  }

  func leave(_ then: () -> Void) { editor.leave(then) }

  func focus() {
    if editor.isOpen { editor.focus() } else { window?.makeFirstResponder(table) }
  }

  private final func formClosed() {
    lay()
    if editor.isFromRequest { onClose?() } else if window != nil { focus() }
  }

  /// A form left stands open again, wherever the window has gone since.
  private final func formBack() {
    lay()
    onBack?()
    editor.focus()
  }

  private func newRule() {
    editor.open(nil)
    lay()
    editor.focus()
  }

  private func closeRules() { leave { [weak self] in self?.onClose?() } }

  /// A click on a row opens its rule; the arrow keys only choose one.
  private func rowClicked() { openRule(at: table.clickedRow) }

  private final func openRule(at row: Int) {
    guard rules.indices.contains(row) else { return }
    editor.open(rules[row])
    lay()
    editor.focus()
  }

  private final func keyed(_ key: String) -> Bool {
    let row = table.selectedRow
    switch key {
    case "escape": closeRules()
    case "open" where rules.indices.contains(row): openRule(at: row)
    case "delete" where rules.indices.contains(row): editor.removeNow(rules[row])
    default: return false
    }
    return true
  }

  private final func send(_ name: String, _ more: [AnyHashable: Any]) {
    onSend?(["op": "control", "name": name].merging(more) { first, _ in first })
  }

  /// On or off, without opening it: the parent writes the rule's line again with the word.
  private func switched(_ sender: NSSwitch) {
    guard rules.indices.contains(sender.tag), let id = rules[sender.tag].id else { return }
    send("networkRuleSwitch", ["id": id, "on": sender.state == .on])
  }

  func showStrict(_ isStrict: Bool, unmatched fails: Bool) {
    strict.state = isStrict ? .on : .off
    unmatched.state = fails ? .on : .off
  }

  /// Each is the capture's, set by the op an agent sets it by.
  private func keep(_ sender: NSButton) {
    let isOn = sender.state == .on
    send("networkKeep", sender == strict ? ["strict": isOn] : ["unmatched": isOn ? "fail" : "pass"])
  }

  func showScenarios(_ names: [String], chosen: String?) {
    projects = names
    scenario.removeAllItems()
    scenario.addItem(withTitle: MVWord("None"))
    // by the menu, which keeps two items of one title, as a scenario named None would be beside None
    for name in names { scenario.menu?.addItem(withTitle: name, action: nil, keyEquivalent: "") }
    scenario.selectItem(at: chosen.flatMap { names.firstIndex(of: $0) }.map { $0 + 1 } ?? 0)
    for part in [scenario, scenarioName] as [NSView] { part.superview?.isHidden = names.isEmpty }
  }

  /// A scenario chosen: its rules in place of the last one's, as a flow's `mock from=` sets them; None takes those off.
  private func scenarioChosen() {
    let at = scenario.indexOfSelectedItem - 1
    send("networkScenario", scenarios.indices.contains(at) ? ["scenario": scenarios[at]] : [:])
  }

  var count: UInt { UInt(rules.count) }
  var says: [String] {
    (0..<table.numberOfRows).map { row in
      table.view(atColumn: 0, row: row, makeIfNecessary: true)?.accessibilityLabel() ?? ""
    }
  }
  var editing: Bool { editor.isOpen }
  var moved: Bool { editor.isOpen && editor.isMoved }
  var fromRequest: Bool { editor.isOpen && editor.isFromRequest }
  var changed: Bool { editor.isChanged }
  var form: [AnyHashable: Any]? { editor.form as? [AnyHashable: Any] }
}

extension MVNetworkRules: NSTableViewDataSource, NSTableViewDelegate {
  public func numberOfRows(in _: NSTableView) -> Int { rules.count }

  public func tableView(_: NSTableView, viewFor _: NSTableColumn?, row: Int) -> NSView? {
    RuleRowCell(rules[row], at: row, target: self, switched: #selector(switched(_:)))
  }

  public func tableView(_: NSTableView, rowViewForRow _: Int) -> NSTableRowView? { RuleRowView() }
}
