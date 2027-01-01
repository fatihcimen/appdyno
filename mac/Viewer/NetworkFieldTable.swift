// The table of names and values of the Network window's card, `NetworkFields.swift`: its rows, which of them are open,
// what is looked for in it, and what a person does with one. It stands in a page of the card, which scrolls it.
import AppKit

final class FieldTable: NSTableView, NSTableViewDataSource, NSTableViewDelegate, NSMenuDelegate, NSMenuItemValidation,
  MVTakesTextSize {
  private(set) var groups: [FieldGroup] = []
  private var lines: [FieldRow] = []
  private var heights: [(high: CGFloat, folds: Bool)] = []
  private var opened: Set<[String]> = []
  /// Every name and value in a line of its own, for what is looked for.
  private(set) var text: NSString = ""
  /// Its words are the window's own, and not a request's.
  let prose: Bool
  /// The requests that hold a value alone are asked for; and it stands taller now, or less tall.
  var onOnly: ((String) -> Void)?
  var onField: ((_ name: String, _ field: [String: String]) -> Void)?
  var onTall: (() -> Void)?

  init(named name: String, label: String, prose: Bool = false) {
    self.prose = prose
    super.init(frame: .zero)
    listsDrawnCells(named: name, label: label)
    dataSource = self
    delegate = self
    action = #selector(clicked)
    menu = NSMenu()
    menu?.delegate = self
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func take() {
    measure()
    again()
    onTall?()
  }

  /// Every row drawn anew, those chosen still so: the table's own reload lets go of them.
  private func again() {
    let chosen = selectedRowIndexes
    noteHeightOfRows(withIndexesChanged: IndexSet(lines.indices))
    reloadData()
    selectRowIndexes(chosen, byExtendingSelection: false)
  }

  /// Other names and values; those of the same request told again keep what was opened and chosen.
  func show(_ groups: [FieldGroup], keeps: Bool) {
    if !keeps { opened = [] }
    if keeps, groups == self.groups { return }
    let chosen = Set(keeps ? selectedRowIndexes.compactMap { lines.indices.contains($0) ? lines[$0].key : nil } : [])
    self.groups = groups
    let text = NSMutableString()
    lines = groups.flatMap { group -> [FieldRow] in
      var seen: [String: Int] = [:]
      let title = FieldRow(kind: .title(group.title, count: group.counts ? group.fields.count : 0))
      if group.fields.isEmpty { return [title, FieldRow(kind: .none)] }
      return [title] + group.fields.map { field in
        let which = seen[field.name, default: 0]
        seen[field.name] = which + 1
        let key = [group.title, field.name, "\(which)"], at = text.length
        text.append("\(field.name): \(field.value)\n")
        let isOpen = opened.contains(key) || field.whole
        return FieldRow(kind: .field(field, joint: group.joint), key: key, at: at, isOpen: isOpen)
      }
    }
    self.text = text
    measure()
    reloadData()
    let rows = lines.indices.filter { !lines[$0].key.isEmpty && chosen.contains(lines[$0].key) }
    selectRowIndexes(IndexSet(rows), byExtendingSelection: false)
    onTall?()
  }

  private var wide: CGFloat { tableColumns[0].width }

  private func measure() { heights = lines.map { $0.measured(wide, prose: prose) } }

  /// How tall it stands whole at a width.
  func high(in width: CGFloat) -> CGFloat {
    if wide != width {
      tableColumns[0].minWidth = 1
      tableColumns[0].width = width
      measure()
      again()
    }
    return heights.reduce(0) { $0 + $1.high }
  }

  /// As a person reads it, a line to a row.
  var shown: String { lines.map(\.said).joined(separator: "\n") }

  /// What is looked for, marked where it stands; and where a person `goes` to one, it in sight, opened where it is in
  /// what a value does not show.
  func mark(_ find: BodyFind?, goes: Bool) {
    for at in lines.indices {
      guard let field = lines[at].field, !lines[at].isHidden else { continue }
      let long = (field.name as NSString).length + 2 + (field.value as NSString).length
      let marks = find.map { Array($0.inside(NSRange(location: lines[at].at, length: long))) } ?? []
      lines[at].marks = marks
      lines[at].current = goes ? marks.first { $0 == find?.current } : nil
      if goes, lines[at].current != nil {
        if heights[at].folds, !lines[at].isOpen { turn(at) }
        selectRowIndexes([at], byExtendingSelection: false)
        layoutSubtreeIfNeeded()
        scrollRowToVisible(at)
      }
    }
    enumerateAvailableRowViews { _, row in
      (view(atColumn: 0, row: row, makeIfNecessary: false) as? FieldCell)?.row = lines[row]
    }
  }

  /// A long value whole, or three lines of it again.
  private func turn(_ row: Int) {
    guard lines.indices.contains(row), heights[row].folds else { return }
    lines[row].isOpen.toggle()
    if lines[row].isOpen { opened.insert(lines[row].key) } else { opened.remove(lines[row].key) }
    heights[row] = lines[row].measured(wide, prose: prose)
    noteHeightOfRows(withIndexesChanged: [row])
    reloadData(forRowIndexes: [row], columnIndexes: [0])
    onTall?()
  }

  /// A press on a value opens it, and one with ⌘ or ⇧ only chooses its row.
  @objc private func clicked() {
    let event = NSApp.currentEvent
    if event?.modifierFlags.isDisjoint(with: [.command, .shift]) != false, event?.clickCount != 2 { turn(clickedRow) }
  }

  override func keyDown(with event: NSEvent) {
    let row = selectedRow, folds = heights.indices.contains(row) && heights[row].folds
    switch event.specialKey {
    case .rightArrow where folds && !lines[row].isOpen, .leftArrow where folds && lines[row].isOpen: turn(row)
    case .carriageReturn where folds: turn(row)
    default: super.keyDown(with: event)
    }
  }
}

extension FieldTable {
  func numberOfRows(in _: NSTableView) -> Int { lines.count }

  func tableView(_: NSTableView, heightOfRow row: Int) -> CGFloat {
    heights.indices.contains(row) ? heights[row].high : rowHeight
  }

  func tableView(_ table: NSTableView, rowViewForRow _: Int) -> NSTableRowView? { table.chosenRow() }

  func tableView(_ table: NSTableView, viewFor _: NSTableColumn?, row: Int) -> NSView? {
    let name = NSUserInterfaceItemIdentifier("networkField")
    let cell = table.makeView(withIdentifier: name, owner: nil) as? FieldCell ?? FieldCell(named: name)
    cell.prose = prose
    cell.folds = heights[row].folds
    cell.row = lines[row]
    return cell
  }

  func tableView(_: NSTableView, shouldSelectRow row: Int) -> Bool { lines[row].field != nil }
}

/// What a person does with one of them.
extension FieldTable {
  /// The rows an act is of: the one clicked, or all chosen where it is among them.
  private var acted: [FieldRow] {
    let rows = clickedRow >= 0 && !selectedRowIndexes.contains(clickedRow) ? [clickedRow] : Array(selectedRowIndexes)
    return rows.filter { lines.indices.contains($0) && lines[$0].field != nil }.map { lines[$0] }
  }

  func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    guard lines.indices.contains(clickedRow), let field = lines[clickedRow].field else { return }
    var items = [("doc.on.doc", "Copy Value", #selector(copyValue)), ("", "Copy Name and Value", #selector(copy(_:)))]
    if onOnly != nil, !field.isPart {
      items.append(("line.3.horizontal.decrease.circle", "Show Only Requests With This Value", #selector(showOnly)))
    }
    if onField != nil, !field.isPart {
      items += [("", "Add as Condition", #selector(addCondition)), ("", "Show as Column", #selector(showAsColumn))]
    }
    for (symbol, words, act) in items {
      if act == #selector(showOnly) { menu.addItem(.separator()) }
      let key = act == #selector(copy(_:)) ? "c" : ""
      let item = menu.addItem(withTitle: MVWord(words), action: act, keyEquivalent: key)
      item.target = self
      item.identifier = NSUserInterfaceItemIdentifier(NSStringFromSelector(act))
      if !symbol.isEmpty { item.image = MVSystemSymbol(symbol, nil) }
    }
  }

  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    let named = [#selector(copy(_:)), #selector(addCondition), #selector(showAsColumn)].contains(item.action)
    let hidden = !named && acted.contains { $0.isHidden }
    item.toolTip = hidden ? MVWord("Its value is hidden") : nil
    return !acted.isEmpty && !hidden
  }

  @objc func copy(_: Any?) {
    let said = acted.compactMap { row -> String? in
      guard case let .field(field, joint) = row.kind else { return nil }
      return field.name + joint + field.value
    }
    if !said.isEmpty { MVCopyText(said.joined(separator: "\n"), MVPlaceBoard()) }
  }

  @objc private func copyValue() {
    MVCopyText(acted.compactMap { $0.field?.value }.joined(separator: "\n"), MVPlaceBoard())
  }

  /// A hidden value is not asked for: that there is one is.
  @objc private func addCondition() {
    guard let row = acted.first, let field = row.field else { return }
    let asks = row.isHidden ? ["is": "there"] : ["is": "is", "value": field.written ?? field.value]
    onField?("networkWhere", asks.merging(["field": "header", "name": field.name]) { $1 })
  }

  @objc private func showAsColumn() {
    if let field = acted.first?.field { onField?("networkColumn", ["field": "header", "name": field.name]) }
  }

  @objc private func showOnly() { if let field = acted.first?.field { onOnly?(field.written ?? field.value) } }
}
