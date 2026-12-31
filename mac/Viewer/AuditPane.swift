// The Accessibility pane: what `check_screen` finds on the screen shown, as the parent's rules judge it under the
// standard chosen, read once a screen has settled and never while a recording runs. WCAG's failures first, certain
// before likely, then what a person must check, then what the platform and good practice ask, and the criteria no check
// tested: none of it says the app passes. Each row names the element by its words and what it fails; one chosen is
// marked on the device's picture, as the element under the pointer is, and said whole under the list: how sure, what is
// wrong, where to look in the source and how to fix it.
import AppKit

/// The standards `check_screen` takes, by its ids: their names are a standard's, said in no other language.
private let standards = [
  ("wcag22-aa", "WCAG 2.2 AA"), ("wcag21-aa", "WCAG 2.1 AA"), ("wcag20-aa", "WCAG 2.0 AA"),
  ("wcag22-aaa", "WCAG 2.2 AAA")
]

private let cardWide = 264.0, lineWide = 288.0, dimmed = 0.5
/// A row that opens or closes the group it heads, by the group's English name after this.
private let groupKey = "group:"
private var exports: String { MVWord("Saves the check shown, whole, in a folder on the Desktop") }

/// A pop-up whose size is asked of the system once for what it shows and holds: on macOS 26 each ask is a layout of
/// SwiftUI's, and the pane's two held its first show with nothing found 9 ms of 11.
final class KeptSizeChoice: NSPopUpButton {
  private static var sizes: [String: NSSize] = [:]

  override var intrinsicContentSize: NSSize {
    let look = "\(pullsDown) \(controlSize.rawValue) \(font?.pointSize ?? 0) \(title)"
    let key = ([look] + itemTitles).joined(separator: "\u{1f}")
    if let kept = Self.sizes[key] { return kept }
    let size = super.intrinsicContentSize
    Self.sizes[key] = size
    return size
  }
}

@objc @implementation extension MVAuditPane {
  var onSend: (([AnyHashable: Any]) -> Void)?
  var onMark: (([AnyHashable: Any]?) -> Void)?
  // what the last check found, counted, or where one stands; its Refresh checks the screen shown again
  let head = MVPaneHead(
    saying: "Checks the screen shown", refresh: "auditAgain", target: nil, action: #selector(checkAgain))
  // the standard at its own width, with ⋯ at the row's end, over what it judges; Check With Settings, what the pane
  // does that nothing else does, at the foot's end, and Export at its start with the folder it last wrote beside it
  lazy var column = MVPaneFrame(
    in: self, segments: nil, head: head, narrows: [MVPaneFoot([standard], [more])],
    shows: [tested, checksNow, sweeping, restoring, none, list, room, card, MVPaneGap()],
    adds: [exporting, revealing], acts: [sweepAll])
  /// How much the last check tested, that it is no conformance result, and what a baseline file says of it.
  @objc(_tested) private final let tested = MVPaneNote("")
  /// Check Now, in sight while the screen never stays the same long enough to be checked by itself.
  private lazy final var checksNow = MVPaneFoot(
    [], [MVPlaceButton("Check Now", "auditNow", self, #selector(checkAgain))])
  @objc(_standard) final let standard = KeptSizeChoice()
  /// ⋯: Check With Settings, a setting alone, Baseline… and Update Baseline.
  @objc(_more) final let more: NSPopUpButton = KeptSizeChoice(frame: .zero, pullsDown: true)
  final let sweepOne = NSMenuItem(title: MVWord("Check With One Setting"), action: nil, keyEquivalent: "")
  @objc(_baseline) lazy final var baseline = item("Baseline…", "auditBaselineChoose", #selector(openBaseline))
  @objc(_update) lazy final var update = item("Update Baseline", "auditBaselineUpdate", #selector(updateBaseline))
  lazy final var sweepAll = MVPlaceMain("Check With Settings", "auditSweep", self, #selector(sweepEach))
  @objc(_export) private lazy final var exporting = MVPlaceButton("Export", "auditExport", self, #selector(exportCheck))
  @objc(_reveal) lazy final var revealing = MVSymbolButton(
    named: "auditReveal", symbol: "folder", size: 14, label: "Show in Finder", target: self,
    action: #selector(showExport))
  /// A check with settings under way: its step now, how long it has taken, and Stop; the rows under say each step as it
  /// came.
  @objc(_sweeping) final let sweeping = MVNewWait(.note, MVInspectorWidth)
  @objc(_restore) lazy final var restoring = MVPlaceButton(
    "Restore Settings", "auditRestore", self, #selector(restoreLeft))
  @objc(_list) final let list = MVList()
  /// The finding chosen, whole: what it fails, how sure, what is wrong, where and how to fix it.
  @objc(_cardTitle) private final let cardTitle = MVWrappedText("", .strong)
  @objc(_cardWords) private final let cardWords = MVPaneNote("")
  @objc(_card) private lazy final var card = newCard()
  @objc(_none) private final let none = MVPaneNote("")
  /// In the findings' place until a check of this screen has any, in a room of its own: what the check waits for, or
  /// why the screen was not checked.
  @objc(_unchecked) private final let unchecked = MVEmptyState(
    name: "auditNone", symbol: "accessibility", acts: [], inPane: true)
  private lazy final var room = unchecked.room()

  /// The last check told of, whatever its state, and the last that ended: what was found stands until the next begins.
  @nonobjc final var audit: Audit?
  @nonobjc final var found: Audit?
  /// The last check with settings, its steps as they came, and what putting back what it could not came to.
  @nonobjc final var swept: AuditSweep?
  @nonobjc final var steps: [String] = []
  @nonobjc final var putBack: AuditSaid?
  /// The folder the last Export wrote, which Show in Finder opens: it stays past the next check, as the folder does.
  final var exported: String?
  /// The groups a person opened of those that stand closed, by their English names.
  private final var opened: Set<String> = []
  private final var isMarked = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    head.refresh?.target = self
    // on as many lines as it takes, four and more over a screen that keeps changing; and with what a baseline file says
    tested.maximumNumberOfLines = 0
    MVHoldContent(tested)
    MVWrapsAtItsWidth(tested, lineWide)
    tested.isHidden = true
    checksNow.isHidden = true
    setUpStandard()
    setUpActs()
    exporting.toolTip = exports
    exporting.isEnabled = false
    revealing.isHidden = true
    none.maximumNumberOfLines = 0
    MVHoldContent(none)
    none.isHidden = true
    sayUnchecked()
    setUpList()
    // made with the pane: its first line and its list are asked for before it shows
    _ = column
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  private final func setUpStandard() {
    for (id, name) in standards {
      standard.addItem(withTitle: name)
      standard.lastItem?.representedObject = id
    }
    standard.identifier = .init("auditStandard")
    standard.setAccessibilityLabel(MVWord("Standard"))
    standard.toolTip = MVWord("What the findings are counted against")
    standard.target = self
    standard.action = #selector(standardChosen)
  }

  private final func setUpList() {
    list.inColumn = true
    list.rowMenu = MVCopyMenu(list)
    list.setAccessibilityLabel(MVWord("Accessibility findings"))
    list.setContentHuggingPriority(.init(1), for: .vertical)
    list.onSelect = { [weak self] row in
      guard let key = row?.key, key.hasPrefix(groupKey) else {
        self?.mark(row?.key)
        return
      }
      // a group opened or closed lists anew, after the choice that asked for it is done
      DispatchQueue.main.async { self?.toggle(String(key.dropFirst(groupKey.count))) }
    }
  }

  private final func newCard() -> NSView {
    // a finding of two criteria names both, on two lines where one is too short
    cardWords.maximumNumberOfLines = 0
    cardWords.isSelectable = true
    for said in [cardTitle, cardWords] {
      said.preferredMaxLayoutWidth = cardWide
      MVHoldContent(said)
    }
    let words = MVPaneStack([cardTitle, cardWords], 4)
    words.setHuggingPriority(.init(1), for: .horizontal)
    let card = MVCardInset(words, 8, 12)
    card.isHidden = true
    return card
  }

  /// A mark stays on the picture only while the pane shows.
  var watching = false {
    didSet {
      if watching == oldValue { return }
      MVPaneWatch(self, "accessibility", watching, nil)
      if !watching { mark(nil) }
    }
  }

  func choose(_ key: String?) { list.selectKey(key) }

  private func checkAgain() { MVPaneSend(self, ["op": "control", "name": "auditAgain"]) }

  final var standardChoice: String { standard.selectedItem?.representedObject as? String ?? standards[0].0 }

  private func standardChosen() {
    MVPaneSend(self, ["op": "control", "name": "auditStandard", "standard": standardChoice])
  }

  private func exportCheck() { MVPaneSend(self, ["op": "control", "name": "auditExport"]) }

  private func showExport() {
    if let exported { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: exported)]) }
  }

  /// The finding chosen, of the screen as it is or of a setting's, marked where it stands on the picture and said whole
  /// under the list; one with no place, or none, takes the mark away.
  private final func mark(_ key: String?) {
    let one = ((found?.issues ?? []) + (swept?.issues ?? [])).first { $0.choice == key }
    // a setting's finding by the sweep's names, where it gave them
    let names = (one?.variant == nil ? nil : swept?.names) ?? found?.names ?? AuditNames(Told(nil))
    let stood = !card.isHidden
    card.isHidden = one == nil
    cardTitle.stringValue = one?.title(names) ?? ""
    cardWords.stringValue = one?.whole(names) ?? ""
    // the card takes the list's foot: the row chosen stays in sight above it
    if one != nil, !stood { DispatchQueue.main.async { [list] in list.showSelected() } }
    if one?.place == nil, !isMarked { return }
    isMarked = one?.place != nil
    if key == nil { list.selectKey(nil) }
    onMark?(one?.place as? [AnyHashable: Any])
  }

  /// A group opened or closed, and nothing left chosen: a second click on its row closes what the first opened.
  private final func toggle(_ group: String) {
    if opened.remove(group) == nil { opened.insert(group) }
    listFound()
    list.selectKey(nil)
    mark(nil)
  }

  /// A group's rows under a heading that counts what they hold, as the head counts it: a row of findings that say the
  /// same at one place counts each. One that stands closed until a person opens it is a row to choose.
  final func group(_ name: String, _ rows: [MVRow], counted: Int, isClosed: Bool = false) -> [MVRow] {
    if rows.isEmpty { return [] }
    let title = "\(MVWord(name)) · \(MVCount(UInt(counted)))", isOpen = !isClosed || opened.contains(name)
    if !isClosed { return [.headerNamed(title)] + rows }
    let toggle = MVRow()
    toggle.title = title
    toggle.symbol = isOpen ? "chevron.down" : "chevron.right"
    toggle.help = isOpen ? MVWord("Hides them") : MVWord("Shows them")
    toggle.key = "\(groupKey)\(name)"
    return [toggle] + (isOpen ? rows : [])
  }

  /// What the last check found, by group: WCAG's failures and what a person must check open, the rest a person opens.
  final func listFound() {
    let issues = found?.issues ?? [], names = found?.names ?? AuditNames(Told(nil))
    // the parent sends them failed first, certain before likely: a platform's or good practice's are never WCAG's
    // failures
    let these = { (kind: AuditFinding.Kind, name: String, isClosed: Bool) in
      let own = issues.filter { $0.kind == kind }, count = own.reduce(0) { $0 + $1.count }
      return self.group(name, own.map { $0.row(names) }, counted: count, isClosed: isClosed)
    }
    let gone = (found?.was ?? []).map { $0.goneRow(names) }
    let untested = (found?.untested ?? []).map { criterion in
      let row = wordsRow(names.whole(criterion))
      row.key = "untested:\(criterion)"
      return row
    }
    list.rows = these(.failed, "Failed", false) + these(.person, "For a person to check", false)
      + these(.platform, "Platform guidance", true) + these(.practice, "Best practice", true)
      + group("Since the last check", gone, counted: gone.count) + sweepRows()
      + group("Not tested here", untested, counted: untested.count, isClosed: true)
    list.isHidden = list.rows.isEmpty
  }

  /// The parent's `audit`: where it stands, the standard it judged by, and what it found once done; or its answer of a
  /// check with settings.
  func show(_ message: [AnyHashable: Any]) {
    let told = Told(message)
    if told.words("op") == "answer" { take(AuditAnswer(told)) } else { show(Audit(told)) }
  }

  @nonobjc private final func show(_ now: Audit) {
    audit = now
    let chosen = standard.indexOfItem(withRepresentedObject: now.standard)
    if chosen >= 0 { standard.selectItem(at: chosen) }
    // what was found stands, dimmed, until the next audit's result takes its place: a re-check of the screen a person
    // is fixing empties nothing they read. Export saves the check under way, so it waits for it
    let isReading = now.state == .reading, isOver = now.state == .done || now.state == .failed
    // what a write came to stands until the check after it begins
    if isReading { head.clear() }
    if isReading || isOver { mark(nil) }
    if isOver {
      found = now
      listFound()
    }
    for part in [tested, list] { part.alphaValue = isReading ? dimmed : 1 }
    checksNow.isHidden = now.state != .moving
    sayState()
    enableActs()
    // a re-check runs by itself as the screen changes: Refresh shows it reads, and waits for it
    head.refresh?.busy = isReading
    exporting.isEnabled = !isReading && found?.isWhole == true
    // a button held while the check runs says what it waits for
    exporting.toolTip = isReading ? MVWord("Waits for the check under way, then saves it") : exports
    // nothing listed is no pass: it says what was not tested, with no mark of success
    none.isHidden = now.state != .done || found?.issues.isEmpty == false
    let untested = MVCount(UInt(now.untested.count))
    none.stringValue = MVFormat(
      "No failure found by these checks. %@ criteria were not tested here.", [untested])
  }

  /// With no check of this screen to list: what the next one waits for, or why there was none.
  private final func sayUnchecked() {
    let state = audit == nil ? .waiting : audit?.state, isFailed = state == .failed
    unchecked.waits = state == .waiting || state == .reading
    unchecked.mark(
      isFailed ? "exclamationmark.triangle" : "accessibility", color: isFailed ? MVMarkAmber() : MVQuietColor())
    switch state {
    case .failed:
      unchecked.say(MVWord("The screen was not checked"), words: MVCapitalized(MVSentence(audit?.why ?? "")))
    case .moving:
      unchecked.say(MVWord("The screen keeps changing"), words: MVWord("It is checked by itself once it stands still."))
    default:
      let waits = state == .waiting ? MVWord("The check starts by itself.") : ""
      unchecked.say(Audit(Told(["state": state?.rawValue ?? ""])).says(over: nil), words: waits)
    }
  }

  private final func sayState() {
    let isWhole = found?.isWhole == true, isMoving = audit?.state == .moving
    if let counted {
      head.say(counted.failed, then: counted.rest)
    } else {
      head.say(isWhole ? audit?.says(over: found) ?? "" : MVWord("Checks the screen shown"))
    }
    // it stands, dimmed as the findings are, while the next check runs: they would jump up by its lines and back
    tested.stringValue = isWhole ? (isMoving ? audit : found)?.says(over: found) ?? "" : ""
    tested.isHidden = tested.stringValue.isEmpty
    // the baseline file's path is long, and is asked for seldom: under the pointer
    tested.toolTip = found?.baselineFile.map { ($0 as NSString).abbreviatingWithTildeInPath }
    room.isHidden = isWhole
    if !isWhole { sayUnchecked() }
  }

  /// What the check shown found, counted: the last one's, over a screen that has kept changing since.
  private final var counted: (failed: String, rest: String)? {
    (audit?.state == .done ? audit : audit?.state == .moving ? found : nil)?.counted
  }

  var rows: [MVRow] { list.rows }
  var said: String { counted == nil ? head.said : "\(head.said)\n\(tested.stringValue)" }

  /// The card's words wrap at the width the pane has: an Inspector beside scroll bars that always show, as a mouse's
  /// Mac has them, is narrower than 288 points, and words wrapped at 288 there were cut. The head's wrap at theirs by
  /// themselves.
  override open func layout() {
    let wide = bounds.width - 24
    for said in [cardTitle, cardWords] where wide > 0 && said.preferredMaxLayoutWidth != wide {
      said.preferredMaxLayoutWidth = wide
    }
    super.layout()
  }
}
