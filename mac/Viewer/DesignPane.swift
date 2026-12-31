// The Design pane: the screen shown against a design's frame, as the parent compares them for `check_screen` `design`.
// What stands apart, what the screen is missing and what it adds, each by its words and how sure it is; one chosen is
// marked on the device's picture and said whole under the list. A Figma link is read with the token saved in Settings ›
// Figma, which the pane only asks about, and a frame's file, dropped or chosen, needs none.
import AppKit
import UniformTypeIdentifiers

private let frameWords = "Figma frame link or frame file", frameHint = "Figma link or file"
private let fileWords = "Chooses a frame's file: Figma's JSON or XML, or Appdyno's own JSON"
/// The card's words, at the pane's own sizes, grown by the text size a person chose.
private let titleSize = 13.0, wordsSize = 12.0

extension String {
  var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

@_cdecl("MVDesignSymbol") func designSymbol(_ kind: NSString) -> NSString {
  DesignKind(told: kind as String).symbol as NSString
}
@_cdecl("MVDesignKind") func designKind(_ kind: NSString) -> NSString {
  DesignKind(told: kind as String).word as NSString
}
@_cdecl("MVDesignSays") func designSays(_ row: NSDictionary) -> NSString {
  DesignDifference(Told(row)).says as NSString
}
@_cdecl("MVDesignPlaceOf") func designPlaceOf(_ row: NSDictionary) -> NSDictionary? {
  DesignDifference(Told(row)).place
}
@_cdecl("MVDesignIn") func designIn(_ board: NSPasteboard) -> NSString? {
  let dragged = board.readObjects(forClasses: [NSURL.self])?.first as? URL
  guard let url = dragged ?? board.string(forType: .string).flatMap({ URL(string: $0.trimmed) }) else { return nil }
  if url.isFileURL { return ["json", "xml"].contains(url.pathExtension.lowercased()) ? url.path as NSString : nil }
  let host = url.host ?? ""
  let figma = url.scheme == "https" && (host == "figma.com" || host.hasSuffix(".figma.com"))
  return figma ? url.absoluteString as NSString : nil
}

@objc @implementation extension MVDesignPane {
  var onSend: (([AnyHashable: Any]) -> Void)?
  var onMark: (([AnyHashable: Any]?) -> Void)?
  var onCompare: (([AnyHashable: Any]?) -> Void)?
  let head = MVPaneHead(saying: "", refresh: "designAgain", target: nil, action: #selector(again))
  // what to compare with stands where every pane has what its list is of, and Compare at the foot: neither moves as
  // what came of it comes
  lazy var column = MVPaneFrame(
    in: self, segments: nil, head: head, narrows: [MVFieldPlate(field, nil), chooseButton],
    shows: [token, found, none, list, card, notes, MVPaneGap()], adds: [], acts: [compareButton])
  @objc(_list) final let list = MVList()
  final let card = DesignCard()
  private let field = MVSendField("designFrame", frameHint, frameWords, NSNull(), #selector(compareTyped))
  private let compareButton = MVPlaceMain("Compare", "designCompare", NSNull(), #selector(compareTyped))
  private let chooseButton = MVPlaceButton("Choose File…", "designChoose", NSNull(), #selector(chooseFile))
  /// Where a link needs a token and none is saved: the words, and Open Settings… beside them.
  private let token = MVPaneStack([], 6)
  /// How much matched and what did not, over the list; and under it, what was not compared.
  private let found = MVPaneNote(""), notes = MVPaneNote("")
  /// Before the first comparison: what the pane is for, in the middle of its room.
  @nonobjc private lazy var none: NSView = {
    let none = MVEmptyState(name: "designNone", symbol: "ruler", acts: [], inPane: true)
    none.say(
      MVWord("Compare with a design"), words: MVWord("Paste a Figma link here, or drop it on the device."))
    return none.room()
  }()
  @nonobjc private var shown: DesignCompared?
  /// What was last asked to be compared, which Refresh compares again.
  private var asked: String?
  private var chosen: String?
  private var marked = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    for control in [head.refresh, field, compareButton, chooseButton] as [NSControl?] { control?.target = self }
    head.refresh?.toolTip = MVWord("Compares the screen shown with the same frame again")
    field.delegate = self
    chooseButton.toolTip = MVWord(fileWords)
    let needs = MVPaneNote("A Figma link needs a token, saved in Settings › Figma. A frame's file needs none.")
    let settings = MVPlaceButton("Open Settings…", "designSettings", self, #selector(openSettings))
    // the column was made empty: what it is made with takes its width, and what comes later has to be told
    needs.setContentHuggingPriority(.init(1), for: .horizontal)
    for part in [needs, MVPaneFoot([], [settings])] { token.addArrangedSubview(part) }
    list.inColumn = true
    list.setAccessibilityLabel(MVWord("Design differences"))
    list.setContentHuggingPriority(.init(1), for: .vertical)
    list.onSelect = { [weak self] row in self?.mark(row?.key) }
    offerOnRows()
    notes.maximumNumberOfLines = 0
    notes.isSelectable = true
    for later in [token, found, list, card, notes] { later.isHidden = true }
    // made with the pane: what it says is asked for before it shows
    _ = column
    card.act(self)
    registerForDraggedTypes([.fileURL, .URL, .string])
    let told = NotificationCenter.default
    told.addObserver(self, selector: #selector(figmaChanged), name: .MVFigmaChanged, object: nil)
    told.addObserver(self, selector: #selector(fontsChanged), name: .MVPaneFontsChanged, object: nil)
    fontsChanged()
    card.show(nil)
    enableCompare()
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  var compared: [AnyHashable: Any]? { shown?.told }
  var rows: [MVRow] { list.rows }
  var said: String { [head.said, found.stringValue].joined(separator: "\n") }
  final var chosenDifference: DesignDifference? { shown?.difference(at: chosen) }
  final func difference(at key: String?) -> DesignDifference? { shown?.difference(at: key) }

  /// How Figma's token stands is asked each time the pane comes into sight; a mark stays on the picture only while it
  /// shows.
  var watching = false {
    didSet {
      if watching == oldValue { return }
      if watching { MVFigmaAsk("status", nil) } else { mark(nil) }
    }
  }

  func focus() { window?.makeFirstResponder(field) }

  /// Nothing named is nothing to compare: Compare waits for a frame, Refresh for one that was compared.
  private final func enableCompare() {
    let named = !field.stringValue.trimmed.isEmpty
    let can = "Compares the screen shown with the frame", cannot = "Paste a Figma link or choose a frame's file first"
    compareButton.isEnabled = named
    compareButton.toolTip = MVWord(named ? can : cannot)
    guard let refresh = head.refresh else { return }
    if !refresh.busy { refresh.isEnabled = asked != nil }
    // with nothing compared there is nothing to compare again
    refresh.isHidden = asked == nil
  }

  func controlTextDidChange(_: Notification) {
    enableCompare()
    sayToken()
  }

  private func compareTyped() { compare(field.stringValue) }
  private func again() { if let asked { compare(asked) } }

  func compare(_ design: String) {
    let design = design.trimmed
    if design.isEmpty {
      focus()
      return
    }
    field.stringValue = design
    asked = design
    enableCompare()
    begin()
    head.band.sending(MVWord("Comparing with the design"))
    head.refresh?.busy = true
    sayToken()
    MVPaneSend(self, ["op": "control", "name": "designCompare", "design": design])
  }

  /// A comparison was asked for, here or by what the parent says of one: the head tells of it from now on.
  private final func begin() { none.isHidden = true }

  private func chooseFile() {
    if MVPlaceIsBehind() { MVOpenOutside("frame panel") }
    guard !MVPlaceIsBehind(), let window else { return }
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [.json, .xml]
    panel.message = MVWord(fileWords)
    panel.beginSheetModal(for: window) { [weak self] answer in
      if answer == .OK, let path = panel.url?.path { self?.compare(path) }
    }
  }

  private func openSettings() { MVSettings.shared.show() }

  /// A Figma link with no token saved says where to save one, once the parent has said how the token stands: before
  /// that, nothing is known, and nothing is said.
  private final func sayToken() {
    let typed = field.stringValue, figma = MVFigma.shared
    let link = typed.hasPrefix("https://") && typed.contains("figma.com")
    token.isHidden = !(figma.known && !figma.saved && (link || shown == nil))
  }

  private func figmaChanged() {
    sayToken()
    card.enable()
  }

  /// The card's words and the notes at the size a person chose.
  private func fontsChanged() {
    card.title.font = MVPaneFont(titleSize, .semibold)
    card.words.font = MVPaneFont(wordsSize, .regular)
    notes.font = card.words.font
  }

  /// Esc closes the comparison over the device, where the pane has the keyboard: on the device, Esc is the device's
  /// key.
  override open func cancelOperation(_: Any?) { onCompare?(nil) }

  override open func draggingEntered(_ sender: any NSDraggingInfo) -> NSDragOperation {
    designIn(sender.draggingPasteboard) == nil ? [] : .copy
  }

  override open func performDragOperation(_ sender: any NSDraggingInfo) -> Bool {
    guard let design = designIn(sender.draggingPasteboard) else { return false }
    compare(design as String)
    return true
  }

  func choose(_ key: String?) {
    list.selectKey(key)
    mark(key)
  }

  /// The difference chosen, marked where it stands on the picture and said whole under the list; none takes the mark
  /// away.
  private final func mark(_ key: String?) {
    chosen = key
    let one = chosenDifference, stood = !card.isHidden
    card.show(one)
    if one != nil, !stood { DispatchQueue.main.async { [list] in list.showSelected() } }
    if one?.place == nil, !marked { return }
    marked = one?.place != nil
    onMark?(one?.place as? [AnyHashable: Any])
  }

  /// The differences under a heading for each kind, counted, in the order the parent found them.
  private final func rowsOf(_ compared: DesignCompared) -> [MVRow] {
    DesignKind.allCases.flatMap { kind -> [MVRow] in
      let these = compared.rows.enumerated().filter { $1.kind == kind }
      if these.isEmpty { return [] }
      let heading = MVRow.headerNamed("\(MVWord(kind.word)) · \(MVCount(UInt(these.count)))")
      return [heading] + these.map { at, one in
        let row = MVRow()
        row.title = one.title
        row.detail = "\(one.says) · \(one.sure)"
        row.wraps = true
        row.help = one.line ?? row.detail
        row.symbol = kind.symbol
        row.tint = kind.tint
        row.key = "\(at)"
        return row
      }
    }
  }

  /// The parent's `design` answer: a step of the compare, the comparison, why there is none, or what a comment came to.
  func show(_ answer: [AnyHashable: Any]) {
    if answer["posted"] != nil {
      posted(answer)
      return
    }
    begin()
    if answer["ok"] != nil { head.refresh?.busy = false }
    guard (answer["ok"] as? NSNumber)?.boolValue == true, let now = DesignCompared(answer["compared"]) else {
      head.show(answer)
      return
    }
    head.clear()
    mark(nil)
    shown = now
    // the head says what was compared with what, over what was found; the notes under the list, what was not compared
    head.say(now.head)
    found.stringValue = now.found.joined(separator: "\n")
    found.isHidden = false
    notes.stringValue = now.notes.joined(separator: "\n")
    notes.isHidden = now.notes.isEmpty
    list.rows = rowsOf(now)
    list.isHidden = false
    sayToken()
    onCompare?(now.told)
  }

  /// The card's words wrap at the width the pane has, as the Accessibility pane's do.
  override open func layout() {
    let wide = bounds.width - 24
    for said in [card.title, card.words, notes] where wide > 0 && said.preferredMaxLayoutWidth != wide {
      said.preferredMaxLayoutWidth = wide
    }
    super.layout()
  }
}
