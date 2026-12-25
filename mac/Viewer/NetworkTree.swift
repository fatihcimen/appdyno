// A JSON body as a tree in the Network window's card: a row for each value, its key and what it says, an object or a
// list opened and closed by its arrow, and saying how much it holds while it is closed. It opens level by level until a
// screen or two of rows show. What a person looks for is marked on the rows, and the one gone to is opened and chosen.
import AppKit

/// How many rows a body opens to, and the most one object or list may add to them.
private let opensTo = 200, opensMost = 1000
/// A value longer than this is drawn by its beginning: no row shows as much.
private let drawnMost = 1000
private let levelIndent = 14.0

/// A row as it is drawn: its words, in one line, and where in them each part stands.
struct JsonRow {
  var words: String
  var inks: [CodePart]
  var marks: [NSRange] = []
  var current: NSRange?
}

final class JsonTree: NSScrollView, NSOutlineViewDataSource, NSOutlineViewDelegate, NSMenuDelegate, MVTakesTextSize {
  private let outline = NSOutlineView()
  private var root: JsonNode?
  private var lines = CodeLines("")
  private var find: BodyFind?
  let acts: JsonActs
  /// The value chosen, or none.
  var onValue: ((Int?) -> Void)?

  init(acts: JsonActs) {
    self.acts = acts
    super.init(frame: .zero)
    let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("value"))
    column.resizingMask = .autoresizingMask
    outline.identifier = NSUserInterfaceItemIdentifier("networkTreeRows")
    outline.setAccessibilityLabel(MVWord("The body as a tree"))
    outline.addTableColumn(column)
    outline.outlineTableColumn = column
    outline.headerView = nil
    outline.indentationPerLevel = levelIndent
    outline.intercellSpacing = .zero
    outline.backgroundColor = .clear
    outline.columnAutoresizingStyle = .uniformColumnAutoresizingStyle
    outline.style = .plain
    outline.dataSource = self
    outline.delegate = self
    outline.menu = NSMenu()
    outline.menu?.delegate = self
    documentView = outline
    drawsBackground = false
    automaticallyAdjustsContentInsets = false
    contentInsets.top = 4
    hasVerticalScroller = true
    autohidesScrollers = true
    take()
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// Rows as tall as a line at the text size chosen, each drawn in it.
  func take() {
    outline.rowHeight = codeLineHigh()
    outline.reloadData()
  }

  /// A body in place of the one before; `keeps`, of the same request, where what was opened, closed, chosen and in
  /// sight stays.
  func show(_ lines: CodeLines, of body: JsonBody, keeps: Bool) {
    let stood = keeps ? standing : [:]
    let chosen = keeps ? node(outline.selectedRow).map(steps) : nil
    let place = contentView.bounds.origin, root = JsonNode(body, at: 0)
    self.lines = lines
    self.root = root
    find = nil
    outline.reloadData()
    open(root, as: stood, chosen)
    let stays = contentView.constrainBoundsRect(NSRect(origin: place, size: bounds.size)).origin
    contentView.scroll(to: keeps ? stays : NSPoint(x: 0, y: -contentInsets.top))
    reflectScrolledClipView(contentView)
  }

  private func node(_ row: Int) -> JsonNode? { outline.item(atRow: row) as? JsonNode }

  /// Each object and list that has a row, by the way to it: whether it is open.
  private var standing: [[String]: Bool] {
    let holding = (0..<outline.numberOfRows).compactMap { node($0) }.filter { !$0.own.isEmpty }
    return Dictionary(holding.map { (steps($0), outline.isItemExpanded($0)) }) { first, _ in first }
  }

  /// The keys and the places on the way to a value, by which the same one is found in a body told again.
  private func steps(_ node: JsonNode) -> [String] {
    var steps: [String] = [], one = node.at
    while let parent = node.body.values[one].parent {
      steps.append(node.body.key(one))
      one = parent
    }
    return steps.reversed()
  }

  /// Level by level, so that what stands beside one another opens alike, until enough rows show; what stood open or
  /// closed before stands so again.
  private func open(_ root: JsonNode, as stood: [[String]: Bool], _ chosen: [String]?) {
    var shown = root.own.count, level = root.nodes.map { (node: $0, way: [$0.key]) }
    while !level.isEmpty {
      var next: [(node: JsonNode, way: [String])] = []
      for (node, way) in level {
        let count = node.own.count
        if !node.own.isEmpty, stood[way] ?? (shown < opensTo && count <= opensMost) {
          outline.expandItem(node)
          shown += count
          next += node.nodes.map { ($0, way + [$0.key]) }
        }
        if way == chosen { choose(node) }
      }
      level = next
    }
  }

  private func choose(_ node: JsonNode) {
    let row = outline.row(forItem: node)
    if row >= 0 { outline.selectRowIndexes([row], byExtendingSelection: false) }
  }

  /// What is looked for, marked on its rows; and where a person `goes` to one, it in sight.
  func mark(_ find: BodyFind?, goes: Bool) {
    self.find = find
    if goes, let current = find?.current, let value = lines.value(at: current.location) { reveal(value) }
    outline.enumerateAvailableRowViews { _, row in
      if let cell = outline.view(atColumn: 0, row: row, makeIfNecessary: false) as? JsonCell { show(row, in: cell) }
    }
  }

  /// A value in sight and chosen, what it is in opened.
  func reveal(_ value: Int) {
    guard let root, root.body.values.indices.contains(value) else { return }
    var steps: [Int] = [], one = value
    while let parent = root.body.values[one].parent {
      steps.append(root.body.values[one].place)
      one = parent
    }
    var node = root
    for step in steps.reversed() {
      if node !== root { outline.expandItem(node) }
      node = node.nodes[step]
    }
    if node === root {
      outline.deselectAll(nil)
    } else {
      choose(node)
      outline.scrollRowToVisible(outline.row(forItem: node))
    }
  }

  var chosen: Int? { node(outline.selectedRow)?.at }

  /// The ink a piece of a row is drawn in, in the first row that has it: for its check.
  func ink(of piece: String) -> NSColor? {
    for row in (0..<outline.numberOfRows).compactMap({ node($0).map(self.row) }) {
      let place = (row.words as NSString).range(of: piece).location
      if place != NSNotFound { return row.inks.first { NSLocationInRange(place, $0.range) }?.ink ?? MVInkColor() }
    }
    return nil
  }

  /// Its rows as a person reads them, two spaces in for each level.
  var rows: [String] {
    (0..<outline.numberOfRows).map { row in
      String(repeating: "  ", count: outline.level(forRow: row)) + (node(row).map { self.row($0).words } ?? "")
    }
  }
}

/// How a value's row is drawn.
extension JsonTree {
  func row(_ node: JsonNode) -> JsonRow {
    let body = node.body, own = node.own
    let key = own.key.map { body.source.substring(with: NSRange(location: $0.location + 1, length: $0.length - 2)) }
    let named = key ?? "\(own.place)", keyInk = key == nil ? MVQuietColor() : MVAccent()
    let length = (named as NSString).length
    // open, what it holds stands under it: its key is enough
    if !own.isEmpty, outline.isItemExpanded(node) {
      let row = JsonRow(words: named, inks: [CodePart(range: NSRange(location: 0, length: length), ink: keyInk)])
      return marked(row, node, key: key == nil ? nil : length)
    }
    let said = node.text as NSString, value = said.substring(to: min(said.length, drawnMost))
    let inks = [
      CodePart(range: NSRange(location: 0, length: length), ink: keyInk),
      CodePart(range: NSRange(location: length, length: 2), ink: MVQuietColor()),
      CodePart(range: NSRange(location: length + 2, length: (value as NSString).length), ink: jsonInk(own.kind))
    ]
    return marked(JsonRow(words: "\(named): \(value)", inks: inks), node, key: key == nil ? nil : length)
  }

  /// What a person looks for on the value's own line of the text, where it stands in the row's words: these have the
  /// key without its quotes, and an object's or a list's opening mark is not among them.
  private func marked(_ row: JsonRow, _ node: JsonNode, key: Int?) -> JsonRow {
    guard let find, !find.found.isEmpty else { return row }
    let line = lines.firsts[node.at], from = lines.starts[line], end = lines.end(of: line)
    var words = from
    while words < end, lines.units[words] == 0x20 { words += 1 }
    let named = key ?? "\(node.own.place)".utf16.count
    let value = words + (key.map { $0 + 4 } ?? 0), whole = (row.words as NSString).length
    let last = node.holds ? min(whole, named) : whole
    let place = { (at: Int) -> Int in
      if at >= value { return min(named + 2 + at - value, last) }
      return key == nil ? min(named + 2, last) : min(max(at - words - 1, 0), named)
    }
    var row = row
    for one in find.inside(NSRange(location: from, length: end - from)) {
      let start = place(one.location), stop = place(NSMaxRange(one))
      if stop <= start { continue }
      let here = NSRange(location: start, length: stop - start)
      row.marks.append(here)
      if one == find.current { row.current = here }
    }
    return row
  }

  private func show(_ row: Int, in cell: JsonCell) {
    if let node = node(row) { cell.row = self.row(node) }
  }
}

extension JsonTree {
  func outlineView(_: NSOutlineView, numberOfChildrenOfItem item: Any?) -> Int {
    ((item as? JsonNode) ?? root)?.own.count ?? 0
  }

  func outlineView(_: NSOutlineView, child index: Int, ofItem item: Any?) -> Any {
    ((item as? JsonNode) ?? root)?.nodes[index] ?? NSNull()
  }

  func outlineView(_: NSOutlineView, isItemExpandable item: Any) -> Bool {
    (item as? JsonNode).map { !$0.own.isEmpty } ?? false
  }

  func outlineView(_ outline: NSOutlineView, viewFor _: NSTableColumn?, item: Any) -> NSView? {
    let name = NSUserInterfaceItemIdentifier("networkTreeRow")
    let cell = outline.makeView(withIdentifier: name, owner: nil) as? JsonCell ?? JsonCell(named: name)
    if let node = item as? JsonNode { cell.row = row(node) }
    return cell
  }

  func outlineViewItemDidExpand(_ note: Notification) { turned(note) }
  func outlineViewItemDidCollapse(_ note: Notification) { turned(note) }

  /// Opened or closed, its row says or no longer says how much it holds.
  private func turned(_ note: Notification) {
    let row = outline.row(forItem: note.userInfo?["NSObject"])
    guard row >= 0, let cell = outline.view(atColumn: 0, row: row, makeIfNecessary: false) as? JsonCell else { return }
    show(row, in: cell)
  }

  func outlineViewSelectionDidChange(_: Notification) {
    acts.value = chosen
    onValue?(chosen)
  }

  /// A menu acts on the row it opens on; the menu bar's and ⌘C on the row chosen.
  func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    guard let clicked = node(outline.clickedRow) else { return }
    acts.value = clicked.at
    for item in JsonActs.menuItems(acts) { menu.addItem(item) }
  }

  func menuDidClose(_: NSMenu) {
    // once the item chosen has acted
    DispatchQueue.main.async { [weak self] in self?.acts.value = self?.chosen }
  }

  override func supplementalTarget(forAction action: Selector, sender: Any?) -> Any? {
    acts.responds(to: action) ? acts : super.supplementalTarget(forAction: action, sender: sender)
  }
}

/// A row that draws its words itself: a tree of thousands then opens and is stepped through with no field for each.
final class JsonCell: NSTableCellView, MVShowsWords {
  var row = JsonRow(words: "", inks: []) {
    didSet {
      toolTip = row.words
      needsDisplay = true
    }
  }

  init(named name: NSUserInterfaceItemIdentifier) {
    super.init(frame: NSRect(x: 0, y: 0, width: 100, height: 18))
    identifier = name
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  var shownWords: String { row.words }
  override var isFlipped: Bool { true }
  override var backgroundStyle: NSView.BackgroundStyle {
    didSet { needsDisplay = true }
  }

  override func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  /// The one ink of a row chosen: the selection's own in a window in front, the main ink on the grey of one behind.
  private var over: NSColor? {
    if backgroundStyle == .emphasized { return .alternateSelectedControlTextColor }
    return (superview as? NSTableRowView)?.isSelected == true ? MVInkColor() : nil
  }

  override func draw(_: NSRect) {
    let font = MVPaneMono(12, .regular), over = over
    let line = NSMutableAttributedString(string: row.words, attributes: [.font: font, .foregroundColor: MVInkColor()])
    for part in row.inks { line.addAttribute(.foregroundColor, value: over ?? part.ink, range: part.range) }
    for mark in row.marks where backgroundStyle != .emphasized {
      line.addAttributes([.backgroundColor: FoundMark.ground, .foregroundColor: MVInkColor()], range: mark)
    }
    let from = sightOf(line)
    let shown = from > 0 ? line.attributedSubstring(from: NSRange(location: from, length: line.length - from)) : line
    let high = ceil(font.ascender - font.descender), top = floor((bounds.height - high) / 2)
    let set = NSMutableParagraphStyle()
    set.lineBreakMode = .byTruncatingTail
    let drawn = NSMutableAttributedString(attributedString: shown)
    drawn.addAttribute(.paragraphStyle, value: set, range: NSRange(location: 0, length: drawn.length))
    let place = NSRect(x: 0, y: top, width: bounds.width, height: high)
    drawn.draw(with: place, options: .oneLine, context: nil)
    guard let current = row.current else { return }
    let left = wide(line, from, current.location), right = wide(line, from, NSMaxRange(current))
    FoundMark.outline(NSRect(x: left, y: top, width: right - left, height: high), over)
  }

  private func wide(_ line: NSAttributedString, _ from: Int, _ end: Int) -> CGFloat {
    line.attributedSubstring(from: NSRange(location: from, length: end - from)).size().width
  }

  /// Where the row's words begin so that the first mark is in sight: at their own beginning where it is there already.
  private func sightOf(_ line: NSAttributedString) -> Int {
    guard let mark = row.current ?? row.marks.first, wide(line, 0, NSMaxRange(mark)) > bounds.width else { return 0 }
    return max(0, mark.location - 8)
  }

  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { .staticText }
  override func accessibilityValue() -> Any? { row.words }
}
