// The table of what differs between two requests, in the Network window's card: a place to a row, what became of it in
// a word beside a bar of its colour, what it was and what it is, on a faint ground of that colour. What is under it is
// `NetworkDiffers.swift`'s.
import AppKit

private let rowLeast = 22.0, lineLeast = 16.0, titleHigh = 28.0, linesMost = 6, wordsHigh = 11.0

/// Where a row's parts stand, by the width it has.
struct ChangePlaces {
  static let side = 14.0, gap = 10.0
  let word, name, was, now: (left: CGFloat, wide: CGFloat)

  /// As wide as the longest of the three words is in the window's language.
  @MainActor private static var wordWide: CGFloat {
    let font = MVPaneFont(wordsHigh, .medium)
    let words = [Change.added, .removed, .changed].map(\.words)
    return ceil(words.map { ($0 as NSString).size(withAttributes: [.font: font]).width }.max() ?? 0)
  }

  @MainActor init(_ width: CGFloat) {
    let first = Self.wordWide, rest = max(width - 2 * Self.side - first - 3 * Self.gap, 3)
    let names = floor(rest * 0.3), values = floor(rest * 0.35)
    word = (Self.side, first)
    name = (Self.side + first + Self.gap, names)
    was = (name.left + names + Self.gap, values)
    now = (was.left + values + Self.gap, values)
  }
}

/// A row: what stands over the three columns, a group's title, a place, how many more there are, that nothing differs,
/// or headers folded under how many: those that say something, and those that always differ.
struct ChangeRow {
  enum Fold { case telling, always }
  enum Kind {
    case heads(String, String), title(String, Int), place(Difference), more(Int), same(String), fold(Fold, Int)
  }
  let kind: Kind
  /// The title it stands under.
  var under = ""
  var isOpen = false

  var place: Difference? { if case .place(let place) = kind { place } else { nil } }

  /// As Copy writes it, and as a person reads it.
  var said: String {
    switch kind {
    case let .heads(was, now): [was, now].joined(separator: " | ")
    case let .title(title, count): "\(title) \(MVCount(UInt(count)))"
    case .place(let place):
      [
        "\(under == place.name ? under : "\(under) · \(place.name)"): "
          + "\(place.was ?? MVWord("Not there")) → \(place.now ?? MVWord("Not there"))", place.note
      ].compactMap { $0 }.joined(separator: ", ")
    case .more(let more): MVFormat("%@ more differ", [MVCount(UInt(more))])
    case .same(let words): words
    case .fold(.telling, 1): MVWord("1 header differs")
    case .fold(.telling, let count): MVFormat("%@ headers differ", [MVCount(UInt(count))])
    case .fold(.always, 1): MVWord("1 header that always differs")
    case .fold(.always, let count): MVFormat("%@ headers that always differ", [MVCount(UInt(count))])
    }
  }
}

/// How a row's words are set and measured.
@MainActor extension ChangeRow {
  static func set(
    _ text: String, _ font: NSFont, _ ink: NSColor, by wraps: NSLineBreakMode
  ) -> NSMutableAttributedString {
    let style = NSMutableParagraphStyle(), high = lineLeast * MVPaneTextScale()
    style.minimumLineHeight = high
    style.maximumLineHeight = high
    style.lineBreakMode = wraps
    return NSMutableAttributedString(
      string: text, attributes: [.font: font, .foregroundColor: ink, .paragraphStyle: style])
  }

  /// One of the two over a column that wide: its time whole, or without its thousandths where they would go to a line
  /// of their own, and how long it took on one line with its unit.
  private static func head(_ said: String, in wide: CGFloat, _ ink: NSColor) -> NSAttributedString {
    let digits = MVPaneDigits(wordsHigh, .regular)
    var kept = said.replacingOccurrences(of: #"(?<=\d) (?=\p{L})"#, with: "\u{00A0}", options: .regularExpression)
    let widest = kept.split(separator: "\n").dropFirst().flatMap { $0.split(separator: " ") }
      .map { ($0 as NSString).size(withAttributes: [.font: digits]).width }.max() ?? 0
    if widest > wide {
      kept = kept.replacingOccurrences(of: #"(?<=:\d\d)\.\d{3}"#, with: "", options: .regularExpression)
    }
    let set = set(kept, digits, ink, by: .byWordWrapping)
    let first = (kept as NSString).range(of: "\n").location
    let title = NSRange(location: 0, length: first == NSNotFound ? set.length : first)
    set.addAttribute(.font, value: MVPaneFont(wordsHigh, .medium), range: title)
    return set
  }

  /// Its place, what it was and what it is, as they are drawn at those places: `over`, the one ink of a row chosen.
  func words(in places: ChangePlaces, over: NSColor? = nil) -> [NSAttributedString] {
    let quiet = over ?? MVQuietColor(), plain = MVPaneFont(wordsHigh, .regular)
    if case let .heads(was, now) = kind {
      return [MVWord("Field"), was, now].map { Self.head($0, in: places.was.wide, quiet) }
    }
    guard let place else { return [] }
    let mono = MVPaneMono(wordsHigh, .regular), ink = over ?? MVInkColor()
    let value = { (one: String?) in
      // a long value has no spaces to wrap at
      one.map { Self.set($0, mono, ink, by: .byCharWrapping) }
        ?? Self.set(MVWord("Not there"), plain, quiet, by: .byWordWrapping)
    }
    let now = value(place.now)
    if let note = place.note { now.append(Self.set("\n\(note)", plain, quiet, by: .byWordWrapping)) }
    return [Self.set(place.name, mono, ink, by: .byCharWrapping), value(place.was), now]
  }

  func high(in places: ChangePlaces) -> CGFloat {
    let scale = MVPaneTextScale()
    switch kind {
    case .title, .fold, .more: return ceil(titleHigh * scale)
    case .same: return ceil(56 * scale)
    case .heads, .place:
      let lines = zip(words(in: places), [places.name, places.was, places.now]).map { FieldRow.lines($0, in: $1.wide) }
      return ceil(max(rowLeast, Double(min(lines.max() ?? 1, linesMost)) * lineLeast + 6) * scale)
    }
  }
}

final class ChangeCell: DrawnCell {
  var row = ChangeRow(kind: .more(0)) {
    didSet {
      toolTip = tip
      needsDisplay = true
    }
  }

  override var shownWords: String {
    guard let place = row.place else { return row.said }
    return "\(place.change.words), \(row.said)"
  }

  /// A value longer than its lines whole, with how to see one that is hidden.
  private var tip: String? {
    guard let place = row.place else { return nil }
    if let help = place.help { return help }
    return [place.was, place.now].map { $0 ?? MVWord("Not there") }.joined(separator: "\n→ ")
  }

  override func draw(_: NSRect) {
    let scale = MVPaneTextScale(), quiet = over ?? MVQuietColor()
    switch row.kind {
    case .heads, .place: drawColumns(top: 3 * scale)
    case let .title(title, count):
      let set = ChangeRow.set(title, MVPaneFont(wordsHigh, .semibold), MVInkColor(), by: .byTruncatingTail)
      let figure = ChangeRow.set(
        "  \(MVCount(UInt(count)))", MVPaneDigits(wordsHigh, .regular), quiet, by: .byTruncatingTail)
      set.append(figure)
      set.draw(at: NSPoint(x: ChangePlaces.side, y: bounds.height - set.size().height - 3 * scale))
    case .fold:
      let mark = MVSymbol(row.isOpen ? "chevron.down" : "chevron.right", quiet, 9 * scale, .semibold)
      let set = ChangeRow.set(row.said, MVPaneFont(wordsHigh, .regular), quiet, by: .byTruncatingTail)
      let top = floor((bounds.height - set.size().height) / 2)
      if let mark {
        let place = NSRect(
          x: ChangePlaces.side, y: floor((bounds.height - mark.size.height) / 2), width: mark.size.width,
          height: mark.size.height)
        mark.draw(in: place, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
      }
      set.draw(at: NSPoint(x: ChangePlaces.side + 14 * scale, y: top))
    case .more:
      let set = ChangeRow.set(row.said, MVPaneFont(wordsHigh, .regular), quiet, by: .byTruncatingTail)
      set.draw(at: NSPoint(x: ChangePlaces(bounds.width).name.left, y: floor((bounds.height - set.size().height) / 2)))
    case .same:
      let set = ChangeRow.set(row.said, MVPaneFont(12, .regular), quiet, by: .byTruncatingTail)
      let size = set.size()
      set.draw(at: NSPoint(x: floor((bounds.width - size.width) / 2), y: floor((bounds.height - size.height) / 2)))
    }
  }

  /// The columns, on the row's ground where it is a place: its colour faint, and a bar of it whole at the row's start.
  private func drawColumns(top: CGFloat) {
    let places = ChangePlaces(bounds.width), high = bounds.height - 2 * top
    if let change = row.place?.change {
      let ground = NSRect(x: 0, y: 0, width: bounds.width, height: bounds.height - 1)
      if over == nil {
        change.hue.withAlphaComponent(0.06).setFill()
        ground.fill(using: .sourceOver)
      }
      change.hue.setFill()
      NSRect(x: 0, y: 0, width: 3, height: ground.height).fill()
      let word = ChangeRow.set(
        change.words, MVPaneFont(wordsHigh, .medium), over ?? MVInkColor(), by: .byTruncatingTail)
      word.draw(at: NSPoint(x: places.word.left, y: top))
    } else {
      MVRule(0.12).setFill()
      NSRect(x: 0, y: bounds.height - 1, width: bounds.width, height: 1).fill(using: .sourceOver)
    }
    for (words, place) in zip(row.words(in: places, over: over), [places.name, places.was, places.now]) {
      words.draw(
        with: NSRect(x: place.left, y: top, width: place.wide, height: high),
        options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine])
    }
  }
}

final class ChangeTable: NSTableView, NSTableViewDataSource, NSTableViewDelegate, NSMenuItemValidation,
  MVTakesTextSize {
  private var found: Compared?
  private(set) var lines: [ChangeRow] = []
  private var heights: [CGFloat] = []
  /// Its rows are measured as its page is next laid out, which knows how wide they stand: once for what is shown anew.
  private var isDue = false
  /// Which headers a person opened: kept from one request to the next. And that they folded those that stood open by
  /// themselves, of the two shown alone.
  private var opened: Set<ChangeRow.Fold> = [], isShut = false
  var onTall: (() -> Void)?

  init() {
    super.init(frame: .zero)
    listsDrawnCells(named: "networkChangeRows", label: "Changes")
    dataSource = self
    delegate = self
    action = #selector(clicked)
    menu = MVCopyMenu(self)
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func take() { again() }

  func show(_ found: Compared?) {
    self.found = found
    isShut = false
    lines = rows
    heights = []
    isDue = true
    reloadData()
  }

  private var rows: [ChangeRow] {
    guard let found else { return [] }
    let heads = ChangeRow(kind: .heads(
      Self.head("Earlier Request", found.earlier), Self.head("Later Request", found.later)))
    var rows = [heads]
    if found.groups.isEmpty, found.headers.isEmpty { rows.append(ChangeRow(kind: .same(Self.same(found)))) }
    for group in found.groups {
      rows.append(ChangeRow(kind: .title(group.title, group.rows.count + group.more)))
      rows += group.rows.map { ChangeRow(kind: .place($0), under: group.title) }
      if group.more > 0 { rows.append(ChangeRow(kind: .more(group.more))) }
    }
    let telling = found.headers.reduce(0) { $0 + $1.rows.count }
    // with nothing before them they are what differs, and stand open
    let isTold = opened.contains(.telling) || (found.groups.isEmpty && !isShut), isOpen = opened.contains(.always)
    if telling > 0 { rows.append(ChangeRow(kind: .fold(.telling, telling), isOpen: isTold)) }
    for group in isTold ? found.headers : [] {
      rows.append(ChangeRow(kind: .title(group.title, group.rows.count)))
      rows += group.rows.map { ChangeRow(kind: .place($0), under: group.title) }
    }
    if found.always.isEmpty { return rows }
    rows.append(ChangeRow(kind: .fold(.always, found.always.count), isOpen: isOpen))
    return rows + (isOpen ? found.always.map { ChangeRow(kind: .place($0), under: MVWord("Headers")) } : [])
  }

  /// That nothing differs: of what was saved, where that is not all of it; and past what the line over it says.
  private static func same(_ found: Compared) -> String {
    let isAll = found.summed == 0
    let words = found.isUnsure ? ("No difference in what was saved", "Nothing else differs in what was saved")
      : ("Same as the earlier one", "Nothing else differs")
    return MVWord(isAll ? words.0 : words.1)
  }

  /// One of the two over its column: which it is, when it was made and how long it took.
  private static func head(_ which: String, _ entry: [AnyHashable: Any]) -> String {
    let took = (entry["ms"] as? NSNumber)?.doubleValue ?? 0
    let facts = [MVNetworkClock(entry["at"] as? String, false), took > 0 ? MVNetworkTook(took) : ""]
    let said = facts.filter { !$0.isEmpty }.joined(separator: ", ")
    return said.isEmpty ? MVWord(which) : "\(MVWord(which))\n\(said)"
  }

  private var wide: CGFloat { tableColumns[0].width }

  /// Each row as tall as its words now, those chosen still so.
  private func again() {
    let chosen = selectedRowIndexes, places = ChangePlaces(wide)
    isDue = false
    heights = lines.map { $0.high(in: places) }
    noteHeightOfRows(withIndexesChanged: IndexSet(lines.indices))
    reloadData()
    selectRowIndexes(chosen.filteredIndexSet { lines.indices.contains($0) }, byExtendingSelection: false)
    onTall?()
  }

  /// How tall it stands whole at a width.
  func high(in width: CGFloat) -> CGFloat {
    if isDue || wide != width {
      tableColumns[0].minWidth = 1
      tableColumns[0].width = width
      again()
    }
    return heights.reduce(0, +)
  }

  /// Headers opened under how many there are, or folded again.
  func fold(_ row: Int) {
    guard lines.indices.contains(row), case .fold(let which, _) = lines[row].kind else { return }
    let chosen = selectedRowIndexes
    if lines[row].isOpen { opened.remove(which) } else { opened.insert(which) }
    if which == .telling { isShut = lines[row].isOpen }
    lines = rows
    reloadData()
    selectRowIndexes(chosen, byExtendingSelection: false)
    again()
  }

  @objc private func clicked() { fold(clickedRow) }

  override func keyDown(with event: NSEvent) {
    let row = selectedRow, folds = lines.indices.contains(row) && lines[row].place == nil
    let isOpen = folds && lines[row].isOpen
    switch event.specialKey {
    case .rightArrow where folds && !isOpen, .leftArrow where folds && isOpen, .carriageReturn where folds: fold(row)
    default: super.keyDown(with: event)
    }
  }

  @objc func copy(_: Any?) { MVCopyRows(self) { [lines] row in lines.indices.contains(row) ? lines[row].said : "" } }

  func validateMenuItem(_ item: NSMenuItem) -> Bool { MVCopies(item, self) }
}

extension ChangeTable {
  func numberOfRows(in _: NSTableView) -> Int { lines.count }

  func tableView(_: NSTableView, heightOfRow row: Int) -> CGFloat {
    heights.indices.contains(row) ? heights[row] : rowHeight
  }

  func tableView(_ table: NSTableView, rowViewForRow _: Int) -> NSTableRowView? { table.chosenRow() }

  func tableView(_ table: NSTableView, viewFor _: NSTableColumn?, row: Int) -> NSView? {
    let name = NSUserInterfaceItemIdentifier("networkChange")
    let cell = table.makeView(withIdentifier: name, owner: nil) as? ChangeCell ?? ChangeCell(named: name)
    cell.row = lines[row]
    return cell
  }

  /// A place, and what folds: neither a title nor what stands over the columns.
  func tableView(_: NSTableView, shouldSelectRow row: Int) -> Bool {
    switch lines[row].kind {
    case .place, .fold: true
    default: false
    }
  }
}
