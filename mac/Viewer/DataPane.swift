// The Data pane: the files, preferences and databases of the app the parent shows, read as `transfer_files` reads them,
// each part asked for as it is first chosen, in an outline a person opens, chooses in and filters. A file chosen is
// shown, a picture as itself and text as it is, a table or a query by its first rows under their columns; a preference
// is set or removed as the person's own, which stays. Values that look like secrets are hidden until the person asks
// for real ones, as Copy as cURL with Real Values has it.
import AppKit

/// The files' room as the pane first shows, and the preview's under them. A short window takes the list's first and
/// then the preview's, down to three of the outline's rows and the preview's first line, or the grid's head and first
/// row, where the window is held, the rest of each scrolling: held at these heights, a window showing a table's rows
/// was 716 points tall at its least.
private let listHigh = 164.0, previewHigh = 170.0, leastRows = 3.0
/// The room the outline's inset style leaves over its first row.
private let overRows = 10.0

@MainActor private func floor(_ view: NSView?) -> NSLayoutConstraint? {
  let floor = view?.heightAnchor.constraint(greaterThanOrEqualToConstant: 0)
  floor?.isActive = true
  return floor
}

extension MVDataPart {
  /// What to choose, quiet in the preview while nothing is.
  fileprivate var hint: String {
    switch self {
    case .files: "Choose a file to see it here"
    case .prefs: "Choose a key to see its value here"
    case .sql: "Choose a table, or write a query, to see it here"
    }
  }
}

@objc @implementation extension MVDataPane {
  var onSend: (([AnyHashable: Any]) -> Void)?
  var reveals = true
  // read again by itself as the screen changes, and on Refresh: what it says has the pane's width, and the lines it
  // needs. Refresh, as Views has none: an app writes its data in the background with no change on the screen, so a read
  // asked for finds what the read the screen brings does not
  let head = MVPaneHead(saying: "", refresh: "dataRead", target: nil, action: #selector(read))
  lazy var column = MVPaneFrame(
    in: self, segments: sections, head: head, narrows: [search, containers],
    shows: [tree, room, query, card, picture, gridPart, realBox, revealing, editRow], adds: [pushing], acts: [pulling])
  /// What the head says once a part is read, said again after a line of progress or an act's answer; nothing before,
  /// as the tab says it is data.
  private final var lasting = ""

  final let sections = MVSegments(
    names: MVDataPart.allCases.map { "dataShow_\($0.name)" }, titles: ["Files", "Preferences", "Databases"])
  /// What filters the part shown; and in the outline's place, in a room of its own, that the part is being read, why it
  /// is not, or that no row holds what is sought.
  @objc(_search) final let search = MVPaneFilter("dataSearch", "Filter", NSNull(), #selector(searched))
  @objc(_tree) final let tree = MVOutline()
  @objc(_none) final let none = MVEmptyState(name: "dataNone", symbol: "magnifyingglass", acts: [], inPane: true)
  lazy final var room = none.room()
  @objc(_text) final let text: NSTextView
  @objc(_card) final let card: NSView
  @objc(_hint) final let hint: NSTextField
  @objc(_picture) final let picture = NSImageView()
  final let query = MVSendField(
    "dataQuery", "SELECT …", "A query of the database chosen", NSNull(), #selector(queried))
  /// A table's rows or a query's, under their columns, with how many and Copy as CSV under them.
  @objc(_grid) final let grid = MVDataGrid()
  @objc(_gridNote) final let gridNote = MVPaneNote("")
  @objc(_gridPart) lazy final var gridPart = newGridPart()
  @objc(_realBox) lazy final var realBox = newRealBox()
  @objc(_reveal) lazy final var revealing = MVPlaceButton("Reveal in Finder", "dataReveal", self, #selector(reveal))
  @objc(_pull) lazy final var pulling = MVPlaceButton("Save All to Desktop", "dataPull", self, #selector(pull))
  @objc(_push) lazy final var pushing = MVPlaceButton("Add File…", "dataPush", self, #selector(push))
  @objc(_value) lazy final var value = MVSendField(
    "dataValue", "Value", "The value of the key chosen", self, #selector(save))
  /// Under Value: that a write quits the app first.
  @objc(_writes) final let writes = MVPaneNote("")
  lazy final var editRow = newEditRow()
  /// The app's own container and each of its App Groups, shown where it has any.
  @objc(_containers) lazy final var containers = newContainers()

  private final var shown = MVDataPart.files
  @nonobjc final var told = DataTold()
  /// The preferences files and databases opened as first told: one a person closes stays closed.
  private final var opened: Set<String> = []
  /// The row chosen, by its key.
  @objc(_chosen) final var chosen: String?
  /// The row last chosen in the part shown, by its key, still so while the part is read again: its file or its table is
  /// what is to be shown.
  private final var awaited: String?
  /// Real values were turned off, and the read that hides them has not come.
  final var isHiding = false
  final var app: String?
  private final var appName = ""
  /// The app's data is one the device lets no one read: the pane says so, and shows nothing a person could not use.
  final var isShut = false
  /// Where the app's container is, once the parent says so.
  private final var container: String?
  /// The least the list, the card's text, the picture and the grid keep in a short window: three rows, a line, the head
  /// and a row. It holds the window: set as the text's size is.
  private lazy final var treeFloor = floor(tree)
  private lazy final var textFloor = floor(text.enclosingScrollView)
  private lazy final var pictureFloor = floor(picture)
  private lazy final var gridFloor = floor(grid)

  override init(frame: NSRect) {
    var holder: NSView?
    text = MVReadText("dataPreview", "What the file holds", &holder)
    card = holder ?? text
    // what to choose, quiet in the card while nothing is: a blank card read as one that failed
    hint = MVHintIn(card)
    super.init(frame: frame)
    for control in [head.refresh, search, query] as [NSControl?] { control?.target = self }
    sections.setAccessibilityLabel(MVWord("Data"))
    sections.onChoose = { [weak self] at in
      if let part = MVDataPart.allCases.first(where: { $0.rawValue == at }) { self?.choosePart(part) }
    }
    setUpTree()
    setUpPicture()
    setUpFoot()
    // a group's name takes no more of the row than the filter
    containers.widthAnchor.constraint(lessThanOrEqualTo: column.narrows.widthAnchor, multiplier: 0.5).isActive = true
    // the list gives way first, as it is the one that takes what room the pane has
    let gives = NSLayoutConstraint.Priority.dragThatCannotResizeWindow.rawValue
    let listed = tree.heightAnchor.constraint(greaterThanOrEqualToConstant: listHigh)
    listed.priority = .init(gives + 4)
    listed.isActive = true
    for preview in [card, picture, grid] {
      let kept = preview.heightAnchor.constraint(equalToConstant: previewHigh)
      kept.priority = .init(gives + 5)
      kept.isActive = true
    }
    sayNone(MVWord("Reading the app's data"), waits: true)
    fontsChanged()
    NotificationCenter.default.addObserver(
      self, selector: #selector(fontsChanged), name: .MVPaneFontsChanged, object: nil)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  /// The size Settings › Text chose: the files' rows, the file's text and the grid's rows at it, what was open still
  /// open.
  private func fontsChanged() {
    tree.font = MVPaneFont(MVOutlineFontSize, .regular)
    text.font = MVPaneMono(MVLogFontSize, .regular)
    grid.font = MVPaneDigits(MVDataGridFontSize, .regular)
    // the floors a short window leaves each, at the size chosen
    let outline = tree.outlineView, table = grid.tableView
    treeFloor?.constant = overRows + leastRows * (outline.rowHeight + outline.intercellSpacing.height)
    let line = MVLineHeight(text.font ?? grid.font) + 2 * text.textContainerInset.height
    for floor in [textFloor, pictureFloor] { floor?.constant = line }
    gridFloor?.constant = (table.headerView?.frame.height ?? 0) + table.rowHeight + table.intercellSpacing.height
  }

  /// The outline of the part shown, and what stands in its place while it has no row.
  private final func setUpTree() {
    tree.inColumn = true
    tree.setAccessibilityLabel(MVWord("The app's data"))
    tree.outlineView.menu = MVCopyMenu(tree)
    // the list takes the room the pane has: at a set height a container of a few folders filled it, and the room under
    // the buttons stood empty
    tree.setContentHuggingPriority(.init(1), for: .vertical)
    tree.onSelect = { [weak self] row in self?.selected(row?.key) }
    tree.outlineView.target = self
    tree.outlineView.doubleAction = #selector(openRow)
  }

  private final func setUpPicture() {
    picture.imageScaling = .scaleProportionallyDown
    picture.setAccessibilityLabel(MVWord("The picture"))
    // the preview's room, never the picture's own size, 1206 by 2622 for a phone's screen: it held the Inspector at its
    // widest, and a short window at the preview's full height. Under a fitting size's own priority, which it held too
    let gives = NSLayoutConstraint.Priority(NSLayoutConstraint.Priority.fittingSizeCompression.rawValue - 1)
    for way in [.horizontal, .vertical] as [NSLayoutConstraint.Orientation] {
      picture.setContentCompressionResistancePriority(gives, for: way)
    }
    picture.isHidden = true
  }

  var watching = false {
    didSet {
      if watching == oldValue { return }
      // the parent lets real values go as the pane hides: what it read may hold them, and goes with the box; what an
      // act came to is no news to the pane shown again
      if !watching {
        realBox.state = .off
        told = DataTold()
        awaited = nil
        value.stringValue = ""
        if !isShut { sayNone(MVWord("Reading the app's data"), waits: true) }
        head.clear()
      }
      MVPaneWatch(self, "data", watching, nil)
      // shown again, the parent reads the files alone
      if watching, part != .files, !isShut { read() }
    }
  }

  var part: MVDataPart { shown }
  var revealed: String? { container }
  var real: Bool { realBox.state == .on }
  var rows: [MVOutlineRow] { tree.shownRows }
  var said: String { head.said }
  var preview: String {
    if !gridPart.isHidden { return grid.table.tabbed }
    return picture.isHidden ? text.string : "picture: \(picture.toolTip ?? "")"
  }

  /// The part shown, asked of the parent again with the container chosen, as Refresh asks it and as the screen changing
  /// reads it.
  @objc(read) final func read() { MVPaneSend(self, ["op": "control", "name": "dataRead", "part": part.name]) }

  func choosePart(_ part: MVDataPart) {
    shown = part
    awaited = nil
    if told.has(part) {
      showPart(part)
      return
    }
    sayNone(MVWord("Reading the app's data"), waits: true)
    read()
  }

  /// Nothing of the part shown is read: that it is being read, or why it is not and what a person can do.
  private final func sayNone(_ title: String, words: String = "", waits: Bool = false) {
    none.waits = waits
    none.mark(isShut ? "lock" : "cylinder.split.1x2", color: MVQuietColor())
    none.say(title, words: words)
    showPart(part)
  }

  private final func showPart(_ part: MVDataPart) {
    shown = part
    sections.chosen = part.rawValue
    revealing.isHidden = part != .files || told.files?.reveals != true
    query.isHidden = part != .sql
    editRow.isHidden = true
    chosen = nil
    // a part's own words are sought in it: what was typed for another goes
    search.stringValue = ""
    tree.filter = nil
    tree.selectKey(nil)
    showText("")
    list()
  }

  final func showText(_ words: String) {
    picture.isHidden = true
    gridPart.isHidden = true
    card.isHidden = false
    text.string = words
    hint.stringValue = MVWord(part.hint)
    hint.isHidden = !words.isEmpty
  }

  /// The part's rows, from what the parent last told of it.
  private final func list() {
    let rows = told.rows(part)
    tree.rows = rows
    // a preferences file and a database stand open as first told, their keys and tables in sight; what a person closes
    // stays closed, and the files' folders open as a person opens them
    let holds = part == .files ? [] : rows.filter { $0.children?.isEmpty == false }.map(\.key)
    let first = holds.filter { opened.insert($0).inserted }
    if !first.isEmpty { tree.expanded.formUnion(first) }
    showFound()
  }

  /// The part shown, told again: what a person sought, chose and is typing stays. What shows of a row that went goes
  /// with it, and a file or a table whose line says something new is asked for again.
  private final func listAgain(after was: DataTold) {
    let line = chosen.flatMap { tree.rowKeyed($0) }?.detail
    list()
    guard let key = chosen else { return }
    guard let row = tree.rowKeyed(key) else {
      tree.selectKey(nil)
      selected(nil)
      if awaited == key { showText("") }
      return
    }
    if case let .key(name, file) = DataRow(key) {
      showKey(told.prefs?.key(name, in: file), after: was.prefs?.key(name, in: file))
    } else if awaited == key, row.detail != line {
      chose(key)
    }
  }

  /// The value the key chosen has now: what a person typed over the one before stays, but for one hidden since.
  private final func showKey(_ now: DataPrefs.Key?, after was: DataPrefs.Key?) {
    guard let now else { return }
    let isHidden = was?.isWhole == true && !now.isWhole
    if isHidden || value.stringValue == was?.field ?? "" { value.stringValue = now.field }
    if text.string != now.says { showText(now.says) }
  }

  /// Another app's rows: what stood open and was chosen of the one before goes, and its real values, which the parent
  /// hides again for the app that came.
  private final func forgetTree() {
    realBox.state = .off
    told = DataTold()
    opened = []
    tree.expanded = []
    chosen = nil
    awaited = nil
  }

  /// A row a person chose, by a click or an arrow key; none leaves Save and Add File to the whole data.
  private final func selected(_ key: String?) {
    if let key {
      chose(key)
      return
    }
    chosen = nil
    editRow.isHidden = true
    nameTargets()
  }

  func choose(_ key: String) {
    tree.selectKey(key)
    chose(key)
  }

  /// What a row chosen does: a file shows, a table shows its rows, a key is to edit; a folder or a database is what
  /// Save, Add File and a query act on, and opens as its triangle or a double-click opens it.
  private final func chose(_ key: String) {
    chosen = key
    awaited = key
    editRow.isHidden = true
    nameTargets()
    switch DataRow(key) {
    case let .file(path) where told.files?.isFolder(path) != true:
      MVPaneSend(self, ["op": "control", "name": "dataOpen", "path": path])
    case let .table(name, database):
      MVPaneSend(self, ["op": "control", "name": "dataTable", "path": database, "table": name])
    case let .key(name, file):
      editRow.isHidden = false
      writes.stringValue = MVFormat("Writing quits %@", [appName])
      guard let key = told.prefs?.key(name, in: file) else { return }
      value.stringValue = key.field
      showText(key.says)
    default: break
    }
  }

  /// The parent's `answer`: a line of progress, a part read, a file opened, rows, what was done, or why not.
  func show(_ message: [AnyHashable: Any]) {
    switch DataAnswer(Told(message)) {
    case let .line(line): showLine(MVSentence(line))
    case let .closed(owner): showShut(owner)
    case let .read(part): showRead(part)
    // one that comes once another row or part is chosen is not what the pane shows now
    case let .opened(opened) where awaited == "f:\(opened.path)": showOpened(opened)
    case let .found(found) where found.isQuery ? part == .sql : awaited == found.key:
      // a query's rows are no row's: its table told again leaves them
      if found.isQuery { awaited = nil }
      grid.show(found.table)
      gridNote.stringValue = found.says
      card.isHidden = true
      picture.isHidden = true
      gridPart.isHidden = false
    case let .container(path):
      container = path
      if reveals { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)]) }
    case let .act(words, isRefused): showAct(words, isRefused: isRefused, message)
    case .opened, .found, nil: break
    }
  }

  private final func showLine(_ line: String) {
    // a read a person waits for begins: why the last one failed is no longer news
    head.clear(.failed)
    if told.has(part) || isShut { head.say(line) } else { sayNone(line, waits: true) }
  }

  private final func showShut(_ owner: DataOwner) {
    forgetTree()
    app = owner.app
    // said whole in the window's own words: the parent's refusal, run through the table, came out half translated
    lasting = owner.says
    head.say(lasting)
    head.clear()
    isShut = true
    sayNone(
      MVWord("This build keeps its data closed"),
      words: MVFormat(
        "%@'s data opens only from a debuggable build. Install a debuggable build of yours to see its files, "
          + "preferences and databases here.", [owner.name]))
  }

  private final func showRead(_ read: DataPart) {
    // another app's data: what was told of the one before goes
    let hasMoved = read.owner.app == nil || read.owner.app != app
    if hasMoved {
      forgetTree()
      app = read.owner.app
    }
    appName = read.owner.name
    // another app's, or one read at last: what was said of the one before, or why it was not read, goes
    let isNew = hasMoved || isShut
    if isNew { head.clear() }
    head.clear(.failed)
    let was = told
    told.take(read.part, read.told)
    isShut = false
    if read.part == part { isHiding = false }
    showContainers(read.owner)
    // the part shown was the app before's: drawn empty, and asked for again of this one
    if isNew, read.part != part { choosePart(part) }
    lasting = read.says
    head.say(lasting)
    if read.part != part { return }
    if isNew || !was.has(part) { showPart(part) } else { listAgain(after: was) }
  }

  private final func showOpened(_ opened: DataOpened) {
    guard let file = opened.picture else {
      showText(opened.text)
      return
    }
    picture.image = MVPictureFitting(file, NSSize(width: MVInspectorWidth, height: previewHigh), nil)
    picture.toolTip = opened.path
    picture.isHidden = false
    card.isHidden = true
  }

  /// What an act came to, or why not, in the parent's words, in the band: the head says whose data it is again.
  private final func showAct(_ words: String, isRefused: Bool, _ message: [AnyHashable: Any]) {
    // nothing came to hide the real values shown: they go, and why stands where they did. The refusal of an act, as of
    // a file that will not open, is no word on that read
    if isHiding, Told(message).flag("unread") == true {
      isHiding = false
      told = DataTold()
      value.stringValue = ""
    }
    if told.has(part) || !isRefused {
      head.say(lasting)
      // what can be taken back is said with that, at the pane's foot
      let back = MVToastAnswered(self, message) { [weak self] in if let self { MVPaneSend(self, $0) } }
      if back != nil { head.clear() } else { head.show(message) }
      return
    }
    // with nothing of the part read, why stands where it would
    if isShut { lasting = "" }
    isShut = false
    sayNone(MVWord("No data to show"), words: MVCapitalized(MVSentence(words)))
    head.say(lasting)
  }
}
