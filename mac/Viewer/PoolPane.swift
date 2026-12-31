// The pool in Tests: Appdyno's own simulators and emulators for lanes, in three groups: its devices, as `pool status`
// says them; its size, how many of each kind Boot brings up and what a kind's first is copied from; and a run's lanes
// as they go, each under its device. What it runs is the rows' below it, each the command a person would type.
import AppKit

private let fromWide = 220.0, waitWide = 320.0

/// What the pool says of itself where it has no device to list.
@MainActor private func saying(_ words: String, _ more: String?) -> NSView {
  let line = MVParagraph(words, .body)
  return MVMarkedRow(nil, line, more.map { MVPlaceColumn([line, MVParagraph($0, .note)], 1) } ?? line)
}

/// The pool not read yet, as every wait is shown.
@MainActor private func reading() -> NSView {
  let wait = MVNewWait(.body, waitWide)
  wait.words = MVWord("Reading the pool")
  return MVMarkedRow(nil, MVText("", .body), wait)
}

/// A device of the pool: its name, and beneath it how it stands and who holds it.
@MainActor private func row(of device: PoolDevice) -> NSView {
  let name = MVContentText(device.name, .body), stands = MVParagraph(device.stands, .sub)
  MVHoldContent(stands)
  stands.toolTip = device.heldBy?.tip
  let mark = MVPageMark((device.kind ?? .ios).symbol)
  return MVMarkedRow(mark, name, MVPlaceColumn([name, stands], 1))
}

/// Who waits for a device, for what and since when.
@MainActor private func row(waitingFor what: String, by holder: PoolHolder) -> NSView {
  let line = MVParagraph(MVFormat("Waiting for %@: %@, since %@", [what, holder.tool, holder.since]), .sub)
  MVHoldContent(line)
  line.toolTip = holder.tip
  return MVMarkedRow(MVPageMark("hourglass"), line, line)
}

/// A kind this Mac can have in the pool: how many Boot brings up, and, where the pool has none of it yet, what its
/// first is copied from.
@MainActor private final class PoolLine {
  let count = NSStepper(), words = MVText("", .body), from = NSPopUpButton(), view: NSView

  init(_ kind: PoolKind) {
    count.minValue = 0
    count.maxValue = 9
    count.identifier = .init("poolCount:" + kind.rawValue)
    count.setAccessibilityLabel(MVWord(kind.title))
    MVHoldContent(words)
    from.identifier = .init("poolFrom:" + kind.rawValue)
    from.toolTip = MVWord("Copied from")
    from.setAccessibilityLabel(from.toolTip)
    // a simulator's name says its system too, past the room its row has
    from.widthAnchor.constraint(lessThanOrEqualToConstant: fromWide).isActive = true
    view = MVFormRow(kind.title, [from, words, count])
    view.identifier = .init("poolBoot:" + kind.rawValue)
  }

  /// The same menu stays, and a person's choice in it: it is made again only when what can be copied changed.
  func offer(_ bases: [PoolBase], chosen: String?) {
    if from.itemArray.map({ $0.representedObject as? String }) == bases.map(\.id) { return }
    let was = from.selectedItem?.representedObject as? String ?? chosen
    from.removeAllItems()
    for base in bases {
      let item = NSMenuItem(title: base.name, action: nil, keyEquivalent: "")
      item.representedObject = base.id
      from.menu?.addItem(item)
      if base.id == was { from.select(item) }
    }
  }

  /// What its first is copied from, where Boot brings any up and the pool has none of it.
  var copied: String? { asks != nil && !from.isHidden ? from.selectedItem?.representedObject as? String : nil }
  /// How many Boot brings up, where it brings any.
  var asks: String? { count.integerValue > 0 ? String(count.integerValue) : nil }
}

@objc @implementation extension MVPoolPane {
  let view: NSView
  var pool: [AnyHashable: Any] { said }
  var chosen: String?
  var onCount: (() -> Void)?

  /// What `pool status` said last, and as it was read.
  private final var said: [AnyHashable: Any] = [:]
  @nonobjc private final var told = PoolTold([:])
  private final let devices = MVPlaceColumn([], 0), boot = MVPlaceColumn([], 0)
  private final let named = MVText("Devices", .heading), room = MVParagraph("", .sub)
  private final let sizes: NSView, run: NSView
  private final let lanes = PoolLanes()
  @nonobjc private final var lines: [PoolKind: PoolLine] = [:]
  /// The kinds whose count a person set, theirs from then on.
  @nonobjc private final var touched: Set<PoolKind> = []

  override init() {
    sizes = MVPlaceColumn([MVText("Size", .heading), MVCard(boot, 4), room], 8)
    run = MVPlaceColumn([MVText("Lanes", .heading), lanes.view], 8)
    view = MVPlaceColumn([MVPlaceColumn([named, devices], 4), sizes, run], 16)
    super.init()
    // numbers this Mac gave, put in the Mac's language as a whole
    MVHoldContent(room)
    run.isHidden = true
    show([:])
  }

  var size: UInt { UInt(told.devices.count) }
  /// How many of its devices a run could have now, as its fold says it; nothing till it is read.
  var stands: String {
    if !told.isRead { return "" }
    if told.devices.isEmpty { return "None yet" }
    return switch told.devices.filter({ $0.heldBy == nil }).count {
    case 0: "All in use"
    case 1: "1 ready"
    case let free: MVFormat("%@ ready", [String(free)])
    }
  }
  /// A run waits in line for one of them.
  var isAwaited: Bool { !told.waiting.isEmpty }
  var laneLines: [String] { lanes.lines }
  @objc(_counts) private final var counts: [String: NSStepper] {
    Dictionary(uniqueKeysWithValues: lines.map { ($0.rawValue, $1.count) })
  }

  func show(_ pool: [AnyHashable: Any]) {
    said = pool
    told = PoolTold(pool)
    let isEmpty = told.devices.isEmpty
    var rows: [NSView] = []
    if !told.isRead {
      rows.append(reading())
    } else if isEmpty {
      let needs = "To add one, this Mac needs a simulator or an emulator that is shut down, to copy."
      rows.append(saying("The pool has no device yet.", told.bases.isEmpty ? needs : nil))
    }
    rows += told.devices.map(row(of:))
    rows += told.waiting.map { row(waitingFor: $0.what, by: $0.by) }
    MVFillPageRows(devices, rows, isEmpty ? 0 : MVPageWords)
    room.stringValue = told.host ?? ""
    room.isHidden = told.host == nil
    showBoot()
    sizes.isHidden = lines.isEmpty && told.host == nil
    // its simulators stand in Xcode's list too, which is said before a first Boot, where a person decides: under the
    // pointer, as it is no part of what they decide
    let list = "Xcode and xcrun simctl list show the pool's simulators, named appdyno-pool-N."
    named.toolTip = lines[.ios] == nil ? nil : MVWord(list)
  }

  /// A line for each kind this Mac can have in the pool; what its first is copied from is the one chosen in its menu,
  /// else the device chosen last where it is one.
  private final func showBoot() {
    for kind in PoolKind.allCases {
      let has = told.devices.contains { $0.kind == kind }, bases = told.bases.filter { $0.kind == kind }
      if !has, bases.isEmpty {
        lines.removeValue(forKey: kind)?.view.removeFromSuperview()
        continue
      }
      let line = lines[kind] ?? addLine(kind)
      // one more than runs of a kind the pool has; of one it has none of, none, but a first simulator for a pool of
      // none
      let first = told.devices.isEmpty && kind == .ios ? 1 : 0
      if !touched.contains(kind) { line.count.integerValue = has ? told.running(kind) + 1 : first }
      sayCount(kind)
      line.from.isHidden = has
      line.offer(bases, chosen: chosen)
    }
  }

  @nonobjc private final func addLine(_ kind: PoolKind) -> PoolLine {
    let line = PoolLine(kind)
    line.count.target = self
    line.count.action = #selector(countChanged)
    boot.addArrangedSubview(line.view)
    lines[kind] = line
    return line
  }

  private func countChanged(_ sender: NSStepper) {
    guard let kind = lines.first(where: { $1.count === sender })?.key else { return }
    touched.insert(kind)
    sayCount(kind)
    onCount?()
  }

  @nonobjc private final func sayCount(_ kind: PoolKind) {
    guard let line = lines[kind] else { return }
    let counts = [String(line.count.integerValue), String(told.running(kind))]
    line.words.stringValue = MVFormat("Target %@ · Running %@", counts)
  }

  var lacks: String? {
    if !told.isRead { return "Reading the pool" }
    if lines.isEmpty { return "Nothing to copy" }
    return asked().isEmpty ? "Set a target" : nil
  }

  func asked() -> [AnyHashable: Any] {
    var asked: [AnyHashable: Any] = [:]
    asked["ios"] = lines[.ios]?.asks
    asked["iosFrom"] = lines[.ios]?.copied
    asked["android"] = lines[.android]?.asks
    asked["androidFrom"] = lines[.android]?.copied
    return asked
  }

  func heard(_ run: [AnyHashable: Any]) {
    if run["started"] != nil {
      lanes.start()
      self.run.isHidden = false
    }
    if let text = run["text"] as? String ?? (run["line"] as? String).map({ $0 + "\n" }) { lanes.hear(text) }
  }
}
