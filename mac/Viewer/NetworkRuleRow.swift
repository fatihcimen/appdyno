// A rule in the list of them: its switch, the rule as a sentence, and under it what it took and who made it.
import AppKit

private let rowSide = 10.0

/// The table the rules stand in: Return opens the one chosen, Delete takes it out.
final class RuleTable: NSTableView {
  var onKey: ((String) -> Bool)?

  override func keyDown(with event: NSEvent) {
    let keys = ["\r": "open", " ": "open", "\u{7f}": "delete", "\u{1b}": "escape"]
    if let key = event.charactersIgnoringModifiers.flatMap({ keys[$0] }), onKey?(key) == true { return }
    super.keyDown(with: event)
  }
}

final class RuleRowCell: NSTableCellView {
  let toggle = NSSwitch()
  let says = MVContentText("", .body), under = MVContentText("", .sub)
  private let opens = MVInk(symbol: "chevron.right", color: MVQuietColor(), size: 10)
  /// It takes no request as it stands, which its sentence says by its ink while it is not chosen.
  private let isIdle: Bool

  init(_ rule: RuleTold, at: Int, target: AnyObject, switched: Selector) {
    let isUnread = rule.all["unread"] as? Bool ?? false, isHiddenByOne = rule.all["hiddenBy"] is String
    isIdle = rule.isOff || isUnread || isHiddenByOne
    super.init(frame: .zero)
    says.stringValue = rule.sentence
    says.lineBreakMode = .byTruncatingMiddle
    under.stringValue = Self.facts(rule, isUnread: isUnread, isHidden: isHiddenByOne).joined(separator: " · ")
    let unread = "Unread, as the app refuses the capture's certificate: only host rules apply"
    // the line an agent would write, and what is cut in the row whole in its own place
    toolTip = isUnread ? "\(rule.line)\n\(MVWord(unread))" : rule.line
    for words in [says, under] { words.allowsExpansionToolTips = true }
    toggle.controlSize = .mini
    toggle.state = rule.isOff ? .off : .on
    toggle.identifier = .init("networkRuleOn.\(at)")
    (toggle.tag, toggle.target, toggle.action) = (at, target, switched)
    toggle.setAccessibilityLabel(says.stringValue)
    // a real click finds it by its place in the list, and a screen reader hears it whole
    identifier = .init("networkRule.\(at)")
    setAccessibilityLabel("\(says.stringValue), \(under.stringValue)")
    lay()
    weigh(isChosen: false, isKeyed: false)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  /// What stands under the sentence: what keeps it from taking a request first, then its host, what it took and who
  /// made it, where that was not a window: a client by its name, a flow by its file, a command line as `cli`.
  private static func facts(_ rule: RuleTold, isUnread: Bool, isHidden: Bool) -> [String] {
    let hits = rule.all["hits"] as? UInt ?? 0
    return [
      rule.isOff ? MVWord("Off") : nil,
      isUnread ? MVWord("Host only") : nil,
      isHidden ? MVWord("Never used: a rule above takes its requests") : nil,
      rule.form.flatMap { $0.path == nil || $0.host == "*" ? nil : $0.host },
      isHidden && hits == 0 ? nil : MVFormat(hits == 1 ? "took %@ request" : "took %@ requests", [MVCount(hits)]),
      (rule.all["by"] as? String).map { MVFormat("by %@", [$0]) }
    ].compactMap { $0 }
  }

  /// Its words as the row is chosen: the sentence semibold, all in the main ink or, on the keyboard's ground, in white.
  func weigh(isChosen: Bool, isKeyed: Bool) {
    let over = isKeyed ? NSColor.alternateSelectedControlTextColor : isChosen ? MVInkColor() : nil
    says.font = .systemFont(ofSize: NSFont.systemFontSize, weight: isChosen ? .semibold : .regular)
    says.textColor = over ?? (isIdle ? MVQuietColor() : MVInkColor())
    under.textColor = over ?? MVQuietColor()
    opens.paint("chevron.right", color: over ?? MVQuietColor())
  }

  private func lay() {
    let lines = MVPaneStack([says, under], 1)
    for line in [says, under] { line.setContentCompressionResistancePriority(.init(1), for: .horizontal) }
    for part in [toggle, lines, opens] {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
      part.centerYAnchor.constraint(equalTo: centerYAnchor).isActive = true
    }
    NSLayoutConstraint.activate([
      toggle.leadingAnchor.constraint(equalTo: leadingAnchor, constant: rowSide),
      // drawn as small as it is, and taller to click
      toggle.heightAnchor.constraint(equalToConstant: 24),
      lines.leadingAnchor.constraint(equalTo: toggle.trailingAnchor, constant: 10),
      lines.trailingAnchor.constraint(equalTo: opens.leadingAnchor, constant: -8),
      opens.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -rowSide),
      opens.widthAnchor.constraint(equalToConstant: 10),
      opens.heightAnchor.constraint(equalToConstant: 14)
    ])
  }

  /// A click anywhere on the row but its switch is the row's: one between its two lines went to their stack, and the
  /// list chose nothing.
  override func hitTest(_ point: NSPoint) -> NSView? {
    let hit = super.hitTest(point)
    guard let hit, hit != toggle, !hit.isDescendant(of: toggle) else { return hit }
    return self
  }
}
