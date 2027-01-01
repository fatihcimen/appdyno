// The sidebar of the Network window: a list of what its requests may be narrowed to, which chooses as the scope bar
// does and shows what was chosen elsewhere, and under it a place for what stands at its foot. A capture that runs is
// told again every few seconds: rows are put in, taken out and drawn again only where they changed, so that the row
// chosen and the place scrolled to stay.
import AppKit

private let rowHigh = (gap: 12.0, line: 16.0), headHigh = (gap: 18.0, line: 14.0)
private let ruleAlpha = 0.14, footSide = 12.0

/// The table: a press is told with the row it began on, as what it chooses may move the rows under it; and the two
/// arrows that open and fold.
final class SourceTable: NSTableView {
  var onPress: ((Int) -> (() -> Void)?)?
  var onFold: ((Bool) -> Bool)?

  override func mouseDown(with event: NSEvent) {
    let row = row(at: convert(event.locationInWindow, from: nil))
    let act = row < 0 ? nil : onPress?(row)
    super.mouseDown(with: event)
    act?()
  }

  override func keyDown(with event: NSEvent) {
    let turns: Bool? = event.specialKey == .rightArrow ? true : event.specialKey == .leftArrow ? false : nil
    if let turns, onFold?(turns) == true { return }
    super.keyDown(with: event)
  }
}

@objc @implementation extension MVNetworkSources {
  weak var countedOf: AnyObject?
  weak var countedBy: AnyObject?
  var onSize: (() -> Void)?
  var turning = false
  var hidesServices: Bool { hidesPhone }
  var tableView: NSTableView { table }

  private final let table = SourceTable()
  private final let scroll = NSScrollView()
  private final let filter: MVFilterField
  private final let scope: MVNetworkScope
  private final let naming = NameForm()
  @nonobjc private final var hosts = SourceHosts()
  @nonobjc private final var rows: [Source] = []
  private var isOpen = false, hidesPhone = false
  /// The rows are set by the window, and no person chose: showing what is narrowed elsewhere must not narrow by it.
  private var isPlacing = false
  private var shownChoice: String?

  init(filter: MVFilterField, scope: MVNetworkScope) {
    self.filter = filter
    self.scope = scope
    super.init(frame: .zero)
    let column = NSTableColumn(identifier: SourceCell.name)
    column.resizingMask = .autoresizingMask
    table.addTableColumn(column)
    table.identifier = NSUserInterfaceItemIdentifier("networkSources")
    table.setAccessibilityLabel(MVWord("Sidebar"))
    table.headerView = nil
    table.style = .sourceList
    // next to clear, and no more: over a row chosen on a clear ground AppKit lays its own selection in the light look
    table.backgroundColor = NSColor(white: 0, alpha: 0.001)
    table.intercellSpacing = .zero
    table.columnAutoresizingStyle = .uniformColumnAutoresizingStyle
    table.allowsEmptySelection = true
    table.dataSource = self
    table.delegate = self
    table.menu = NSMenu()
    table.menu?.delegate = self
    table.onPress = { [weak self] in self?.press(on: $0) }
    table.onFold = { [weak self] in self?.fold(opens: $0) ?? false }
    scroll.documentView = table
    scroll.drawsBackground = false
    scroll.hasVerticalScroller = true
    scroll.autohidesScrollers = true
    addSubview(scroll)
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  var foot: NSView? {
    didSet {
      oldValue?.removeFromSuperview()
      if let foot {
        foot.translatesAutoresizingMaskIntoConstraints = false
        addSubview(foot)
        NSLayoutConstraint.activate([
          foot.leadingAnchor.constraint(equalTo: leadingAnchor, constant: footSide),
          foot.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -footSide),
          foot.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -footSide)
        ])
      }
      needsLayout = true
      needsDisplay = true
    }
  }

  /// Where the rule over the foot stands, and the rows over it.
  private final var footTop: CGFloat { foot.map { $0.frame.maxY + footSide } ?? 0 }

  override open func layout() {
    super.layout()
    let top = footTop
    scroll.frame = NSRect(x: 0, y: top, width: max(0, bounds.width - 1), height: max(0, bounds.height - top))
  }

  override open func setFrameSize(_ size: NSSize) {
    super.setFrameSize(size)
    needsDisplay = true
  }

  /// A ground a little off the list's, and the pane's own rule at its side and over its foot.
  override open func draw(_: NSRect) {
    MVGroupColor().setFill()
    bounds.fill()
    MVRule(ruleAlpha).setFill()
    NSRect(x: bounds.width - 1, y: 0, width: 1, height: bounds.height).fill()
    if foot != nil { NSRect(x: 0, y: footTop - 1, width: bounds.width - 1, height: 1).fill() }
  }

  override open func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    needsDisplay = true
  }

  func tellHosts(_ counts: [String: [NSNumber]], ofPhone iPhone: Bool) {
    let known = Set(hosts.services.map(\.name)), hidden = filter.narrow.hidden
    hosts = SourceHosts(counts, ofPhone: iPhone)
    // shown again by the scope bar, or by a search's Clear: nothing of the phone's is hidden from here on
    if hidesPhone, !known.contains(where: { hidden.contains($0) }) { hidesPhone = false }
    if hidesPhone { hidden.addObjects(from: hosts.services.map(\.name).filter { !known.contains($0) }) }
  }

  func tell() {
    let narrow = filter.narrow, chosen = narrow.source
    // one of the phone's services chosen elsewhere is in sight, till a person folds them
    if chosen != shownChoice, hosts.services.contains(where: { $0.name == chosen }) { isOpen = true }
    place(hosts.rows(scope.counts, narrow, kept: KeptConditions.names, isOpen: isOpen))
    let at = rows.firstIndex { $0.isChoice && $0.name == chosen }
    isPlacing = true
    table.selectRowIndexes(at.map { [$0] } ?? [], byExtendingSelection: false)
    isPlacing = false
    if let at, chosen != shownChoice { table.scrollRowToVisible(at) }
    shownChoice = chosen
  }

  var said: [String] { rows.map(\.said) }
  var chosen: String? { table.selectedRow < 0 ? nil : rows[table.selectedRow].words }
}

extension MVNetworkSources: MVTakesTextSize {
  public func take() {
    onSize?()
    // it went, and its rows with it
    if isHidden { return }
    // at once: AppKit moves rows that get lower a frame at a time, and draws them all in each
    NSAnimationContext.beginGrouping()
    NSAnimationContext.current.duration = 0
    table.noteHeightOfRows(withIndexesChanged: IndexSet(integersIn: 0..<table.numberOfRows))
    NSAnimationContext.endGrouping()
    table.enumerateAvailableRowViews { row, _ in
      for cell in row.subviews { cell.needsDisplay = true; cell.needsLayout = true }
    }
  }
}

/// Its rows: set, chosen and pressed.
extension MVNetworkSources: NSTableViewDataSource, NSTableViewDelegate {
  /// The rows as they are now: what is gone taken out, what is new put in, and the rest drawn again where it says
  /// something else.
  private func place(_ now: [Source]) {
    let was = Dictionary(rows.map { ($0.name, $0) }) { first, _ in first }
    let steps = now.map(\.name).difference(from: rows.map(\.name))
    rows = now
    isPlacing = true
    defer { isPlacing = false }
    if !steps.isEmpty {
      table.beginUpdates()
      for step in steps {
        switch step {
        case let .remove(at, _, _): table.removeRows(at: [at])
        case let .insert(at, _, _): table.insertRows(at: [at])
        }
      }
      table.endUpdates()
    }
    for (at, source) in now.enumerated() where was[source.name].map({ $0 != source }) ?? false {
      (table.view(atColumn: 0, row: at, makeIfNecessary: false) as? SourceCell)?.show(source)
    }
  }

  public func numberOfRows(in _: NSTableView) -> Int { rows.count }

  public func tableView(_: NSTableView, heightOfRow row: Int) -> CGFloat {
    let high = rows[row].isChoice ? rowHigh : headHigh
    return high.gap + round(high.line * MVPaneTextScale())
  }

  public func tableView(_: NSTableView, rowViewForRow row: Int) -> NSTableRowView? {
    let view = SourceRowView(), name = rows[row].name
    view.identifier = NSUserInterfaceItemIdentifier("networkSource." + name)
    view.offers = { [weak self] in self?.offers(name) ?? [] }
    return view
  }

  public func tableView(_: NSTableView, viewFor _: NSTableColumn?, row: Int) -> NSView? {
    let cell = table.makeView(withIdentifier: SourceCell.name, owner: nil) as? SourceCell ?? SourceCell()
    let source = rows[row]
    cell.show(source)
    cell.onEye = { [weak self] in self?.turnServices() }
    cell.onPress = { [weak self] in
      if source.kind == .services { _ = self?.fold(opens: !(self?.isOpen ?? true)) } else { self?.choose(source) }
    }
    return cell
  }

  /// The keys pass over a host a person hid: chosen by a press it is shown again, and going by it is no wish to.
  public func tableView(_: NSTableView, shouldSelectRow row: Int) -> Bool {
    let source = rows[row]
    return source.isChoice && !(source.isHidden && NSApp.currentEvent?.type == .keyDown)
  }

  public func tableViewSelectionDidChange(_: Notification) {
    if isPlacing { return }
    // a press beside the rows, or with Command on the one chosen, chooses nothing else: the list is narrowed as it was
    if table.selectedRow < 0 { tell() } else { choose(rows[table.selectedRow]) }
  }

  /// A kept set of conditions goes with its row; those a person wrote stay, as the menus' choices do.
  private func choose(_ source: Source) {
    let isHost = source.kind == .host, narrow = filter.narrow
    if source.kind == .kept {
      KeptConditions.take(source.words, to: narrow)
    } else if KeptConditions.standing(in: narrow) != nil {
      narrow.conditions = []
    }
    scope.showOnly(isHost ? nil : source.name, host: isHost ? source.name : nil)
  }

  /// A kept set's name, written in the place of the one it has: under another's it takes that one's place.
  private func rename(_ source: Source) {
    guard let at = rows.firstIndex(where: { $0.name == source.name }),
      let row = table.rowView(atRow: at, makeIfNecessary: false)
    else { return }
    naming.open(source.words, at: row) { [weak self] name in
      KeptConditions.rename(source.words, to: name)
      self?.tell()
    }
  }

  private func drop(_ source: Source) {
    let back = KeptConditions.drop(source.words)
    tell()
    MVToast(self, MVFormat("“%@” is deleted", [source.words]), MVWord("Undo")) { [weak self] in
      back()
      self?.tell()
    }
  }

  /// What a press on a row does once the table has had it: the heading opens or folds; and the row chosen already,
  /// where more than it narrows the list, is left alone.
  private func press(on row: Int) -> (() -> Void)? {
    let source = rows[row], isChosen = table.selectedRow == row
    if source.kind == .services { return { [weak self] in _ = self?.fold(opens: !(self?.isOpen ?? true)) } }
    let isMixed = filter.narrow.scopesOn.count + (filter.narrow.host == nil ? 0 : 1) > 1
    return isChosen && isMixed ? { [weak self] in self?.choose(source) } : nil
  }

  /// Whether there was anything to open or fold.
  private func fold(opens: Bool) -> Bool {
    if hosts.services.isEmpty || opens == isOpen { return false }
    isOpen = opens
    tell()
    return true
  }

  /// All of the phone's own services hidden, those that come later with them; or shown.
  private func turnServices() {
    let names = hosts.services.map(\.name)
    let hides = !names.allSatisfy { filter.narrow.hidden.contains($0) }
    hidesPhone = hides
    scope.hide(hides, hosts: names)
  }
}

/// What is done to a row: by its menu, and by a screen reader's.
extension MVNetworkSources: NSMenuDelegate {
  private typealias Deed = (words: String, act: () -> Void)

  private func deeds(_ name: String) -> [Deed] {
    guard let source = rows.first(where: { $0.name == name }) else { return [] }
    if source.kind == .services {
      return [(MVWord(source.isHidden ? "Show iOS Services" : "Hide iOS Services"), { self.turnServices() })]
    }
    if source.kind == .kept {
      return [(MVWord("Rename…"), { self.rename(source) }), (MVWord("Delete"), { self.drop(source) })]
    }
    if source.kind != .host { return [] }
    return [
      (MVNetworkDeedTitle("networkOnlyHost", false), { self.choose(source) }),
      (
        source.isHidden ? MVWord("Show This Host") : MVNetworkDeedTitle("networkHideHost", false),
        { self.scope.hide(!source.isHidden, hosts: [name]) }
      )
    ]
  }

  private func offers(_ name: String) -> [NSAccessibilityCustomAction] {
    deeds(name).map { deed in
      NSAccessibilityCustomAction(name: deed.words) {
        deed.act()
        return true
      }
    }
  }

  public func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    // by the pointer the row under it, and by the keyboard the one chosen
    let row = table.clickedRow < 0 ? table.selectedRow : table.clickedRow
    if !rows.indices.contains(row) { return }
    for deed in deeds(rows[row].name) {
      let item = menu.addItem(withTitle: deed.words, action: #selector(done(_:)), keyEquivalent: "")
      item.target = self
      item.representedObject = deed.act
    }
  }

  @objc private func done(_ item: NSMenuItem) {
    (item.representedObject as? () -> Void)?()
  }
}
