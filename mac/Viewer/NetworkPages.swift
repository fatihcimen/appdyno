// The pages of a request's card in the Network window that hold a table: its headers, what was sent, and how its time
// was spent. Each is made as its tab first shows, and told again of the same request keeps what was opened, chosen,
// looked for and in sight.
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

  /// Its parts from one on alone.
  func showFirst(_ first: Int) {
    for (at, part) in parts.enumerated() { part.view.isHidden = at < first }
  }

  /// Its parts are placed as it comes in sight, where they were asked for while another tab was shown.
  override func viewDidUnhide() {
    super.viewDidUnhide()
    if isOwed { needsLayout = true }
  }

  private var isOwed = false

  override func layout() {
    super.layout()
    isOwed = isHiddenOrHasHiddenAncestor
    if isOwed { return }
    let wide = contentView.bounds.width, seen = contentView.bounds.height
    let highs = parts.map { $0.view.isHidden ? 0 : $0.high(max(wide - 2 * $0.side, 1)) }
    let above = parts.map { $0.view.isHidden ? 0 : $0.above }
    let taken = zip(highs, above).reduce(0) { $0 + ($1.0 ?? 0) + $1.1 }
    let rest = max(seen - taken, min(seen, Self.leastRest))
    var top = 0.0
    for (at, part) in parts.enumerated() where !part.view.isHidden {
      let high = highs[at] ?? rest
      top += above[at]
      let place = NSRect(x: part.side, y: top, width: max(wide - 2 * part.side, 1), height: high)
      // a label's words start inside its frame, and a table's rows at it: they stand on one edge
      part.view.frame = part.view.frame(forAlignmentRect: place)
      top += high
    }
    sheet.frame = NSRect(x: 0, y: 0, width: wide, height: max(top, seen))
  }
}

/// A line between two parts of a page.
final class PageRule: NSView {
  override func draw(_: NSRect) {
    MVRule(0.12).setFill()
    bounds.fill(using: .sourceOver)
  }
}

/// Fields as the parent gives them: each a name and a value.
func fields(_ told: Any?) -> [Field] {
  (told as? [Any] ?? []).compactMap { one in
    guard let one = one as? [AnyHashable: Any], let name = one["name"] else { return nil }
    return Field(name: "\(name)", value: "\(one["value"] ?? "")", about: one["about"] as? String)
  }
}

/// The cookies that came and those that went, where there are any: a name a cookie has none of is a line.
private func cookieGroups(_ parts: [AnyHashable: Any]) -> [FieldGroup] {
  [("Cookies Set", "responseCookies"), ("Cookies Sent", "requestCookies")].compactMap { title, key in
    let cookies = fields(parts[key]).map { one in
      Field(name: one.name.isEmpty ? "—" : one.name, value: one.value, about: one.about, isPart: true)
    }
    return cookies.isEmpty ? nil : FieldGroup(title: MVWord(title), fields: cookies, joint: "=")
  }
}

@objc @implementation extension MVHeadersPage {
  var listWords = ""
  var onOnly: ((String) -> Void)? {
    get { table.onOnly }
    set { table.onOnly = newValue }
  }

  var onField: ((String, [String: String]) -> Void)? {
    get { table.onField }
    set { table.onField = newValue }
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
    let headers = [
      FieldGroup(title: MVWord("Response"), fields: fields(parts["responseHeaders"])),
      FieldGroup(title: MVWord("Request"), fields: fields(parts["requestHeaders"]))
    ]
    let cookies = cookieGroups(parts)
    // what was sent first: a token is named by the header it came in rather than by a cookie
    let held = (headers.reversed() + cookies).flatMap(\.fields)
    table.show(headers + cookies + tokenGroups(held), keeps: same)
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

/// What was sent: what its address asks, and what a GraphQL one does, over its body.
@objc @implementation extension MVRequestPage {
  let body = MVBodyView()
  private final let table = FieldTable(named: "networkQueryRows", label: "What the request asks")
  private lazy final var page = CardPage([
    PagePart(view: table) { [table] in table.high(in: $0) },
    PagePart(view: PageRule(), above: 8) { _ in 1 },
    // why there is none is a line under what stands over it, and with nothing there it has the page
    PagePart(view: body) { [body, table] _ in body.isBare && !table.isHidden ? 56 : nil }
  ])
  private final var key: String?

  var listWords: String {
    get { body.listWords }
    set { body.listWords = newValue }
  }

  override init(frame: NSRect) {
    super.init(frame: frame)
    body.sent = true
    addSubview(page)
    table.onOnly = { [weak self] in self?.body.onOnly?($0) }
    table.onTall = { [weak self] in self?.page.needsLayout = true }
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override open func layout() {
    super.layout()
    page.frame = bounds
  }

  func showParts(_ parts: [AnyHashable: Any], of entry: [AnyHashable: Any]) {
    let told = "\(entry["id"] ?? "")", same = told == key
    key = told
    var groups: [FieldGroup] = []
    let asked = queryFields(entry["url"] as? String ?? "")
    if !asked.isEmpty { groups.append(FieldGroup(title: MVWord("Query"), fields: asked, joint: "=")) }
    if let graph = (parts["requestBody"] as? NSString).flatMap(GraphQL.init) {
      groups.append(FieldGroup(title: "GraphQL", fields: [
        Field(name: MVWord("Operation"), value: graph.operation),
        Field(name: MVWord("Query"), value: graph.query, whole: true)
      ], counts: false))
    }
    table.show(groups, keeps: same)
    let words = listWords.trimmed
    table.mark(words.isEmpty ? nil : BodyFind(words, in: table.text), goes: false)
    page.showFirst(groups.isEmpty ? 2 : 0)
    if !same { page.contentView.scroll(to: .zero) }
    body.showParts(parts, of: entry)
    page.needsLayout = true
  }

  func finds(_ action: NSTextFinder.Action) -> Bool { body.finds(action) }
  func find(_ action: NSTextFinder.Action) { body.find(action) }
  var shown: String { [table.isHidden ? "" : table.shown, body.shown].filter { !$0.isEmpty }.joined(separator: "\n") }
}

/// What an address asks after its `?`, each a name and its value as a person reads it, in the order they stand.
func queryFields(_ address: String) -> [Field] {
  let query = AddressQuery(address)
  return zip(query.rows, query.writtenValues).map { Field(name: $0.name, value: $0.value, written: $1) }
}

/// How a request's time was spent, a phase to a row with its bar, over when it was made and how it was connected.
@objc @implementation extension MVTimingPage {
  let fall = MVWaterfall()
  var listWords = ""
  private final let facts = FieldTable(
    named: "networkTimingRows", label: "When it was made and how it was connected", prose: true)
  private lazy final var page = CardPage([
    PagePart(view: fall, side: FieldPlaces.side, above: 12) { [fall] _ in fall.intrinsicContentSize.height },
    PagePart(view: facts) { [facts] in facts.high(in: $0) }
  ])

  override init(frame: NSRect) {
    super.init(frame: frame)
    addSubview(page)
    facts.onTall = { [weak self] in self?.page.needsLayout = true }
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func showParts(_ parts: [AnyHashable: Any], of entry: [AnyHashable: Any]) {
    let timings = parts["timings"] as? [AnyHashable: Any], took = (entry["ms"] as? NSNumber)?.doubleValue ?? 0
    fall.showTimings(timings)
    fall.isHidden = !fall.shown
    var made = [Field(name: MVWord("Started"), value: MVNetworkClock(entry["at"] as? String, false))]
    if took > 0 { made.append(Field(name: MVWord("Duration"), value: MVNetworkTook(took))) }
    if !fall.shown { made.append(Field(name: MVWord("Phases"), value: MVWord("This way of capturing measures none"))) }
    let connected = timings.map { told in
      MVNetworkFacts(told).map { Field(name: $0[0], value: $0[1]) }
        + [Field(name: MVWord("Source"), value: MVNetworkMeasured(told))]
    }
    facts.show(
      [FieldGroup(title: MVWord("Timing"), fields: made.filter { !$0.value.isEmpty }, counts: false)]
        + (connected.map { [FieldGroup(title: MVWord("Connection"), fields: $0, counts: false)] } ?? []), keeps: true)
    page.needsLayout = true
  }

  override open func layout() {
    super.layout()
    page.frame = bounds
  }

  func finds(_: NSTextFinder.Action) -> Bool { false }
  func find(_: NSTextFinder.Action) {}
  var shown: String { [fall.said, facts.shown].filter { !$0.isEmpty }.joined(separator: "\n") }
}
