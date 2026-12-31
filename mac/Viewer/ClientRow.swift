// One AI client on AI Clients: its icon, its name over how it stands, the one thing to do about it now, and the rest
// under ⋯. What came of a person's act stands under it.
import AppKit

/// Where a client's words begin beside its icon, and the line under its row.
let clientWords = 40.0
private let iconSide = 28.0, stateMark = 12.0, rowTall = 10.0, showSeconds = 0.2

/// What a person can do with a client, by the word its control's name begins with.
enum ClientDeed: String, CaseIterable {
  case undo, add, remove, test, read, show

  /// A control's own name: the deed, and the client it is of.
  static func named(_ name: String) -> (deed: ClientDeed, client: String)? {
    let parts = name.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
    guard parts.count == 2, let deed = ClientDeed(rawValue: parts[0]) else { return nil }
    return (deed, parts[1])
  }
}

extension Told {
  /// The words told in both languages, in the window's.
  @MainActor var said: String { MVSaid(["en": words("en") ?? "", "tr": words("tr") ?? ""]) }
}

/// What kind of client one with no app of its own is, on a plain plate of an icon's size.
private final class KindMark: NSView {
  private let symbol: String

  init(_ symbol: String) {
    self.symbol = symbol
    super.init(frame: .zero)
    setAccessibilityElement(false)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override func draw(_: NSRect) {
    MVRule(0.08).setFill()
    // an app's icon leaves this much round its own plate
    let plate = bounds.insetBy(dx: 2, dy: 2)
    NSBezierPath(roundedRect: plate, xRadius: plate.width * 0.225, yRadius: plate.width * 0.225).fill()
    guard let mark = MVSymbol(symbol, MVQuietColor(), 12, .medium) else { return }
    let at = NSPoint(x: bounds.midX - mark.size.width / 2, y: bounds.midY - mark.size.height / 2)
    mark.draw(in: NSRect(origin: at, size: mark.size))
  }
}

/// A client as the parent tells it.
@MainActor struct Client {
  let told: Told
  let isBrowser: Bool

  init(_ told: Told, browsers: Set<String>) {
    self.told = told
    isBrowser = browsers.contains(told.words("name") ?? "")
  }

  var name: String { told.words("name") ?? "" }
  /// Its own name, or the one the parent gives in Turkish.
  var shown: String { MVSaid(["en": name, "tr": told.words("tr") ?? name]) }
  var state: String { told.words("state") ?? "" }
  var file: String? { told.words("file") }
  var isStale: Bool { told.flag("stale") == true }
  var hasUndo: Bool { told.flag("undo") == true }
  var isAdded: Bool { state == "connected" || state == "added" }
  /// Someone has it: it is on this Mac, or it called from a browser.
  var isHad: Bool { isBrowser ? state == "connected" : state != "absent" }

  // a call on record, however long ago: no process is watched, so no line says that it is connected now
  var stands: String {
    switch state {
    case "connected": told.words("lastSaid").map { "Last call \($0)" } ?? "Has called a tool"
    case "added": "Added, restart it"
    case "open": "Not added"
    case "refused": "Its settings file cannot be edited"
    case "browser": "Runs in a browser: nothing to add here"
    default: ""
    }
  }

  /// A state is a symbol and a word as well as a colour.
  var mark: (symbol: String, color: NSColor)? {
    switch state {
    case "connected": ("checkmark.circle.fill", MVGreen())
    case "added": ("arrow.clockwise.circle.fill", MVMarkAmber())
    case "refused": ("exclamationmark.triangle.fill", MVMarkAmber())
    // its icon says so already
    case "browser": nil
    default: ("circle", MVQuietColor())
    }
  }

  /// The app's own icon, by which a person knows it; one of a terminal has none.
  func icon(_ side: Double = iconSide) -> NSView {
    let image = told.words("app").map { NSImageView(image: NSWorkspace.shared.icon(forFile: $0)) }
    image?.imageScaling = .scaleProportionallyUpOrDown
    let view = image ?? KindMark(isBrowser ? "globe" : "terminal")
    view.widthAnchor.constraint(equalToConstant: side).isActive = true
    view.heightAnchor.constraint(equalToConstant: side).isActive = true
    view.setAccessibilityElement(false)
    return view
  }
}

/// What came of a person's last act on a client.
enum ClientNews {
  /// Its settings were changed. `last` is its last call as that was done, a call of the time before.
  case changed(Told, last: String?)
  /// Its test, as far as it has come; one with a `line` is a change that failed.
  case tested(Told)

  var told: Told {
    switch self {
    case let .changed(told, _), let .tested(told): told
    }
  }

  var isTest: Bool { if case let .tested(told) = self { told.words("line") == nil } else { false } }
  /// A change, made or not, which a person may take back or try again.
  var isChange: Bool { !isTest }
  /// The device a test found free, by its serial: the one whose screen a person can have read next.
  var read: String? { isTest ? Told(told.list("steps").lastObject).words("read") : nil }
  /// What the change came to, in the place of how the client stands.
  var line: String? {
    guard case let .changed(told, _) = self else { return nil }
    switch told.words("did") {
    case "added": return "Added. Restart it to see the change."
    case "replaced": return "Updated. Restart it to see the change."
    case "removed": return "Removed. Restart it to see the change."
    default: return "Undone."
    }
  }
  /// A person still has to restart it.
  var waits: Bool { ["added", "replaced"].contains(told.words("did") ?? "") }
}

/// A client's row, made anew each time what it says changes.
@MainActor struct ClientRow {
  let client: Client
  let news: ClientNews?
  let isTrying: Bool
  /// The lines of its change are shown.
  let isOpen: Bool
  let target: AnyObject
  let action: Selector
  let onLines: () -> Void

  /// All that can be done with it now, the one a person came for first; `slot` is whether that one has a button.
  private var deeds: (slot: ClientDeed?, rest: [ClientDeed]) {
    if client.isBrowser { return (.test, []) }
    guard client.file != nil else { return (nil, []) }
    // a test's own line offers what puts it right
    let fixes = news?.isTest == true && news?.told.flag("fix") == true
    var all: [ClientDeed] = []
    if client.hasUndo { all.append(.undo) }
    if client.state == "open" || client.isStale && !fixes { all.append(.add) }
    if client.isAdded { all += [.test, .remove] }
    all.append(.show)
    let slot: ClientDeed? =
      switch client.state {
      case _ where client.hasUndo && news?.isChange == true: .undo
      case _ where all.contains(.add): .add
      case "refused": .show
      case "added": .test
      default: nil
      }
    return (slot, all.filter { $0 != slot })
  }

  private func title(_ deed: ClientDeed) -> String {
    switch deed {
    case .undo: "Undo"
    case .add: client.isStale ? "Update" : "Add"
    case .remove: "Remove"
    case .test: isTrying ? "Testing…" : "Test"
    case .read: "Read Its Screen"
    case .show: "Show in Finder"
    }
  }

  private func name(_ deed: ClientDeed) -> String { "\(deed.rawValue):\(client.name)" }
  private func can(_ deed: ClientDeed) -> Bool { deed != .test || !isTrying }

  private func button(_ deed: ClientDeed, _ title: String? = nil) -> NSButton {
    let button = MVPlaceButton(title ?? self.title(deed), name(deed), target, action)
    button.isEnabled = can(deed)
    return MVSaidOf(button, client.shown)
  }

  private var ends: [NSView] {
    let (slot, rest) = deeds
    let acts = rest.map { RowAct(title: title($0), name: name($0), isOn: can($0)) }
    return (slot.map { [button($0)] } ?? [])
      + (acts.isEmpty ? [] : [RowMenu("more:\(client.name)", row: client.shown, acts, target, action)])
  }

  /// The row, and the label that says how it stands, which time going by changes alone.
  func made(isFresh: Bool) -> (row: NSView, stands: NSTextField) {
    let title = MVContentText(client.shown, .strong), stands = MVText(news?.line ?? client.stands, .sub)
    let mark = client.mark.map { MVInk(symbol: $0.symbol, color: $0.color, size: stateMark) }
    let line = NSStackView(views: (mark.map { [$0] } ?? []) + [stands])
    line.spacing = 4
    let head = MVPlaceRow(MVPlaceColumn([title, line], 2), ends)
    var parts: [NSView] = [head]
    let below = self.below
    if client.state == "refused", let why = client.told.words("why") {
      // a parser's words say nothing of what to do: under the pointer
      for view in [title, stands] + below.suffix(1) { view.toolTip = MVSentence(why) }
    }
    if !below.isEmpty {
      let under = MVPlaceColumn(below, 6)
      under.wantsLayer = true
      if isFresh, let layer = under.layer { MVFade(layer, 0, 1, showSeconds) }
      parts.append(under)
    }
    return (lay(client.icon(), beside: head, MVPlaceColumn(parts, 8)), stands)
  }

  /// The icon on the middle of the row's own two lines, whatever stands under them.
  private func lay(_ icon: NSView, beside head: NSView, _ column: NSView) -> NSView {
    let row = NSView()
    for part in [icon, column] {
      part.translatesAutoresizingMaskIntoConstraints = false
      row.addSubview(part)
    }
    NSLayoutConstraint.activate([
      icon.leadingAnchor.constraint(equalTo: row.leadingAnchor),
      icon.centerYAnchor.constraint(equalTo: head.centerYAnchor),
      column.leadingAnchor.constraint(equalTo: row.leadingAnchor, constant: clientWords),
      column.trailingAnchor.constraint(equalTo: row.trailingAnchor),
      column.topAnchor.constraint(equalTo: row.topAnchor, constant: rowTall),
      column.bottomAnchor.constraint(equalTo: row.bottomAnchor, constant: -rowTall)
    ])
    return row
  }

  private var below: [NSView] {
    var parts: [NSView] = []
    switch news {
    case let .changed(told, _): parts = changed(told)
    case let .tested(told): parts = tested(told)
    case nil: break
    }
    if client.state == "refused", let file = client.file {
      parts.append(MVParagraph(MVFormat("Correct %@, and Appdyno can be added here.", [short(file)]), .callout))
    } else if let why = client.told.words("why") {
      parts.append(MVParagraph(MVSentence(why), .callout))
    }
    return parts
  }

  private func short(_ path: String) -> String { (path as NSString).abbreviatingWithTildeInPath }

  /// Whether the client asks before a tool now, and how to see in it that it worked.
  private func check(_ told: Told) -> [NSView] {
    let how = client.told["check"].said
    if client.state == "open" || how.isEmpty { return [] }
    return [
      MVNoteText([told["allows"].said, MVWord("To check:"), how].filter { !$0.isEmpty }.joined(separator: " "))
    ]
  }

  private func changed(_ told: Told) -> [NSView] {
    var parts: [NSView] = []
    if told.words("did") == "added" {
      parts.append(MVParagraph("Then paste one of the requests on this page into it.", .callout))
    }
    parts += news?.waits == true ? check(told) : []
    let lines = told.list("lines").compactMap { $0 as? String }
    return lines.isEmpty ? parts : parts + [written(told, lines)]
  }

  /// Where something was written, for a person to copy.
  private func path(_ text: String) -> NSTextField {
    let field = MVParagraph("", .sub)
    MVHoldContent(field)
    field.stringValue = text
    field.isSelectable = true
    return field
  }

  /// The lines a change wrote or took out, their file and its backup: a person need not read them, and can.
  private func written(_ told: Told, _ lines: [String]) -> NSView {
    var under = [path(short(told.words("file") ?? "")), MVCodeText(lines.joined(separator: "\n"))]
    if let backup = told.words("backup") { under.append(path(MVFormat("Backup: %@", [short(backup)]))) }
    return folded("Changed Lines", MVPlaceColumn(under, 6))
  }

  /// What a person need not read, under a line that opens it, and stays as they left it.
  private func folded(_ title: String, _ under: NSView) -> NSView {
    let fold = MVRowButton(fold: "lines:\(client.name)", title: title, says: "")
    fold.setAccessibilityLabel("\(MVWord(title)), \(client.shown)")
    fold.open = isOpen
    let whole = fold.over(under), turn = fold.onPress
    fold.onPress = {
      turn?()
      onLines()
    }
    return whole
  }

  /// What a test found, a line for each step, and what to do next.
  private func tested(_ told: Told) -> [NSView] {
    let isOk = told.flag("ok") == true, steps = told.list("steps").compactMap { $0 as? [String: Any] }
    var act = told.flag("fix") == true ? button(.add, "Update") : nil
    if news?.read != nil, !isTrying { act = button(.read) }
    var parts: [NSView] = []
    if steps.isEmpty {
      let mark = MVInk(symbol: isOk ? "checkmark" : "xmark.octagon.fill", color: isOk ? MVGreen() : MVRed(), size: 12)
      let line = NSStackView(views: [mark, MVParagraph(told.words("said") ?? "", .callout)])
      line.spacing = 6
      parts.append(line)
    } else {
      parts.append(MVClientSteps(steps, act))
    }
    // why a tool refused, in words: the code it came with is for whoever asks for the details
    let why = told.words("why").map(MVWord)
    if let next = told.words("next") {
      parts.append(MVParagraph(why.map { "\($0). \(MVWord(next))" } ?? next, .callout))
    }
    if let tail = told.words("tail").map(MVCodeText) { parts.append(why == nil ? tail : folded("Details", tail)) }
    return isOk && told.flag("going") != true ? parts + check(told) : parts
  }
}
