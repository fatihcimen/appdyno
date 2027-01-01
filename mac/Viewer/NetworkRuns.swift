// A request sent again several times, in one popover: how often and how many at once, then in the same place what came
// back, one line that sums it up over a row for each. It stays while they go, with Stop in Repeat's place.
import AppKit

private let formWide = 380.0, mostTall = 187.0, rowTall = 22.0, partGap = 10.0, barTall = 5.0, barLeast = 16.0
/// It points at the head of what it was asked from.
private let topTall = 40.0
private let timesOffered = [2, 5, 10, 20, 50], atOnceOffered = [1, 2, 3, 5]
/// Methods that change nothing on a server, by HTTP's word.
private let quiet: Set<String> = ["GET", "HEAD", "OPTIONS"]

/// What the parent told of the repeats.
private struct RunsTold {
  var key = "", times = 0, done: [[AnyHashable: Any]] = [], kinds = 0, differ: [String] = [], why: String?
  var isStopped = false, isOver = true, isUnread = false

  init() {}
  init(_ told: [AnyHashable: Any]) {
    let flag = { (name: String) in (told[name] as? NSNumber)?.boolValue ?? false }
    key = (told["id"] as? NSNumber)?.stringValue ?? ""
    times = (told["times"] as? NSNumber)?.intValue ?? 0
    done = told["done"] as? [[AnyHashable: Any]] ?? []
    kinds = (told["kinds"] as? NSNumber)?.intValue ?? 0
    differ = told["differ"] as? [String] ?? []
    why = told["why"] as? String
    (isStopped, isOver, isUnread) = (flag("stopped"), flag("over"), flag("unread"))
  }

  var sum: String {
    if done.isEmpty { return isOver ? "" : MVWord("Sending…") }
    let (came, all) = (MVCount(UInt(done.count)), MVCount(UInt(times)))
    return MVFormat(isOver && done.count < times ? "Stopped after %@ of %@" : "%@ of %@ done", [came, all])
  }

  /// How many ended in each way, the most first.
  var how: String {
    var counts: [(words: String, count: Int)] = []
    for one in done.map(Self.ended) {
      let at = counts.firstIndex { $0.words == one }
      if let at { counts[at].count += 1 } else { counts.append((one, 1)) }
    }
    return counts.sorted { $0.count > $1.count }.map { "\($0.count) × \($0.words)" }.joined(separator: " · ")
  }

  /// Of those that were answered: one with no answer took as long as it was waited for.
  var took: String {
    let all = done.filter { $0["status"] != nil }.map(Self.time).sorted()
    guard let fastest = all.first, let slowest = all.last, all.count > 1 else { return "" }
    let middle = (all[(all.count - 1) / 2] + all[all.count / 2]) / 2
    let times = [fastest, middle.rounded(), slowest].map { MVNetworkTook($0) }
    return MVFormat("Fastest %@ · middle %@ · slowest %@", times)
  }

  /// The slowest answer: one that never came would leave the others no bar to tell apart.
  var longest: Double {
    let all = done.filter { $0["status"] != nil }
    return (all.isEmpty ? done : all).map(Self.time).max() ?? 0
  }

  var differs: String {
    guard done.count > 1 else { return "" }
    if kinds < 2 {
      return MVWord(
        isUnread ? "Same status and size. Their content was not kept to compare." : "All answers are the same")
    }
    let many = MVFormat("%@ different answers", [MVCount(UInt(kinds))])
    return differ.isEmpty ? many : many + ". " + MVFormat("They differ at %@", [differ.joined(separator: ", ")])
  }

  static func ended(_ run: [AnyHashable: Any]) -> String {
    (run["status"] as? NSNumber)?.stringValue ?? MVWord("No answer")
  }
  static func time(_ run: [AnyHashable: Any]) -> Double { (run["ms"] as? NSNumber)?.doubleValue ?? 0 }
}

/// The room each part of a row takes at the text size chosen.
@MainActor private struct RunRoom {
  let small = MVPaneDigits(11, .regular), strong = MVPaneDigits(11, .semibold)
  let number, ended, time, unlike: CGFloat

  init() {
    let wide = { (words: String, font: NSFont) in ceil((words as NSString).size(withAttributes: [.font: font]).width) }
    (number, ended) = (wide("50", small), max(wide(MVWord("No answer"), strong), wide("000", strong)))
    (time, unlike) = (wide("00.00 s", small), wide(MVWord("different"), small))
  }
}

private final class RunCell: DrawnCell {
  static let name = NSUserInterfaceItemIdentifier("networkRun")
  private var run: [AnyHashable: Any] = [:], number = 0, longest = 0.0

  func fill(_ run: [AnyHashable: Any], number: Int, longest: Double) {
    (self.run, self.number, self.longest) = (run, number, longest)
    toolTip = run["error"] as? String
    needsDisplay = true
  }

  private var isUnlike: Bool { run["unlike"] != nil }

  override var shownWords: String {
    let parts = [
      MVCount(UInt(number)), RunsTold.ended(run), MVNetworkTook(RunsTold.time(run)), isUnlike ? MVWord("different") : ""
    ]
    return parts.filter { !$0.isEmpty }.joined(separator: ", ")
  }

  override func draw(_: NSRect) {
    let room = RunRoom(), ink = over ?? MVInkColor(), soft = over ?? MVQuietColor()
    let hue = over ?? MVNetworkStatusHue(run) ?? (run["status"] == nil ? MVMarkRed() : ink)
    var left = 8.0, right = bounds.width - 8
    let put = { (words: String, font: NSFont, color: NSColor, edge: CGFloat, isEnd: Bool) in
      let text = NSAttributedString(string: words, attributes: [.font: font, .foregroundColor: color])
      let size = text.size()
      text.draw(at: NSPoint(x: isEnd ? edge - size.width : edge, y: (self.bounds.height - size.height) / 2))
    }
    put("\(number)", room.small, soft, left + room.number, true)
    left += room.number + partGap
    put(RunsTold.ended(run), room.strong, hue, left, false)
    left += room.ended + partGap
    if isUnlike { put(MVWord("different"), room.small, soft, right, true) }
    right -= room.unlike + partGap
    put(MVNetworkTook(RunsTold.time(run)), room.small, ink, right, true)
    right -= room.time + partGap
    guard right - left >= barLeast, longest > 0 else { return }
    let long = max(3, (right - left) * min(1, RunsTold.time(run) / longest))
    let bar = NSRect(x: left, y: ((bounds.height - barTall) / 2).rounded(), width: long, height: barTall)
    hue.withAlphaComponent(over == nil ? 0.55 : 1).setFill()
    NSBezierPath(roundedRect: bar, xRadius: barTall / 2, yRadius: barTall / 2).fill()
  }
}

@objc @implementation extension MVNetworkRuns {
  var onSend: (([AnyHashable: Any]) -> Void)?
  var onChoose: ((String) -> Void)?

  private final var told = RunsTold(), key = "", name = ""
  private final let title = MVText("Repeat Several Times", .strong), named = MVContentText("", .callout)
  private final let times = NSPopUpButton(), atOnce = NSPopUpButton()
  private final let note = MVPaneNote(""), why = MVPaneNote("")
  private final let sum = MVContentText("", .strong)
  private final let how = MVContentText("", .callout), took = MVContentText("", .callout)
  private final let differ = MVPaneNote("")
  private final let list = NSTableView(), scroll = NSScrollView()
  private lazy final var tall = scroll.heightAnchor.constraint(equalToConstant: 0)
  private lazy final var button = formButton("Repeat", "networkRunsGo", self, #selector(pressed))
  private lazy final var popover = AskPopover(
    [title, named, choices(), note, sum, how, took, differ, scroll, why, MVPlaceRow(NSView(), [button])],
    named: "networkRuns", label: "Repeat Several Times", wide: formWide)

  func open(on entry: [AnyHashable: Any], at view: NSView) {
    if told.isOver {
      told = RunsTold()
      key = "\(entry["id"] ?? "")"
      name = Ended(entry).name
      let method = (entry["method"] as? String ?? "GET").uppercased()
      note.stringValue = MVWord(
        quiet.contains(method)
          ? "This Mac sends it, so its session and cookies may not be the device's."
          : "Its server acts on each: an order, a payment or a message may go that often.")
    }
    lay()
    popover.open(at: view, first: times.isEnabled ? times : button, top: topTall)
  }

  func show(_ runs: [AnyHashable: Any]) {
    let was = told
    told = RunsTold(runs)
    lay()
    if !told.isOver || was.isOver { return }
    MVAnnounce([sum, how, differ, why].map(\.stringValue).filter { !$0.isEmpty }.joined(separator: ". "))
  }

  private final func choices() -> NSView {
    for (menu, called, label) in [
      (times, "networkRunsTimes", "How many times"), (atOnce, "networkRunsAtOnce", "How many at once")
    ] {
      menu.identifier = NSUserInterfaceItemIdentifier(called)
      menu.setAccessibilityLabel(MVWord(label))
    }
    for count in timesOffered {
      times.addItem(withTitle: MVFormat("%@ times", [MVCount(UInt(count))]))
      times.lastItem?.tag = count
    }
    for count in atOnceOffered {
      atOnce.addItem(withTitle: count == 1 ? MVWord("One at a time") : MVFormat("%@ at once", [MVCount(UInt(count))]))
      atOnce.lastItem?.tag = count
    }
    times.selectItem(withTag: 10)
    setOut()
    let row = NSStackView(views: [times, atOnce])
    row.distribution = .fillEqually
    return row
  }

  /// What stands in the form, made once.
  private final func setOut() {
    for (field, called) in [
      (named, "networkRunsName"), (note, "networkRunsNote"), (sum, "networkRunsSum"), (how, "networkRunsHow"),
      (took, "networkRunsTook"), (differ, "networkRunsDiffer"), (why, "networkRunsWhy")
    ] { field.identifier = NSUserInterfaceItemIdentifier(called) }
    named.lineBreakMode = .byTruncatingMiddle
    for one in [note, differ, why] {
      MVHoldContent(one)
      one.preferredMaxLayoutWidth = formWide - 2 * 14
    }
    why.textColor = MVMarkRed()
    list.listsDrawnCells(named: "networkRunsList", label: "Answers")
    list.allowsMultipleSelection = false
    (list.dataSource, list.delegate) = (self, self)
    (scroll.documentView, scroll.hasVerticalScroller, scroll.drawsBackground) = (list, true, false)
    tall.isActive = true
  }

  private final func lay() {
    let goes = !told.isOver
    popover.stays = goes
    (times.isEnabled, atOnce.isEnabled) = (!goes, !goes)
    button.title = MVWord(goes ? "Stop" : "Repeat")
    button.keyEquivalent = goes ? "\u{1b}" : "\r"
    named.stringValue = name
    for (field, words) in [
      (sum, told.sum), (how, told.how), (took, told.took), (differ, told.differs),
      (why, told.why.map { MVSentence($0) } ?? "")
    ] {
      field.stringValue = words
      field.isHidden = words.isEmpty
    }
    note.isHidden = goes || !told.done.isEmpty || told.why != nil
    scroll.isHidden = told.done.isEmpty
    list.rowHeight = ceil(rowTall * MVPaneTextScale())
    tall.constant = min(list.rowHeight * Double(told.done.count), mostTall)
    let chosen = list.selectedRow
    list.reloadData()
    if chosen >= 0, chosen < told.done.count { list.selectRowIndexes([chosen], byExtendingSelection: false) }
    popover.fit()
    if goes { list.scrollRowToVisible(told.done.count - 1) }
  }

  private func pressed() {
    if !told.isOver {
      onSend?(["op": "control", "name": "networkRepeatStop"])
      return
    }
    guard let id = Int(key) else { return }
    onSend?([
      "op": "control", "name": "networkRepeatMany", "id": id, "times": times.selectedTag(),
      "atOnce": atOnce.selectedTag()
    ])
  }
}

extension MVNetworkRuns: NSTableViewDataSource, NSTableViewDelegate {
  public func numberOfRows(in _: NSTableView) -> Int { told.done.count }

  public func tableView(_ table: NSTableView, viewFor _: NSTableColumn?, row: Int) -> NSView? {
    let cell = table.makeView(withIdentifier: RunCell.name, owner: nil) as? RunCell ?? RunCell(named: RunCell.name)
    cell.fill(told.done[row], number: row + 1, longest: told.longest)
    return cell
  }

  public func tableView(_ table: NSTableView, rowViewForRow _: Int) -> NSTableRowView? { table.chosenRow() }

  public func tableViewSelectionDidChange(_: Notification) {
    guard list.selectedRow >= 0, list.selectedRow < told.done.count,
      let id = told.done[list.selectedRow]["id"] as? NSNumber
    else { return }
    onChoose?(id.stringValue)
  }
}
