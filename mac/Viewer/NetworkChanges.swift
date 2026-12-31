// Changes, the tab of a request's card in the Network window that sets it beside an earlier one: a pop-up names that
// one and holds the others of its endpoint, and under it is what differs. Which it is compared with, what was asked of
// the parent and what it said is kept apart from the page, as the tab says how many differ before it is ever opened.
import AppKit

extension Listed {
  /// How a pop-up beside the request `shown` names it: its number, how it ended, and how long before that one it was
  /// made; and its path, where that is another.
  func named(beside shown: Listed) -> String {
    let row = MVNetworkRow(entry as? [AnyHashable: Any] ?? [:], 0)
    var parts = ["#\(key)"]
    if endpoint == nil || endpoint != shown.endpoint { parts.append(row.title) }
    parts.append(row.code ?? MVWord(row.bad ? "Failed" : "No answer"))
    if let made, let other = shown.made {
      let apart = other.timeIntervalSince(made)
      parts.append(MVFormat(apart < 0 ? "%@ after" : "%@ before", [Self.long(abs(apart))]))
    }
    return parts.joined(separator: ", ")
  }

  /// A time a person reads at a glance: 340 ms, 2.4 s, 40 s, 12 min, 3 h.
  private static func long(_ seconds: Double) -> String {
    switch seconds {
    case ..<10: MVNetworkTook(seconds * 1000)
    case ..<60: String(format: "%.0f", seconds) + MVWord(" s")
    case ..<5400: String(format: "%.0f", seconds / 60) + MVWord(" min")
    default: MVFormat("%@ h", [String(format: "%.0f", seconds / 3600)])
    }
  }
}

/// The request shown, those it can be compared with and the one it is, and how far that is.
private struct Comparing {
  var shown: NSDictionary?
  var others: [[AnyHashable: Any]] = []
  /// The key of the one it is compared with, and its entry, kept as the list lets it go.
  private(set) var against: String?
  private var kept: NSDictionary?
  /// The one a person chose in the list beside the one shown.
  private var beside: String?
  /// The one that was asked for last, and what was said of the two.
  var asked: String?
  private(set) var told: [AnyHashable: Any]?
  /// How many places differ in it, for the tab.
  private(set) var differ = 0

  var key: String? { shown.map { Listed(entry: $0).key } }

  mutating func show(_ entry: NSDictionary, others: [[AnyHashable: Any]], beside key: String?) {
    let isOther = self.key != Listed(entry: entry).key || key != beside
    shown = entry
    beside = key
    self.others = others
    if isOther || against == nil { compare(with: others.first.map { Listed(entry: $0 as NSDictionary).key }) }
    if let here = entryOf(against) {
      // asked while it waited for its answer, it is asked for again as that comes
      if Self.waits(kept), !Self.waits(here) { asked = nil }
      kept = here
    } else if let kept = kept as? [AnyHashable: Any] {
      self.others = [kept] + others
    }
  }

  private static func waits(_ entry: NSDictionary?) -> Bool {
    (entry?["inFlight"] as? NSNumber)?.boolValue == true
  }

  private func entryOf(_ key: String?) -> NSDictionary? {
    others.lazy.map { $0 as NSDictionary }.first { Listed(entry: $0).key == key }
  }

  mutating func compare(with key: String?) {
    against = key
    kept = entryOf(key)
    told = nil
    differ = 0
    asked = nil
  }

  /// What was said of the two goes, as real values in it do; which two they are stays.
  mutating func untell() {
    told = nil
    differ = 0
    asked = nil
  }

  /// The one to ask for now: none where it was, or while the one shown waits for its answer.
  var due: String? {
    Self.waits(shown) || asked == against ? nil : against
  }

  mutating func tell(_ compared: [AnyHashable: Any]) -> Bool {
    let two = Set(["id", "diff"].compactMap { (compared[$0] as? NSNumber)?.stringValue })
    guard let key, let against, two == [key, against] else { return false }
    told = compared
    differ = compared["why"] == nil ? Compared(compared).count : 0
    return true
  }
}

@objc @implementation extension MVCardChanges {
  var onAsk: ((String) -> Void)?
  private final var now = Comparing()

  var others: [[AnyHashable: Any]] { now.others }
  var against: String? { now.against }
  var told: [AnyHashable: Any]? { now.told }

  func show(_ entry: [AnyHashable: Any], others: [[AnyHashable: Any]], beside key: String?) {
    now.show(entry as NSDictionary, others: others, beside: key)
  }

  func choose(_ key: String) {
    if key == now.against { return }
    now.compare(with: key)
    ask()
  }

  func ask() {
    guard let key = now.due else { return }
    now.asked = key
    onAsk?(key)
  }

  func askAgain() { now.asked = nil }
  func untell() { now.untell() }
  func forget() { now = Comparing() }
  func tell(_ compared: [AnyHashable: Any]) -> Bool { now.tell(compared) }

  var count: String? {
    let differ = now.differ
    return differ > 0 ? MVCount(UInt(differ)) : nil
  }
}

/// The pop-up that names the request compared with, after its words. Shut, it holds that one alone, and the others as
/// its menu opens: it measures each item it holds, and thirty took 25 ms of the pass that showed a comparison.
private final class AgainstRow: NSView, NSMenuDelegate {
  let label = MVContentText("", .callout)
  let choice = NSPopUpButton()
  private var others: [Listed] = [], shown: Listed?, chosen = 0, isOpen = false

  init() {
    super.init(frame: .zero)
    label.stringValue = MVWord("Compared with")
    label.textColor = MVQuietColor()
    label.identifier = NSUserInterfaceItemIdentifier("networkAgainstWords")
    choice.identifier = NSUserInterfaceItemIdentifier("networkAgainst")
    choice.setAccessibilityLabel(MVWord("The request it is compared with"))
    (choice.cell as? NSPopUpButtonCell)?.lineBreakMode = .byTruncatingTail
    choice.menu?.delegate = self
    for part in [label, choice] { addSubview(part) }
    take()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override var isFlipped: Bool { true }

  /// Those `shown` can be compared with, and the key of the one it is; `isGood`: the last that worked, which a person
  /// is told is why that one was taken.
  func offer(_ others: [Listed], beside shown: Listed, against key: String?, isGood: Bool) {
    label.stringValue = MVWord(isGood ? "Last that worked" : "Compared with")
    needsLayout = true
    self.others = others
    self.shown = shown
    chosen = others.firstIndex { $0.key == key } ?? 0
    fill(isWhole: isOpen)
  }

  /// Those that stand in it already stay, in the menu there is: a person may have it open.
  private func fill(isWhole: Bool) {
    guard let shown, let menu = choice.menu else { return }
    let held = isWhole ? others : others.indices.contains(chosen) ? [others[chosen]] : []
    let names = held.map { $0.named(beside: shown) }, keys = held.map(\.key)
    if choice.itemTitles != names || choice.itemArray.map({ $0.representedObject as? String }) != keys {
      menu.removeAllItems()
      for (name, key) in zip(names, keys) {
        menu.addItem(withTitle: name, action: nil, keyEquivalent: "").representedObject = key
      }
      needsLayout = true
    }
    choice.selectItem(at: isWhole ? chosen : held.count - 1)
    choice.toolTip = choice.titleOfSelectedItem
  }

  /// Asked as its menu is about to open, by a click, a key or VoiceOver.
  func menuNeedsUpdate(_: NSMenu) { fill(isWhole: true) }
  func menuWillOpen(_: NSMenu) { isOpen = true }

  /// Shut, it holds the one it names again, once the one chosen in it, if any was, has been acted on.
  func menuDidClose(_: NSMenu) {
    isOpen = false
    DispatchQueue.main.async { [weak self] in
      if let self, !self.isOpen { self.fill(isWhole: false) }
    }
  }

  func take() {
    label.font = MVPaneFont(12, .regular)
    choice.font = MVPaneDigits(12, .regular)
    needsLayout = true
  }

  override func layout() {
    super.layout()
    let left = label.stand(at: 0, inRowOf: bounds.height) + 8, size = choice.intrinsicContentSize
    let wide = min(ceil(size.width), max(bounds.width - left, 1)), high = min(ceil(size.height), bounds.height)
    choice.frame = choice.frame(forAlignmentRect: NSRect(
      x: left, y: floor((bounds.height - high) / 2), width: wide, height: high))
  }
}

/// The two in a line; and, where one that worked stands beside a problem, what makes a rule of its answer: after the
/// line, or under it where the card is narrow.
private final class SummaryRow: NSView {
  private static let least = 24.0, gap = 12.0
  let label = MVContentText("", .callout)
  lazy var button = MVPlaceButton("Answer It Yourself…", "networkAnswerLike", self, #selector(pressed))
  var onPress: (() -> Void)?

  init() {
    super.init(frame: .zero)
    label.lineBreakMode = .byTruncatingTail
    label.identifier = NSUserInterfaceItemIdentifier("networkSummary")
    button.controlSize = .small
    button.isHidden = true
    for part in [label, button] { addSubview(part) }
    take()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override var isFlipped: Bool { true }

  @objc private func pressed() { onPress?() }

  func say(_ found: Compared, like key: String?) {
    label.stringValue = found.summary
    label.toolTip = found.spoken
    label.setAccessibilityLabel(found.spoken)
    button.isHidden = key == nil
    if let key { button.toolTip = MVFormat("Opens a rule that answers as #%@ was answered", [key]) }
    needsLayout = true
  }

  func take() {
    label.font = MVPaneDigits(13, .semibold)
    needsLayout = true
  }

  private var line: CGFloat { ceil(Self.least * MVPaneTextScale()) }
  private func fits(_ wide: CGFloat) -> Bool {
    ceil(label.intrinsicContentSize.width) + Self.gap + ceil(button.intrinsicContentSize.width) <= wide
  }

  func high(in wide: CGFloat) -> CGFloat {
    button.isHidden || fits(wide) ? line : line + 6 + ceil(button.intrinsicContentSize.height)
  }

  override func layout() {
    super.layout()
    let end = label.stand(at: 0, inRowOf: line), size = button.intrinsicContentSize
    if end > bounds.width { label.frame.size.width = bounds.width }
    let isBeside = fits(bounds.width), high = ceil(size.height)
    button.frame = button.frame(forAlignmentRect: NSRect(
      x: isBeside ? end + Self.gap : 0, y: isBeside ? floor((line - high) / 2) : line + 6, width: ceil(size.width),
      height: high))
  }
}

@objc @implementation extension MVChangesPage {
  var listWords = ""
  var changes: MVCardChanges?
  var onChoose: ((String) -> Void)?
  var onAnswer: ((String) -> Void)?
  var whyNoRule: (() -> String?)?

  private final let against = AgainstRow()
  private final let summary = SummaryRow()
  private final let notes = MVWrappedText("", .callout)
  private final let table = ChangeTable()
  /// Why the two are not compared, or not yet, under the one they are compared with.
  @nonobjc private final let none = PageNone("arrow.left.arrow.right")
  private lazy final var page = CardPage([
    PagePart(view: against, side: ChangePlaces.side, above: 8) { _ in ceil(24 * MVPaneTextScale()) },
    PagePart(view: summary, side: ChangePlaces.side, above: 6) { [summary] in summary.high(in: $0) },
    PagePart(view: notes, side: ChangePlaces.side, above: 4) { [notes] in
      notes.sizeThatFits(NSSize(width: $0, height: .greatestFiniteMagnitude)).height
    },
    PagePart(view: table, above: 4) { [table] in table.high(in: $0) }
  ])
  /// The two it shows, and what was said of them: a list told again of the same draws nothing anew.
  private final var shownFor: String?
  private final var seen: NSDictionary?

  override init(frame: NSRect) {
    super.init(frame: frame)
    addSubview(page)
    notes.textColor = MVQuietColor()
    against.choice.target = self
    against.choice.action = #selector(chosen)
    summary.onPress = { [weak self] in
      if let self, let key = changes?.against { onAnswer?(key) }
    }
    table.onTall = { [weak self] in self?.page.needsLayout = true }
    take()
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  @objc(takeTextSize) func take() {
    notes.font = MVPaneFont(11, .regular)
    none.take()
    against.take()
    summary.take()
    page.needsLayout = true
  }

  override open func layout() {
    super.layout()
    page.frame = bounds
    page.layoutSubtreeIfNeeded()
    let under = max(against.convert(against.bounds, to: self).minY, 0)
    none.stand(in: NSRect(x: 0, y: 0, width: bounds.width, height: under))
  }

  func showParts(_: [AnyHashable: Any], of entry: [AnyHashable: Any]) {
    guard let changes else { return }
    let others = changes.others.prefix(most).map { Listed(entry: $0 as NSDictionary) }
    let here = Listed(entry: entry as NSDictionary), beside = others.first { $0.key == changes.against }
    let isHelp = here.isProblem && beside?.worked == true
    // the last that worked is the first of them that did before it, but for the one it was sent again from
    let last = isHelp ? others.first { $0.worked && $0.key != here.origin && $0.isBefore(here) } : nil
    against.offer(others, beside: here, against: changes.against, isGood: last != nil && last?.key == beside?.key)
    let about = "\(entry["id"] ?? "") \(changes.against ?? "")", told = changes.told as NSDictionary?
    let isOther = about != shownFor
    if !isOther, told == seen { return }
    shownFor = about
    seen = told
    let why = told?["why"] as? String, found = why == nil ? changes.told.map(Compared.init) : nil
    let said = found?.notes ?? []
    none.say(found == nil ? MVWord(why ?? "Comparing") : "", waits: why == nil, on: self)
    notes.stringValue = said.joined(separator: "\n")
    notes.isHidden = said.isEmpty
    summary.isHidden = found == nil
    if let found { summary.say(found, like: isHelp && whyNoRule?() == nil ? changes.against : nil) }
    table.show(found)
    if isOther { page.contentView.scroll(to: .zero) }
    page.needsLayout = true
    needsLayout = true
  }

  private func chosen() {
    if let key = against.choice.selectedItem?.representedObject as? String { onChoose?(key) }
  }

  func finds(_: NSTextFinder.Action) -> Bool { false }
  func find(_: NSTextFinder.Action) {}
  var lines: [String] { table.lines.map(\.said) }
  var shown: String {
    let line = summary.isHidden ? "" : summary.label.stringValue
    let said = [against.choice.titleOfSelectedItem ?? "", line, none.said, notes.isHidden ? "" : notes.stringValue]
    return (said + lines).filter { !$0.isEmpty }.joined(separator: "\n")
  }
}

/// The most others its pop-up holds, the latest: an endpoint asked each second has hundreds.
private let most = 30
