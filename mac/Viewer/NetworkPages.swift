// The pages of a request's card in the Network window that are a table: its headers. Each is made as its tab first
// shows, and told again of the same request keeps what was opened, chosen, looked for and in sight.
import AppKit

/// One thing on a page, and how tall it stands whole at a width: none, and it takes the room the others leave.
struct PagePart {
  let view: NSView
  var side = 0.0, above = 0.0
  let high: @MainActor (CGFloat) -> CGFloat?
}

/// What stands one under another in a page of the card, which scrolls them as one.
final class CardPage: NSScrollView {
  private final class Sheet: NSView {
    override var isFlipped: Bool { true }
  }

  /// The least a part that takes the room left has, where the page itself is as tall.
  private static let leastRest = 240.0
  private let sheet = Sheet()
  private let parts: [PagePart]

  init(_ parts: [PagePart]) {
    self.parts = parts
    super.init(frame: .zero)
    for part in parts { sheet.addSubview(part.view) }
    documentView = sheet
    drawsBackground = false
    hasVerticalScroller = true
    autohidesScrollers = true
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override func layout() {
    super.layout()
    let wide = contentView.bounds.width, seen = contentView.bounds.height
    let highs = parts.map { $0.view.isHidden ? 0 : $0.high(max(wide - 2 * $0.side, 1)) }
    let above = parts.map { $0.view.isHidden ? 0 : $0.above }
    let taken = zip(highs, above).reduce(0) { $0 + ($1.0 ?? 0) + $1.1 }
    let rest = max(seen - taken, min(seen, Self.leastRest))
    var top = 0.0
    for (at, part) in parts.enumerated() where !part.view.isHidden {
      let high = highs[at] ?? rest
      top += above[at]
      part.view.frame = NSRect(x: part.side, y: top, width: max(wide - 2 * part.side, 1), height: high)
      top += high
    }
    sheet.frame = NSRect(x: 0, y: 0, width: wide, height: max(top, seen))
  }
}

/// Fields as the parent gives them: each a name and a value.
func fields(_ told: Any?) -> [Field] {
  (told as? [Any] ?? []).compactMap { one in
    guard let one = one as? [AnyHashable: Any], let name = one["name"] else { return nil }
    return Field(name: "\(name)", value: "\(one["value"] ?? "")")
  }
}

@objc @implementation extension MVHeadersPage {
  var listWords = ""
  var onOnly: ((String) -> Void)? {
    get { table.onOnly }
    set { table.onOnly = newValue }
  }

  private final let table = FieldTable(named: "networkHeaderRows", label: "The headers")
  private final let finder = BodyFinder(named: "networkHeadersFind", hint: "Find in Headers")
  private lazy final var page = CardPage([PagePart(view: table) { [table] in table.high(in: $0) }])
  private final var key: String?
  private final var find: BodyFind?
  private final var seeks = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    for part in [finder, page] { addSubview(part) }
    table.onTall = { [weak self] in self?.page.needsLayout = true }
    finder.onWords = { [weak self] in self?.look(goes: true) }
    finder.onStep = { [weak self] places in self?.step(places) }
    finder.onDone = { [weak self] in self?.done() }
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override open var isFlipped: Bool { true }

  override open func layout() {
    super.layout()
    let row = finder.words.isEmpty && !seeks ? 0 : ceil(28 * MVPaneTextScale())
    finder.isHidden = row == 0
    finder.frame = NSRect(x: 12, y: 0, width: max(bounds.width - 24, 0), height: row)
    page.frame = NSRect(x: 0, y: row, width: bounds.width, height: max(bounds.height - row, 0))
  }

  func showParts(_ parts: [AnyHashable: Any], of entry: [AnyHashable: Any]) {
    let told = "\(entry["id"] ?? "")", same = told == key
    key = told
    table.show([
      FieldGroup(title: MVWord("Response"), fields: fields(parts["responseHeaders"])),
      FieldGroup(title: MVWord("Request"), fields: fields(parts["requestHeaders"]))
    ], keeps: same)
    if !same { page.contentView.scroll(to: .zero) }
    let other = finder.seed(listWords, in: table.text)
    look(goes: other || !same)
  }

  private final func look(goes: Bool) {
    let before = goes ? 0 : find?.at ?? 0
    find = finder.words.isEmpty ? nil : BodyFind(finder.words, in: table.text)
    if let found = find?.found.count, found > 0 { find?.at = min(before, found - 1) }
    marked(goes: goes)
  }

  private final func step(_ places: Int) {
    find?.step(places)
    marked(goes: true)
    if let find { MVAnnounce(find.said) }
  }

  private final func marked(goes: Bool) {
    finder.say(find)
    needsLayout = true
    layoutSubtreeIfNeeded()
    table.mark(find, goes: goes)
  }

  private final func done() {
    seeks = false
    needsLayout = true
    window?.makeFirstResponder(table)
  }

  func finds(_ action: NSTextFinder.Action) -> Bool {
    action == .showFindInterface || (find?.found.count ?? 0) > 0
  }

  func find(_ action: NSTextFinder.Action) {
    guard action == .showFindInterface else {
      step(action == .previousMatch ? -1 : 1)
      return
    }
    seeks = true
    needsLayout = true
    layoutSubtreeIfNeeded()
    window?.makeFirstResponder(finder.field)
  }

  var shown: String { table.shown }
  var count: String { finder.said }
}
