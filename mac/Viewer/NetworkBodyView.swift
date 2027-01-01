// A body in the Network window's card, what was sent or what came back. A bar over it says how it is shown and what it
// is, and has what is looked for in it and its Copy; it stands in one of the ways `NetworkBodyMode.swift` has for what
// it is; and a line at its foot names the value chosen by its path. Told again of the same
// request, it keeps what was opened, chosen, looked for and in sight.
import AppKit

private let side = FieldPlaces.side, apart = 8.0, modesHigh = 24.0

@objc @implementation extension MVBodyView {
  var listWords = ""
  var sent = false
  var onOnly: ((String) -> Void)? {
    get { acts.onOnly }
    set { acts.onOnly = newValue }
  }
  var onField: ((String, [String: String]) -> Void)? {
    get { acts.onField }
    set { acts.onField = newValue }
  }
  var onAnswer: ((String) -> Void)? {
    get { acts.onAnswer }
    set { acts.onAnswer = newValue }
  }
  var whyNoRule: (() -> String?)? {
    get { acts.whyNoRule }
    set { acts.whyNoRule = newValue }
  }

  private final let acts = JsonActs()
  private final let modes = MVSegments(
    names: BodyMode.allCases.map(\.rawValue), titles: BodyMode.allCases.map(\.words))
  /// How wide those offered stand: their words are asked for it once.
  @nonobjc private final var modesWide: [[BodyMode]: CGFloat] = [:]
  private final let what = MVContentText("", .sub)
  private final let finder = BodyFinder(named: "networkBodyFind", hint: "Find in Body")
  private lazy final var opensFind = MVSymbolButton(
    named: "networkBodySeek", symbol: "magnifyingglass", size: 12, label: "Find in Body", target: self,
    action: #selector(seek))
  private lazy final var copyButton = MVScopeChip(
    named: "networkCopyBody", words: MVWord("Copy Body"), tip: MVWord("Copies the body as it was sent"), target: self,
    action: #selector(copyBody))
  private lazy final var line: PathLine = MVMadeButton(PathLine.self, "", self, #selector(copyPath)) as? PathLine
    ?? PathLine()
  private lazy final var tree = JsonTree(acts: acts)
  private lazy final var code = CodeText(named: "networkBodyText", label: "The body as text", acts: acts)
  private lazy final var picture = MVBodyPicture()
  @nonobjc private final let why = PageNone("tray")

  private final var key: String?
  private final var source: NSString?
  /// What the body is, as its kind and size; and how much of it was kept, in bytes, where that is a part.
  private final var kinds: [String] = []
  private final var part = 0.0
  private final var body: JsonBody?
  private final var lines = CodeLines("")
  private final var shape: CodeLines?
  private final var find: BodyFind?
  /// The find row under the bar, where the bar has no room for it.
  private final var seeks = false
  /// What it is; the bytes of one that is no text; and its lines laid out in another way, each made as it is shown.
  @nonobjc private final var form = BodyForm.text
  private final var coded: String?
  @nonobjc private final var bytes: BodyBytes?
  @nonobjc private final var laid: [BodyMode: CodeLines] = [:]

  override init(frame: NSRect) {
    super.init(frame: frame)
    for mode in BodyMode.allCases {
      MVFindControl(modes, mode.rawValue)?.toolTip = MVWord(mode.tip)
    }
    modes.onChoose = { [weak self] at in self?.modeChosen(BodyMode.allCases[at]) }
    addSubview(modes)
    copyButton.setButtonType(.momentaryPushIn)
    copyButton.symbol = "doc.on.doc"
    opensFind.toolTip = MVWord("Find in Body")
    line.identifier = NSUserInterfaceItemIdentifier("networkPath")
    line.isBordered = false
    line.toolTip = MVWord("The path of the value chosen. Click to copy it.")
    for part in [what, finder, opensFind, copyButton, line] { addSubview(part) }
    finder.onWords = { [weak self] in self?.look(keeps: false) }
    finder.onStep = { [weak self] places in self?.step(places) }
    finder.onDone = { [weak self] in
      self?.seeks = false
      self?.focusBody()
    }
    take()
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override open var isFlipped: Bool { true }

  override open func layout() {
    super.layout()
    layBody()
  }

  @objc(takeTextSize) func take() {
    what.font = MVPaneDigits(11, .regular)
    why.take()
    finder.say(find)
    needsLayout = true
  }

  /// The ways it can be shown, and the one it is: as a person chose of one like it, where it has that.
  @nonobjc private final var offered: [BodyMode] { form.modes.filter { $0 != .shape || shape != nil } }
  private final var mode: BodyMode { offered.contains(form.chosen) ? form.chosen : offered[0] }

  func showParts(_ parts: [AnyHashable: Any], of entry: [AnyHashable: Any]) {
    let answer = !sent, told = "\(entry["id"] ?? "") \(answer)", same = told == key
    let text = parts[answer ? "responseBody" : "requestBody"] as? NSString
    let image = parts[answer ? "responseImage" : "requestImage"] as? String
    let shaped = parts[answer ? "responseShape" : "requestShape"] as? NSString
    let size = (parts[answer ? "responseBodySize" : "requestBodySize"] as? NSNumber)?.doubleValue ?? 0
    key = told
    acts.isAnswer = answer
    let changed = !same || source != text, reshaped = !same || shaped?.length != shape?.text.length
    if changed {
      source = text
      body = text.flatMap { JsonBody($0) }
      lines = body.map { CodeLines($0) } ?? CodeLines(text ?? "")
      laid = [:]
    }
    finder.field.toolTip = body == nil ? nil : MVWord("Words, or a path such as $.items[*].id")
    if reshaped || changed { shape = body == nil ? nil : shaped.map { CodeLines($0) } }
    let written = (text?.length ?? 0) > 0, pictured = !written && image.map { drawnPicture($0) } ?? false
    let coded = written ? nil : pictured ? image : answer ? parts["responseBytes"] as? String : nil
    let was = offered, recoded = coded != self.coded
    if changed || recoded {
      let type = fields(parts[answer ? "responseHeaders" : "requestHeaders"])
        .first { $0.name.lowercased() == "content-type" }?.value ?? ""
      form = body != nil ? .json : pictured ? .picture : coded != nil ? .bytes
        : text.flatMap { markupIsHtml($0, type: type) }.map { .markup(isHtml: $0) } ?? .text
      (self.coded, bytes, laid) = (coded, nil, [:])
    }
    let none = written || coded != nil ? "" : MVNetworkBodyNone(parts, entry, answer)
    var kind = [pictured ? picture.said : form.said]
    kind.append(MVNetworkSize(size > 0 ? size : Double(text?.length ?? 0)))
    let kept = coded == nil ? parts[answer ? "responseBodyKept" : "requestBodyKept"] as? NSNumber : nil
    part = kept?.doubleValue ?? 0
    if answer, MVNetworkEndOf(entry) == .cut { kind.insert(MVWord("Cut off"), at: 0) }
    kinds = none.isEmpty ? kind : []
    why.say(none, on: self)
    if changed || reshaped || recoded || was != offered { stand(keeps: same) } else { seed() }
    sayWhat()
    needsLayout = true
  }

  /// What it is, with how much of it shows where that is a part: of one kept in part, or that has too long a line.
  private final func sayWhat() {
    let long = !reads || mode == .tree ? 0 : mode == .bytes ? bytes?.part ?? 0 : code.part
    let first = long > 0 ? long : part
    let shows = first > 0 && !kinds.isEmpty ? [MVFormat("first %@ shown", [MVNetworkSize(first)])] : []
    what.stringValue = (kinds + shows).joined(separator: " · ")
  }

  /// The picture's bytes drawn, in place of a text it has none of.
  private final func drawnPicture(_ bytes: String) -> Bool {
    if picture.superview == nil {
      picture.identifier = NSUserInterfaceItemIdentifier("networkPicture")
      picture.imageScaling = .scaleProportionallyDown
      picture.imageAlignment = .alignCenter
      addSubview(picture)
    }
    return picture.showBase64(bytes)
  }

  /// Whether there is a text to read: not where a picture is drawn, or where it says why there is none.
  private final var drawn: Bool { mode == .picture && why.said.isEmpty }
  private final var reads: Bool { why.said.isEmpty && !drawn }

  /// The text it is shown as.
  private final var searched: CodeLines {
    switch mode {
    case .shape: return shape ?? lines
    case .laid, .bytes:
      let across = BodyBytes.across(bounds.width)
      if let made = laid[mode], mode == .laid || made.across == across { return made }
      let made = mode == .bytes ? bytesRead.lines(across: across) : markupLines
      laid[mode] = made
      return made
    default: return lines
    }
  }

  /// Those of a picture and of what is no text as they came, and a text's as it is shown.
  @nonobjc private final var bytesRead: BodyBytes {
    let data = coded.map { Data(base64Encoded: $0) ?? Data() } ?? Data(((source ?? "") as String).utf8)
    let read = bytes ?? BodyBytes(data: data)
    bytes = read
    return read
  }

  @nonobjc private final var markupLines: CodeLines {
    guard let source, case .markup(let isHtml) = form else { return lines }
    var made = CodeLines(markupLaid(source, isHtml: isHtml))
    made.isMarkup = true
    return made
  }

  private final func showMode() {
    if tree.superview != nil { tree.isHidden = !reads || mode != .tree }
    if code.superview != nil { code.isHidden = !reads || mode == .tree }
  }

  /// The body in the view of its mode, which alone is made and filled.
  private final func stand(keeps: Bool) {
    let mode = mode
    showMode()
    // a text size chosen as the other stood in its place
    MVTakeTextSizesNow(self)
    if reads, mode == .tree, let body {
      if tree.superview == nil {
        tree.onValue = { [weak self] value in self?.went(to: value) }
        addSubview(tree)
      }
      tree.show(lines, of: body, keeps: keeps)
    } else if reads {
      if code.superview == nil {
        code.onValue = { [weak self] value in self?.went(to: value) }
        addSubview(code)
      }
      code.show(searched, of: mode == .shape ? nil : body, keeps: keeps)
    }
    acts.body = body
    // of a body told anew, the value chosen goes by another number
    chose(keeps && reads ? mode == .tree ? tree.chosen : mode == .text ? code.chosen : nil : nil)
    for (at, one) in BodyMode.allCases.enumerated() { modes.setShown(offered.contains(one), at: at) }
    modes.setAccessibilityLabel(MVWord(sent ? "Request body" : "Response body"))
    modes.chosen = BodyMode.allCases.firstIndex(of: mode) ?? 0
    seed(anew: true, keeps: keeps)
    sayWhat()
    needsLayout = true
  }

  private final func modeChosen(_ mode: BodyMode) {
    let value = acts.value, at = find?.at
    form.chosen = mode
    stand(keeps: false)
    guard mode != .shape else { return }
    // the tree and the text have as many places, in one order
    if let at, let found = find?.found.count, at < found {
      find?.at = at
      marked(goes: true)
    } else if let value {
      if mode == .tree { tree.reveal(value) } else { code.reveal(value) }
      chose(value)
    }
  }

  private final func chose(_ value: Int?) {
    acts.value = value
    line.shownWords = value.flatMap { body?.shownPath($0) } ?? "$"
    if line.isHidden == (value != nil) { needsLayout = true }
  }

  /// A person chose a value: the line its path takes at the foot leaves the value's own row in sight.
  private final func went(to value: Int?) {
    let isFirst = line.isHidden && value != nil
    chose(value)
    guard isFirst, window != nil else { return }
    layoutSubtreeIfNeeded()
    if mode == .tree { tree.showChosen() } else { code.showCaret() }
  }

  func finds(_ action: NSTextFinder.Action) -> Bool {
    reads && (action == .showFindInterface || (find?.found.count ?? 0) > 0)
  }

  func find(_ action: NSTextFinder.Action) {
    switch action {
    case .nextMatch: step(1)
    case .previousMatch: step(-1)
    default: seek()
    }
  }

  /// What it shows, as a person reads it: its rows, its text or why it has none.
  var shown: String {
    if !why.said.isEmpty { return why.said }
    return drawn ? "" : mode == .tree ? tree.rows.joined(separator: "\n") : searched.text as String
  }
  func ink(of piece: String) -> NSColor? { mode == .tree ? tree.ink(of: piece) : code.ink(of: piece) }

  var isBare: Bool { !why.said.isEmpty }
  var kind: String { what.stringValue }
  var count: String { finder.said }
  var path: String { line.shownWords }
  var words: String {
    get { finder.words }
    set {
      finder.words = newValue
      look(keeps: false)
    }
  }
}

/// What a person looks for in it.
extension MVBodyView {
  /// The list's words in the field where the body has them, or those a person looks for, found in it.
  private func seed(anew: Bool = false, keeps: Bool = true) {
    let other = finder.seed(listWords, in: reads ? searched.text : nil)
    if anew || other { look(keeps: keeps && !other) }
  }

  private func look(keeps: Bool) {
    let words = finder.words
    let before = keeps ? find?.at ?? 0 : 0
    find = words.isEmpty || !reads ? nil : BodyFind(words, in: searched, of: mode == .shape ? nil : body)
    if let found = find?.found.count, found > 0 { find?.at = min(before, found - 1) }
    marked(goes: !keeps)
  }

  private func step(_ places: Int) {
    find?.step(places)
    marked(goes: true)
    if let find { MVAnnounce(find.said) }
  }

  private func marked(goes: Bool) {
    finder.say(find)
    if reads, mode == .tree { tree.mark(find, goes: goes) } else if reads { code.mark(find, goes: goes) }
    if goes, mode == .text, let current = find?.current { chose(lines.value(at: current.location)) }
    needsLayout = true
  }

  @objc private func seek() {
    seeks = true
    needsLayout = true
    layoutSubtreeIfNeeded()
    window?.makeFirstResponder(finder.field)
  }

  private func focusBody() {
    needsLayout = true
    window?.makeFirstResponder(mode == .tree ? tree.documentView : code.documentView)
  }
}

/// Where its parts stand.
extension MVBodyView {
  private func place(_ view: NSView, _ left: CGFloat, _ high: CGFloat) { view.stand(at: left, inRowOf: high) }

  private func wide(_ view: NSView) -> CGFloat { ceil(view.intrinsicContentSize.width) }

  private var modesWidth: CGFloat {
    if let known = modesWide[offered] { return known }
    let wide = ceil(modes.fittingSize.width)
    modesWide[offered] = wide
    return wide
  }

  /// The bar: how it is shown and what it is at its start, the find field and Copy at its end. With too little room
  /// what it is goes first, then Copy while something is looked for; the field then has a row of its own.
  func layBar(_ high: CGFloat) -> CGFloat {
    // Copy has no ground, so that its word and not its edge stands under the one above
    var left = side, right = bounds.width - side + apart
    modes.isHidden = offered.count < 2
    if !modes.isHidden {
      let size = NSSize(width: modesWidth, height: modesHigh)
      modes.frame = NSRect(origin: NSPoint(x: left, y: floor((high - modesHigh) / 2)), size: size)
      left += size.width + apart
    }
    let copies = wide(copyButton), looks = find != nil
    let room = right - left, fits = room >= finder.least + apart + copies, bare = room >= finder.least
    let inBar = reads && (fits || (looks && bare))
    copyButton.isHidden = !reads || (looks && !fits && bare)
    if !copyButton.isHidden {
      place(copyButton, right - copies, high)
      right -= copies + apart
    }
    opensFind.isHidden = !reads || inBar || looks || seeks
    if !opensFind.isHidden {
      place(opensFind, right - wide(opensFind), high)
      right -= wide(opensFind) + apart
    }
    if inBar {
      let long = max(finder.least, min(finder.most, right - left - wide(what) - 2 * apart))
      finder.frame = NSRect(x: right - long, y: 0, width: long, height: high)
      right -= long + apart
    }
    what.isHidden = what.stringValue.isEmpty || wide(what) > right - left
    place(what, left, high)
    let under = reads && !inBar && (looks || seeks)
    finder.isHidden = !inBar && !under
    if under { finder.frame = NSRect(x: side, y: high, width: bounds.width - 2 * side, height: high) }
    return under ? 2 * high : high
  }

  func layBody() {
    // more bytes to a line, or fewer, as the room for them changes
    if reads, mode == .bytes, code.lines.across != BodyBytes.across(bounds.width) { stand(keeps: true) }
    let scale = MVPaneTextScale(), top = why.said.isEmpty ? layBar(ceil(28 * scale)) : hideBar()
    // of no value chosen it would hold a lone mark, under a rule of its own
    line.isHidden = !reads || body == nil || mode == .shape || acts.value == nil
    let foot = line.isHidden ? 0 : ceil(22 * scale)
    line.frame = NSRect(x: 0, y: bounds.height - foot, width: bounds.width, height: foot)
    let rest = NSRect(x: 0, y: top, width: bounds.width, height: max(bounds.height - top - foot, 0))
    showMode()
    for view in [tree, code] where view.superview != nil { view.frame = rest }
    if picture.superview != nil {
      picture.isHidden = !drawn
      // inset by more than it is, a rectangle has no place at all, and AppKit is told of an endless one
      let hasRoom = rest.width > 2 * side && rest.height > 2 * side
      picture.frame = hasRoom ? rest.insetBy(dx: side, dy: side) : NSRect(origin: rest.origin, size: .zero)
    }
    why.stand(in: rest)
  }

  private func hideBar() -> CGFloat {
    for part in [modes, what, finder, opensFind, copyButton] { part.isHidden = true }
    return 0
  }
}

/// What its buttons do.
extension MVBodyView {
  @objc private func copyBody() {
    let made = mode == .shape || mode == .bytes, part = mode == .bytes ? bytes?.part ?? 0 : mode == .shape ? 0 : part
    guard let text = made ? searched.text : source else { return }
    MVCopyText(text as String, MVPlaceBoard())
    let said = part > 0 ? MVFormat("Only the first %@ was copied", [MVNetworkSize(part)]) : MVWord("Copied")
    _ = MVToast(self, said, nil, nil)
  }

  @objc private func copyPath() {
    // as an agent's `path` and a rule take it, which begin at the first key; one they cannot take, as it stands here
    let path = acts.value.flatMap { body?.path($0) } ?? ""
    MVCopyText(path.isEmpty ? line.shownWords : path, MVPlaceBoard())
    _ = MVToast(self, MVWord("Path copied"), nil, nil)
  }
}
