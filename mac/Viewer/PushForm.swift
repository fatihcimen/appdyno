// The Push pane's form, as the system's are: each name at the end of its column, on the line of what it names, and only
// the rows the type and the mode chosen have something for.
import AppKit

/// The Inspector's width less its insets, as a pane's words are measured.
private let formWide = MVInspectorWidth - 32

/// A form in a panel: each name at the end of its column, 8 before its control, the controls on one left edge. `notes`
/// are wrapped at the width the controls get.
@MainActor func layForm(_ grid: NSGridView, notes: [NSTextField]) {
  grid.rowSpacing = 8
  grid.columnSpacing = 8
  // the names' column as wide as its widest, in the Mac's language, and the rest the controls': a note's lines are
  // measured at the width it gets
  let names = (0..<grid.numberOfRows).map { row in
    grid.cell(atColumnIndex: 0, rowIndex: row).contentView?.intrinsicContentSize.width.rounded(.up) ?? 0
  }.max() ?? 0
  grid.column(at: 0).width = names
  for note in notes { note.preferredMaxLayoutWidth = formWide - names - grid.columnSpacing }
  grid.yPlacement = .center
  grid.column(at: 0).xPlacement = .trailing
  grid.column(at: 1).xPlacement = .fill
}
private let payloadHigh = 150.0

/// The form's rows: what the app is, what goes, then what it carries and Send.
enum PushRow: Int {
  case app, type, how, cannot, token, mode, title, body, image, data, payload, send

  init(_ field: PushField) {
    switch field {
    case .title: self = .title
    case .body: self = .body
    case .image: self = .image
    case .data: self = .data
    }
  }
}

/// What the form's controls do, which is the pane's.
@objc @MainActor protocol PushActs: NSTextFieldDelegate {
  func typeChosen(_ sender: Any?)
  func showRows()
  func listApps()
  func sayToken()
  func keepToken()
  func sendPush()
}

/// A note under the type, its lines whole, however many a reason takes in Turkish.
@MainActor private func formNote() -> NSTextField {
  let note = MVPaneNote("")
  note.maximumNumberOfLines = 0
  return note
}

@MainActor final class PushForm {
  let app = MVSendField(
    "push:app", "Choose an app, or type its id", "App", NSNull(), #selector(PushActs.sendPush))
  let plate: NSView
  let type = NSPopUpButton()
  /// What the type does; and why a type cannot go for this app, and what to do, in sight: a disabled item's tooltip is
  /// found by nobody.
  let how = formNote(), cannot = formNote()
  /// What is sent: the fields the type takes, or a payload written in their place.
  let modes = MVSegments(names: ["pushMode:0", "pushMode:1"], titles: ["Fields", "Payload"])
  let inputs: [PushField: NSTextField]
  let payload: NSTextView
  let token = PushToken()
  let send = MVPlacePrimary("Send", "pushGo", NSNull(), #selector(PushActs.sendPush))
  let grid: NSGridView

  init(_ pane: any PushActs) {
    plate = appPlate(app, "pushApps", pane, #selector(PushActs.listApps))
    let boxes = PushField.allCases.map { Self.input($0, pane) }
    inputs = Dictionary(uniqueKeysWithValues: zip(PushField.allCases, boxes))
    let scroll = NSTextView.scrollableTextView()
    payload = scroll.documentView as? NSTextView ?? NSTextView()
    scroll.drawsBackground = false
    scroll.heightAnchor.constraint(equalToConstant: payloadHigh).isActive = true
    let card = MVCard(scroll, 6), none = NSGridCell.emptyContentView
    let fields = boxes.map { field in
      let plate = (field as? LinesField)?.onPlate() ?? MVFieldPlate(field, nil)
      return [MVText(field.accessibilityLabel() ?? "", .body), plate]
    }
    grid = NSGridView(
      views: [
        [MVText("App", .body), plate], [MVText("Type", .body), type], [none, how], [none, cannot],
        [none, token.view], [none, modes]
      ] + fields + [[card, none], [none, send]])
    setPayload()
    setControls(pane)
    layOut()
  }

  /// A body may run to lines, and data takes a key a line: Return begins one there, and ⌘Return sends.
  private static func input(_ field: PushField, _ pane: any PushActs) -> NSTextField {
    let name = "push:" + field.rawValue
    if field == .body || field == .data { return LinesField(name, field.hint, field.title, delegate: pane) }
    return MVSendField(name, field.hint, field.title, pane, #selector(PushActs.sendPush))
  }

  private func setPayload() {
    payload.textColor = MVInkColor()
    payload.drawsBackground = false
    payload.isRichText = false
    // JSON's own quotes: a curly one is no JSON
    payload.isAutomaticQuoteSubstitutionEnabled = false
    payload.isAutomaticDashSubstitutionEnabled = false
    payload.isAutomaticTextReplacementEnabled = false
    payload.setAccessibilityLabel(MVWord("Payload, as JSON"))
  }

  private func setControls(_ pane: any PushActs) {
    for control in [app, send] { control.target = pane }
    app.delegate = pane
    token.act(on: pane)
    type.identifier = .init("pushType")
    type.autoenablesItems = false
    type.target = pane
    type.action = #selector(PushActs.typeChosen)
    type.setAccessibilityLabel(MVWord("Type of push"))
    cannot.identifier = .init("pushCannot")
    modes.setAccessibilityLabel(MVWord("What is sent"))
    modes.onChoose = { [weak pane] _ in pane?.showRows() }
    send.setAccessibilityLabel(MVControlTitle("push"))
    // from any field, Body's and Data's too, where Return begins a line
    send.keyEquivalent = "\r"
    send.keyEquivalentModifierMask = .command
    send.toolTip = MVWord("Sends the push: ⌘Return in any field, Return in a one-line one")
    send.isEnabled = false
  }

  private func layOut() {
    layForm(grid, notes: [how, cannot])
    grid.cell(for: send)?.xPlacement = .trailing
    // a field of lines has its name on the line of its first, however many it grows to
    for (field, input) in inputs where input is LinesField {
      let cell = grid.cell(atColumnIndex: 0, rowIndex: PushRow(field).rawValue)
      cell.yPlacement = .none
      cell.customPlacementConstraints = [cell.contentView?.firstBaselineAnchor]
        .compactMap { $0?.constraint(equalTo: input.firstBaselineAnchor) }
    }
    // a payload is edited the width of the pane
    let whole = NSRange(location: 0, length: 2), row = NSRange(location: PushRow.payload.rawValue, length: 1)
    grid.mergeCells(inHorizontalRange: whole, verticalRange: row)
    grid.cell(atColumnIndex: 0, rowIndex: row.location).xPlacement = .fill
    // notes stand close under the type they speak of; what goes and Send a step apart from the rest
    for near in [PushRow.how, .cannot] { self.row(near).topPadding = -3 }
    for apart in [PushRow.mode, .send] { self.row(apart).topPadding = 6 }
  }

  func row(_ row: PushRow) -> NSGridRow { grid.row(at: row.rawValue) }

  /// Each row that has something to say or take for the type chosen, in the mode chosen.
  func show(_ chosen: PushType?) {
    let isRaw = modes.chosen == 1, goes = chosen?.route != nil
    // a menu with nothing in it, while the device is asked, has nothing to choose
    row(.type).isHidden = type.numberOfItems == 0
    row(.how).isHidden = how.stringValue.isEmpty
    row(.cannot).isHidden = cannot.stringValue.isEmpty
    row(.token).isHidden = token.kind.numberOfItems == 0
    row(.mode).isHidden = !goes
    for field in PushField.allCases {
      row(PushRow(field)).isHidden = isRaw || !goes || chosen?.fields.contains(field) != true
    }
    row(.payload).isHidden = !isRaw || !goes
  }

  /// Where each row's parts stand in `view`, for a look at what is cut or out of line.
  func frames(in view: NSView) -> [[Any]] {
    (0..<grid.numberOfRows).filter { !grid.row(at: $0).isHidden }.flatMap { row in
      (0..<2).compactMap { column -> [Any]? in
        let part = grid.cell(atColumnIndex: column, rowIndex: row).contentView
        guard let part, part !== NSGridCell.emptyContentView else { return nil }
        let at = part.convert(part.bounds, to: view)
        let frame = [at.minX, at.minY, at.width, at.height].map { $0.rounded() }
        return [row, column] + frame + [part.isHiddenOrHasHiddenAncestor]
      }
    }
  }
}
