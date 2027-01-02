// The Data pane's grid: a table's rows or a query's under their columns, each drawn as it scrolls into sight, so that
// thousands show as soon as a few do; a cell too long for its column says the whole of it under the pointer.
import AppKit

private let rowHigh = 18.0, narrowest = 48.0, widest = 220.0, pad = 14.0
/// The rows a column's width is measured by: the first, as a person sees them first.
private let measured = 50
@MainActor private let ownFont = NSFont.monospacedDigitSystemFont(ofSize: MVDataGridFontSize, weight: .regular)

/// A table's rows as the parent told them: a row and a cell are read as they are asked for, as thousands are told and a
/// screen of them shows.
struct DataTable {
  let columns: [String]
  private let told: NSArray

  init(columns: [String] = [], rows: NSArray = []) {
    self.columns = columns
    told = rows
  }

  var count: Int { told.count }

  /// A row's cells, as many as there are columns: a string as it is, none as nothing, and any other value as it
  /// describes itself.
  func cells(_ row: Int) -> [String] {
    let cells = line(row)
    return columns.indices.map { Self.text(cells, $0) }
  }

  func cell(_ row: Int, _ column: Int) -> String { Self.text(line(row), column) }

  private func line(_ row: Int) -> NSArray {
    row >= 0 && row < told.count ? told[row] as? NSArray ?? [] : []
  }

  private static func text(_ cells: NSArray, _ column: Int) -> String {
    if column < 0 || column >= cells.count { return "" }
    let value = cells[column] as AnyObject
    return value as? String ?? (value is NSNull ? "" : value.description)
  }

  /// Each row its cells joined by `between`, under a line of the columns' names, each line ended by `end` but the last.
  private func joined(_ between: String, end: String, field: (String) -> String) -> String {
    let lines = [columns] + (0..<count).map(cells)
    return lines.map { $0.map(field).joined(separator: between) }.joined(separator: end)
  }

  /// RFC 4180 ends each record with CRLF, and a sheet opens it as it opens its own; a field's own line ends are its
  /// own.
  var csv: String { joined(",", end: "\r\n", field: Self.quoted) }
  var tabbed: String { joined("\t", end: "\n") { $0 } }

  private static let ends = CharacterSet(charactersIn: ",\"\r\n")
  /// One field of CSV: quoted, its quotes doubled, where it holds what would end it.
  private static func quoted(_ text: String) -> String {
    if text.rangeOfCharacter(from: ends) == nil { return text }
    return "\"\(text.replacingOccurrences(of: "\"", with: "\"\""))\""
  }
}

/// How wide a text is as the system draws it. Its look is the system's own dictionary: a Swift one is made into one
/// again for each text, and a query's 300 took 4 ms where they take 2.5.
private func wide(_ text: String, _ look: NSDictionary) -> CGFloat {
  (CFAttributedStringCreate(nil, text as CFString, look) as NSAttributedString?)?.size().width ?? 0
}

/// A cell that draws its words itself, as a label stands: a field of its own in each took longer to make, to lay out
/// and to draw than all the rest of a screen scrolled.
private final class GridCell: NSTableCellView, MVShowsWords {
  /// Where a label's words begin.
  private static let edge = 2.0
  private static let cut: NSParagraphStyle = {
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingTail
    return style
  }()
  var font = ownFont { didSet { if font != oldValue { needsDisplay = true } } }
  /// Its words, and the whole of them under the pointer.
  var words = "" {
    didSet {
      if words == oldValue { return }
      toolTip = words.isEmpty ? nil : words
      needsDisplay = true
    }
  }

  var shownWords: String { words }
  /// They are the app's own, as an MVContentText's are, and no words of the window's.
  @objc let content = true

  override var isFlipped: Bool { true }
  override var backgroundStyle: NSView.BackgroundStyle {
    didSet { if backgroundStyle != oldValue { needsDisplay = true } }
  }
  override func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  override func draw(_: NSRect) {
    if words.isEmpty { return }
    let look: Look = [.font: font, .foregroundColor: chosenInk ?? MVInkColor(), .paragraphStyle: Self.cut]
    words.drawOnLine(bounds.insetBy(dx: Self.edge, dy: 0), look)
  }

  override func isAccessibilityElement() -> Bool { true }
  override func accessibilityRole() -> NSAccessibility.Role? { .staticText }
  override func accessibilityValue() -> Any? { words }
}

/// Each row draws its own lines; the table's are for the room no row takes, where they read as rows that are not there.
private final class GridTable: NSTableView {
  override func drawGrid(inClipRect _: NSRect) {}
}

@objc @implementation extension MVDataGrid {
  let tableView: NSTableView = GridTable()
  @nonobjc fileprivate(set) final var table = DataTable()
  /// The columns whose cells are made. The system makes one in each: a table of thirty columns, four of them in sight,
  /// took 28 ms a screen scrolled.
  @nonobjc fileprivate final var made = NSIndexSet()
  /// Its columns are being sized or put in, each of which tells of a scroll: the cells in sight are made once, after.
  @nonobjc private final var isSizing = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    tableView.identifier = .init("dataGrid")
    tableView.rowSizeStyle = .custom
    tableView.rowHeight = rowHigh
    tableView.usesAutomaticRowHeights = false
    tableView.columnAutoresizingStyle = .noColumnAutoresizing
    tableView.allowsColumnReordering = false
    tableView.allowsMultipleSelection = true
    tableView.style = .plain
    // lines and no stripes, which the table draws on under its last row
    tableView.gridStyleMask = [.solidVerticalGridLineMask, .solidHorizontalGridLineMask]
    tableView.dataSource = self
    tableView.delegate = self
    documentView = tableView
    hasVerticalScroller = true
    hasHorizontalScroller = true
    autohidesScrollers = true
    borderType = .noBorder
    // the pane's own ground, not the system's: beside it in a dark window the rows were a grey of their own
    tableView.backgroundColor = MVPageColor()
    backgroundColor = MVPageColor()
    tableView.menu = MVCopyMenu(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  var font: NSFont = ownFont {
    didSet {
      if font == oldValue { return }
      isSizing = true
      tableView.rowHeight = rowHigh + MVLineHeight(font) - MVLineHeight(ownFont)
      for (at, column) in tableView.tableColumns.enumerated() { column.width = width(of: at) }
      isSizing = false
      // the cells that stand keep their words: every one of them made again took twice as long
      tableView.enumerateAvailableRowViews { row, _ in
        for case let cell as GridCell in row.subviews { cell.font = self.font }
      }
      makeNear()
    }
  }

  override open func setAccessibilityLabel(_ label: String?) { tableView.setAccessibilityLabel(label) }
  override open func accessibilityLabel() -> String? { tableView.accessibilityLabel() }

  /// The columns in sight and a little beyond at each side are made in every row that stands, or all of them for a
  /// screen reader, which reads a row whole.
  private final var near: IndexSet {
    if MVReadsAloud() { return IndexSet(tableView.tableColumns.indices) }
    let seen = tableView.visibleRect
    return tableView.columnIndexes(in: seen.insetBy(dx: -seen.width / 4, dy: 0))
  }

  private final func makeNear() {
    if isSizing { return }
    let near = near
    let come = near.subtracting(made as IndexSet)
    made = near as NSIndexSet
    if come.isEmpty { return }
    tableView.reloadData(forRowIndexes: IndexSet(integersIn: 0..<tableView.numberOfRows), columnIndexes: come)
  }

  /// Told as it is scrolled, and as it or its columns grow or shrink.
  override open func reflectScrolledClipView(_ clip: NSClipView) {
    super.reflectScrolledClipView(clip)
    makeNear()
  }

  /// Nothing is in sight while it is hidden, and it comes back where it stood, with nothing scrolled or sized.
  override open func viewDidUnhide() {
    super.viewDidUnhide()
    makeNear()
  }

  /// A column as wide as its name and its first values need, between a narrow one and one a long text would stretch.
  private final func width(of column: Int) -> CGFloat {
    let size = font.pointSize, name = table.columns.indices.contains(column) ? table.columns[column] : ""
    let look = [NSAttributedString.Key.font.rawValue: font] as NSDictionary
    let strong = [NSAttributedString.Key.font.rawValue: NSFont.systemFont(ofSize: size, weight: .semibold)]
    let needs = (0..<min(table.count, measured)).reduce(wide(name, strong as NSDictionary)) { most, row in
      max(most, wide(table.cell(row, column), look))
    }
    // the narrowest in step with the font; the widest not, so that the grid in the narrowest Inspector, 287 points, can
    // scroll any cell whole into sight: at Large it stood 440 points wide, its words never seen whole
    return min(max(ceil(needs) + pad, narrowest * size / MVDataGridFontSize), widest)
  }

  func showColumns(_ columns: [String], rows: [Any]) { show(DataTable(columns: columns, rows: rows as NSArray)) }

  @nonobjc final func show(_ table: DataTable) {
    // the old columns go while the rows they show are still those the table counts: a column taken out draws the rows
    // in sight again, and 5,000 rows then two asked for row 4,990 of the two
    while let last = tableView.tableColumns.last { tableView.removeTableColumn(last) }
    // the rows and their count change in one step, with no column to draw them; the new columns then draw the new rows
    self.table = table
    made = NSIndexSet()
    tableView.reloadData()
    isSizing = true
    for (at, name) in table.columns.enumerated() {
      let column = NSTableColumn(identifier: .init("\(at)"))
      column.title = name
      column.headerToolTip = name
      column.width = width(of: at)
      column.minWidth = narrowest
      tableView.addTableColumn(column)
    }
    isSizing = false
    tableView.scrollRowToVisible(0)
    makeNear()
  }

  /// A table's own words, as they were read: cut at their end, each says itself whole under the pointer.
  fileprivate final func newCell() -> GridCell {
    let cell = GridCell()
    cell.identifier = .init("gridCell")
    return cell
  }

  /// Edit › Copy, ⌘C and a row's Copy: the rows chosen, their fields a tab between each, as a sheet takes them pasted.
  private func copy(_: Any?) {
    MVCopyRows(tableView) { [table] row in table.cells(row).joined(separator: "\t") }
  }
}

extension MVDataGrid: NSTableViewDataSource, NSTableViewDelegate, NSMenuItemValidation {
  public func numberOfRows(in _: NSTableView) -> Int { table.count }

  public func tableView(_ view: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? {
    let at = (column?.identifier.rawValue).flatMap(Int.init) ?? 0
    if !made.contains(at) { return nil }
    let cell = view.makeView(withIdentifier: .init("gridCell"), owner: nil) as? GridCell ?? newCell()
    (cell.font, cell.words) = (font, table.cell(row, at))
    return cell
  }

  public func tableView(_ view: NSTableView, rowViewForRow _: Int) -> NSTableRowView? { view.chosenRow() }

  public func validateMenuItem(_ item: NSMenuItem) -> Bool { MVCopies(item, tableView) }
}
