// The page of the sidebar's Network, where no device stands in the room to open the window of.
import AppKit

private let markSize = 16.0

@objc @implementation extension MVNetworkPlace {
  var onRow: ((String) -> Void)?
  private final let devices = MVPageRows([], cardWords)
  /// What the rows said as they were made: the list comes again every few seconds, and says the same nearly always.
  @nonobjc private final var made: [String] = []

  init(opener: Any) {
    super.init(frame: .zero)
    let head = MVPageHead("Network", "See what an app sends and receives, and answer, delay or change it.")
    let words = MVPlaceColumn(
      [MVText("A HAR file or a test's report", .strong), quietParagraph("Opens what was saved before.")], 1)
    let open = MVPlaceButton("Open HAR or Report…", "networkFile", opener, NSSelectorFromString("openDocument:"))
    let file = rowsCard([cardRow(MVInk(symbol: "doc", color: MVQuietColor(), size: markSize), words, open)])
    let column = MVPlaceColumn(
      [head, MVPageSection("Devices", [MVCard(devices, 0)]), MVPageSection("File", [file])], MVPageApart)
    let page = MVPlacePage(column)
    page.frame = bounds
    page.autoresizingMask = [.width, .height]
    addSubview(page)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func listDevices(_ rows: [MVRow]) {
    let says = rows.map { [$0.key ?? "", $0.title, $0.detail, $0.button ?? ""].joined(separator: "\n") }
    if says == made { return }
    made = says
    MVFillPageRows(devices, rows.map(row), cardWords)
  }

  @nonobjc private final func row(_ row: MVRow) -> NSView {
    let name = MVContentText(row.title, row.detail.isEmpty ? .body : .strong), about = MVContentText(row.detail, .note)
    about.lineBreakMode = .byTruncatingTail
    about.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    let button = MVPlaceButton(
      row.button ?? "Open", "network:" + (row.key ?? ""), self, #selector(rowPressed))
    // each row's says the same: with its device's name to VoiceOver
    button.setAccessibilityLabel("\(button.title), \(row.title)")
    let mark = MVInk(symbol: row.symbol ?? "iphone", color: row.tint ?? MVQuietColor(), size: markSize)
    let words = row.detail.isEmpty ? name : MVPlaceColumn([name, about], 1)
    return cardRow(mark, words, button)
  }

  private func rowPressed(_ sender: NSButton) {
    onRow?(String((sender.identifier?.rawValue ?? "").dropFirst("network:".count)))
  }
}
