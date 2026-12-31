// The sheet a run in lanes starts from: a folder of flows, and lanes on the pool's devices of a kind or on devices that
// run, with a shard of the files and the measured ones after. Start asks the hub for `test --parallel` with these; the
// sheet holds nothing a command would not.
import AppKit

private let fieldWide = 280.0

/// A device that runs, as the hub tells it: a lane of its own where it is ticked.
private struct RunningDevice {
  let serial: String, name: String

  init?(_ told: Any) {
    let device = Told(told)
    guard let serial = device.words("serial") else { return nil }
    self.serial = serial
    name = device.words("name") ?? serial
  }
}

/// The pool's devices of a kind, which lanes run on: as many as it has.
private struct PoolLot {
  let kind: PoolKind, count: Int
  var title: String { kind == .ios ? "The pool's simulators" : "The pool's emulators" }
}

@MainActor private func tick(_ title: String, _ name: String) -> NSButton {
  let box = MVBarButton(checkboxWithTitle: MVWord(title), target: nil, action: nil)
  box.identifier = .init(name)
  return box
}

@MainActor private func typed(_ words: String, _ name: String, _ label: String, hint: String) -> NSTextField {
  let field = NSTextField(string: words)
  field.placeholderString = MVWord(hint)
  field.identifier = .init(name)
  field.setAccessibilityLabel(MVWord(label))
  return field
}

@objc @implementation extension MVRunSheet {
  private final weak var owner: NSWindow?
  private final var done: (([AnyHashable: Any]) -> Void)?
  private final let sheet = NSPanel(
    contentRect: NSRect(x: 0, y: 0, width: 460, height: 300), styleMask: .titled, backing: .buffered, defer: false)

  private final let folder = typed("", "runSheetFolder", "Folder", hint: "A folder of .flow files")
  private final let lots = NSPopUpButton()
  @nonobjc private final var pool: [PoolLot] = []
  /// How many lanes the pool's kind takes.
  private final let stepper = NSStepper(), count = MVText("", .body)
  private lazy final var lanes = NSStackView(views: [count, stepper])
  /// The devices that run, ticked one by one.
  @nonobjc private final var boxes: [(device: RunningDevice, box: NSButton)] = []
  private final var devicesRow: NSGridRow?
  private final let each = tick("Every file on each device", "runSheetEach")
  private final let shard = typed("", "runSheetShard", "Shard", hint: "None, or i/n as 1/4")
  private final let measure = tick("Measure the files tagged perf after the lanes", "runSheetMeasure")
  private lazy final var starts = button("Start", "runSheetStart", #selector(start))

  func ask(
    in window: NSWindow, folder: String, pool: [AnyHashable: Any], done: @escaping ([AnyHashable: Any]) -> Void
  ) {
    (owner, self.done) = (window, done)
    self.folder.stringValue = folder
    for field in [self.folder, shard] { field.delegate = self }
    let devices = PoolTold(pool).devices
    self.pool = PoolKind.allCases.compactMap { kind in
      let count = devices.filter { $0.kind == kind }.count
      return count > 0 ? PoolLot(kind: kind, count: count) : nil
    }
    boxes = Told(pool).list("running").compactMap(RunningDevice.init).map { device in
      let box = MVBarButton(checkboxWithTitle: device.name, target: self, action: #selector(enable))
      box.identifier = .init("runSheetDevice:" + device.serial)
      return (device, box)
    }
    setLanes()
    let form = form()
    layOut(form)
    laneKindChosen()
    window.beginSheet(sheet)
  }

  private final func button(_ title: String, _ name: String, _ action: Selector) -> NSButton {
    let button = MVBarButton(title: MVWord(title), target: self, action: action)
    button.identifier = .init(name)
    return button
  }

  /// The pool's kinds it has, then the devices that run.
  private final func setLanes() {
    lots.identifier = .init("runSheetOn")
    lots.setAccessibilityLabel(MVWord("Lanes"))
    lots.target = self
    lots.action = #selector(laneKindChosen)
    for title in pool.map(\.title) + ["Devices that run"] {
      lots.menu?.addItem(withTitle: MVWord(title), action: nil, keyEquivalent: "")
    }
    stepper.minValue = 1
    stepper.maxValue = 9
    stepper.target = self
    stepper.action = #selector(countChanged)
    stepper.identifier = .init("runSheetCount")
    MVHoldContent(count)
  }

  private final func form() -> NSGridView {
    folder.widthAnchor.constraint(equalToConstant: fieldWide).isActive = true
    let place = NSStackView(views: [folder, button("Choose…", "runSheetChoose", #selector(chooseFolder))])
    // a tick as wide as its words: a click past them is no click on it
    let ticks = NSStackView(views: boxes.map(\.box) + [each]), none = NSGridCell.emptyContentView
    ticks.orientation = .vertical
    ticks.alignment = .leading
    ticks.spacing = 4
    let grid = NSGridView(views: [
      [MVText("Folder", .body), place], [MVText("Lanes", .body), NSStackView(views: [lots, lanes])], [none, ticks],
      [MVText("Shard", .body), shard], [none, measure]
    ])
    grid.rowSpacing = 10
    grid.columnSpacing = 8
    grid.rowAlignment = .firstBaseline
    grid.column(at: 0).xPlacement = .trailing
    devicesRow = grid.row(at: 2)
    return grid
  }

  private final func layOut(_ form: NSGridView) {
    let title = MVText("Run on Several Devices", .title)
    title.font = .systemFont(ofSize: 15, weight: .semibold)
    let cancel = button("Cancel", "runSheetCancel", #selector(cancelled)), buttons = NSStackView()
    cancel.keyEquivalent = "\u{1b}"
    starts.keyEquivalent = "\r"
    buttons.setViews([cancel, starts], in: .trailing)
    let stack = NSStackView(views: [title, form, buttons])
    stack.orientation = .vertical
    stack.alignment = .leading
    stack.spacing = 16
    stack.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
    buttons.trailingAnchor.constraint(equalTo: form.trailingAnchor).isActive = true
    sheet.contentView = stack
    sheet.defaultButtonCell = starts.cell as? NSButtonCell
  }

  /// The pool's kind chosen; none where the lanes are devices that run.
  @nonobjc private final var lot: PoolLot? {
    pool.indices.contains(lots.indexOfSelectedItem) ? pool[lots.indexOfSelectedItem] : nil
  }

  /// The pool's kind lanes take a count, as many as it has; devices that run are ticked one by one.
  private func laneKindChosen() {
    lanes.isHidden = lot == nil
    // a row of the grid keeps its room while what it holds is hidden: the row itself goes
    devicesRow?.isHidden = lot != nil
    if let lot {
      stepper.maxValue = Double(lot.count)
      stepper.integerValue = lot.count
      countChanged()
    }
    enable()
    // as tall as what shows: a line hidden leaves no room, and one shown has its own
    guard let view = sheet.contentView else { return }
    view.layoutSubtreeIfNeeded()
    sheet.setContentSize(view.fittingSize)
  }

  private func countChanged() {
    let many = stepper.integerValue
    count.stringValue = many == 1 ? MVWord("1 lane") : MVFormat("%@ lanes", [String(many)])
  }

  private final var devices: [String] {
    if let lot { return ["pool:\(lot.kind.rawValue):\(stepper.integerValue)"] }
    return boxes.filter { $0.box.state == .on }.map(\.device.serial)
  }

  /// Start once there is a folder and a lane, and a shard is none or one of `i/n`.
  private func enable() {
    let part = shard.stringValue, whole = part.wholeMatch(of: #/[1-9][0-9]*\/[1-9][0-9]*/#) != nil
    starts.isEnabled = !folder.stringValue.isEmpty && !devices.isEmpty && (part.isEmpty || whole)
  }

  private func chooseFolder() {
    // a panel takes the keyboard, which a window kept behind never does
    if MVPlaceIsBehind() {
      MVOpenOutside("folder panel")
      return
    }
    let panel = NSOpenPanel()
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.beginSheetModal(for: sheet) { [self] answer in
      guard answer == .OK, let path = panel.url?.path else { return }
      folder.stringValue = path
      enable()
    }
  }

  private func cancelled() { owner?.endSheet(sheet) }

  /// Only what a command takes: a folder, lanes, and a shard and measuring where asked.
  private func start() {
    guard starts.isEnabled else { return }
    var asked: [AnyHashable: Any] = [
      "name": "lanes", "folder": folder.stringValue, "devices": devices.joined(separator: ",")
    ]
    if lot == nil, each.state == .on { asked["each"] = true }
    if !shard.stringValue.isEmpty { asked["shard"] = shard.stringValue }
    if measure.state == .on { asked["measure"] = true }
    owner?.endSheet(sheet)
    done?(asked)
  }
}

extension MVRunSheet: NSTextFieldDelegate {
  public func controlTextDidChange(_: Notification) { enable() }
}
