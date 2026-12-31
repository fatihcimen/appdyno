// What a person does in the Data pane: the part shown filtered, a folder opened, real values shown, a query asked and
// its rows copied as CSV, a key set or removed past a question, and a file pulled to the Desktop, pushed in, or its
// container shown in Finder, each by the name the parent takes it by.
import AppKit

@objc(Acts) @implementation extension MVDataPane {
  final func newEditRow() -> NSView {
    let save = MVPlaceMain("Set", "dataSet", self, #selector(save))
    let remove = MVPlaceButton("Remove", "dataRemove", self, #selector(remove))
    // Set, what the field is for, trailing
    let edit = NSStackView(views: [value, remove, save])
    edit.spacing = 8
    // the parent quits the app to write its preferences, which it would write over: said before a person sets one
    writes.identifier = .init("dataWrites")
    return MVPaneStack([edit, writes], 4)
  }

  final func newGridPart() -> NSView {
    grid.setAccessibilityLabel(MVWord("The rows of the table"))
    let copy = MVPlaceButton("Copy as CSV", "dataCopyCSV", self, #selector(copyCSV))
    let part = MVPaneStack([MVCardInset(grid, 2, 2), MVPaneFoot([gridNote], [copy])], 6)
    part.isHidden = true
    return part
  }

  /// Add File and the rest at the pane's foot, each as wide as its words, and Save, its primary act, trailing.
  final func setUpFoot() {
    paneMore(more, "dataMore")
    let acts = [(realBox, "Show Real Values", "dataReal", #selector(realPressed)),
      (revealing, "Reveal in Finder", "dataReveal", #selector(reveal))]
    for (item, title, name, action) in acts {
      (item.title, item.identifier, item.target, item.action) = (MVWord(title), .init(name), self, action)
      more.menu?.addItem(item)
    }
    realBox.toolTip = MVWord("Shows the values hidden as secrets in this window, until the pane hides")
    markReal(false)
    // a long name is cut in its middle, its ends being what tells one file from another, and widens no Inspector for it
    pulling.lineBreakMode = .byTruncatingMiddle
    pulling.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    nameTargets()
  }

  /// The app's own container and each of its App Groups, where it is in any: a group's data is the app's too.
  final func newContainers() -> NSPopUpButton {
    let choice = NSPopUpButton()
    choice.identifier = .init("dataContainer")
    choice.setAccessibilityLabel(MVWord("Container"))
    choice.target = self
    choice.action = #selector(containerChosen)
    choice.isHidden = true
    // a group's long name gives way to the Inspector's width, cut in its middle, its ends being what tells one from
    // another, and whole under the pointer and in the menu: in Turkish, "Uygulama Grubu" and a name of 41 letters held
    // the Inspector at 459 points
    choice.lineBreakMode = .byTruncatingMiddle
    let gives = NSLayoutConstraint.Priority(NSLayoutConstraint.Priority.fittingSizeCompression.rawValue - 1)
    choice.setContentCompressionResistancePriority(gives, for: .horizontal)
    return choice
  }

  final func showContainers(_ owner: DataOwner) {
    containers.isHidden = owner.groups.isEmpty
    containers.removeAllItems()
    containers.addItem(withTitle: MVWord("The app's own data"))
    containers.lastItem?.representedObject = ""
    for group in owner.groups {
      containers.addItem(withTitle: MVFormat("App Group %@", [group]))
      containers.lastItem?.representedObject = group
    }
    containers.selectItem(at: max(0, containers.indexOfItem(withRepresentedObject: owner.app)))
    containers.toolTip = containers.titleOfSelectedItem
  }

  private func containerChosen() {
    containers.toolTip = containers.titleOfSelectedItem
    let group = containers.selectedItem?.representedObject as? String ?? ""
    MVPaneSend(self, ["op": "control", "name": "dataRead", "part": part.name, "group": group])
  }

  private func copyCSV(_ sender: NSButton) {
    MVCopyText(grid.table.csv, MVPlaceBoard())
    MVSayCopied(sender)
  }

  @objc(searched) final func searched() {
    tree.filter = search.stringValue
    showFound()
  }

  /// The part's rows, or why none stands: the search keeps none, or nothing of the part is read, and then what works on
  /// it goes too, and comes back with it.
  final func showFound() {
    let isRead = told.has(part), sought = search.stringValue
    let isLost = isRead && !sought.isEmpty && tree.shown == 0
    room.isHidden = isRead && !isLost
    tree.isHidden = !room.isHidden
    column.hasSegments = !isShut
    column.hasNarrows = isRead
    column.hasFoot = isRead
    // a file is added among the files
    pushing.isHidden = part != .files
    revealing.isHidden = told.files?.reveals != true
    if !isRead { for view in [query, card, picture, gridPart, editRow] { view.isHidden = true } }
    if !isLost { return }
    none.waits = false
    none.mark("magnifyingglass", color: MVQuietColor())
    none.say(MVFormat("No match for “%@”", [sought]), words: "")
  }

  func openRow(_: Any?) {
    let view = tree.outlineView, at = view.clickedRow >= 0 ? view.clickedRow : view.selectedRow
    let row = at >= 0 ? view.item(atRow: at) : nil
    if !view.isExpandable(row) { return }
    if view.isItemExpanded(row) { view.collapseItem(row) } else { view.expandItem(row) }
  }

  /// The mark a person sees while values stand as they are in this window, which its menu's tick alone would hide.
  final func markReal(_ shows: Bool) {
    realBox.state = shows ? .on : .off
    paneMoreFace(more, shows ? "eye.circle.fill" : "ellipsis.circle", shows ? MVOrange() : nil)
    more.toolTip = MVWord(shows ? "More. Real values show in this window." : "More")
  }

  private func realPressed(_: Any?) { showReal(!real) }

  private final func realChosen() {
    MVPaneSend(self, ["op": "control", "name": "dataReal", "on": real])
    // what shows is read again as the person now asked for it, and what was read before of the other parts goes
    told.keep(only: part)
    // a file or a query's rows shown as they are go at once, as the box says
    isHiding = !real
    if isHiding { showText("") }
    let again = chosen
    read()
    // a file or a table chosen is read again as it now reads
    switch DataRow(again) {
    case .file where !isFolderChosen, .table: again.map(choose)
    default: break
    }
  }

  func showReal(_ shows: Bool) {
    markReal(shows)
    realChosen()
  }

  /// The database a query goes to: the one chosen or whose table is, else the only one.
  private final var chosenDatabase: String? {
    switch DataRow(chosen) {
    case let .database(path), let .table(_, database: path): path
    default: told.databases?.only
    }
  }

  func query(_ text: String) {
    guard let database = chosenDatabase else {
      // what to do first, in the band; asked, its answer shows in the card
      head.tell(MVWord("Choose a table of the database to ask"), what: "", tone: .caution)
      return
    }
    head.clear()
    MVPaneSend(self, ["op": "control", "name": "dataQuery", "path": database, "query": text])
  }

  @objc(queried) final func queried() { if !query.stringValue.isEmpty { query(query.stringValue) } }

  /// Sets or removes the key chosen, of the app shown; the window then offers its value back.
  func setChosen(_ value: String?) {
    guard case let .key(name, file) = DataRow(chosen) else { return }
    let message = ["op": "control", "name": "dataSet", "app": app ?? "", "file": file, "key": name]
    MVPaneSend(self, message.merging(value.map { ["value": $0] } ?? [:]) { $1 })
  }

  /// A key whose value is hidden or cut starts with nothing to set: Set asks for one, and empties no value unasked.
  @objc(save) final func save() {
    if value.stringValue.isEmpty, case let .key(name, file) = DataRow(chosen),
      told.prefs?.key(name, in: file)?.isWhole == false {
      window?.makeFirstResponder(value)
      return
    }
    setChosen(value.stringValue)
  }

  func remove(_: Any?) { setChosen(nil) }

  /// The path of the file or folder chosen.
  private final var chosenPath: String? { if case let .file(path) = DataRow(chosen) { path } else { nil } }
  private final var isFolderChosen: Bool { chosenPath.map(isFolder) ?? false }
  private final func isFolder(_ path: String) -> Bool { told.files?.isFolder(path) ?? false }

  /// The folder a pushed file goes in: the one chosen, or the one the file chosen stands in; none, the top.
  private final var chosenFolder: String {
    guard let path = chosenPath else { return "" }
    return isFolder(path) ? path : (path as NSString).deletingLastPathComponent
  }

  /// Save and Add File say what they take and where they put it, as the choice changes.
  final func nameTargets() {
    let path = chosenPath ?? "", folder = chosenFolder
    pulling.title = path.isEmpty
      ? MVWord("Save All to Desktop") : MVFormat("Save “%@”", [(path as NSString).lastPathComponent])
    pulling.toolTip = path.isEmpty
      ? MVWord("Copies all the app's data to a new folder on the Desktop")
      : MVFormat("Copies %@ to a new folder on the Desktop", [path])
    pushing.toolTip = folder.isEmpty
      ? MVWord("Puts a file of this Mac in the top folder of the app's data")
      : MVFormat("Puts a file of this Mac in %@", [folder])
  }

  @objc(reveal) final func reveal() { MVPaneSend(self, ["op": "control", "name": "dataReveal"]) }

  @objc(pull) final func pull() {
    var message = ["op": "control", "name": "dataPull"]
    message["path"] = chosenPath
    MVPaneSend(self, message)
  }

  func pushFile(_ file: String) { push(file, to: chosenFolder, of: app) }

  private final func push(_ file: String, to folder: String, of app: String?) {
    MVPaneSend(self, ["op": "control", "name": "dataPush", "app": app ?? "", "file": file, "folder": folder])
  }

  /// A file a person picks; one of its name the app has goes from its place, and the window offers it back.
  @objc(push) final func push() {
    guard let window else { return }
    let panel = NSOpenPanel()
    panel.canChooseDirectories = false
    panel.allowsMultipleSelection = false
    // where the button says it goes, though the files are read again while the panel stands
    let folder = chosenFolder, app = app
    panel.beginSheetModal(for: window) { [self] answer in
      if answer == .OK, let file = panel.url?.path { push(file, to: folder, of: app) }
    }
  }
}
