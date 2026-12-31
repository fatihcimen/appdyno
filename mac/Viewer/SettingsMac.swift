// Settings' This Mac: a row for each thing appdyno does for this Mac itself, run by the hub's parent.
import AppKit

private let margin = 20.0
private let wide = 540.0
@MainActor private var linkForTest: String?

@objc @implementation extension MVMacSettings {
  let view: NSView
  class var link: String? {
    get { linkForTest }
    set { linkForTest = newValue }
  }
  @nonobjc private final let column = MVPageRows([], MVPageWords)
  @nonobjc private final let rows = MVToolRows()

  override init() {
    let page = NSView(frame: NSRect(x: 0, y: 0, width: wide, height: 100))
    view = page
    super.init()
    column.translatesAutoresizingMaskIntoConstraints = false
    page.addSubview(column)
    NSLayoutConstraint.activate([
      page.widthAnchor.constraint(equalToConstant: wide),
      column.topAnchor.constraint(equalTo: page.topAnchor, constant: margin),
      column.leadingAnchor.constraint(equalTo: page.leadingAnchor, constant: margin),
      column.trailingAnchor.constraint(equalTo: page.trailingAnchor, constant: -margin),
      page.bottomAnchor.constraint(equalTo: column.bottomAnchor, constant: margin)
    ])
    rows.onRun = { _ in [:] }
    rows.onSize = { MVSettings.shared.fit() }
  }

  /// What can be done now, made as the pane comes up: while it stands, a row keeps what its run came to.
  func refresh() {
    if view.window?.isVisible == true || rows.all.contains(where: { $0.running != nil }) { return }
    MVFillPageRows(column, offers().map { rows.add($0).view }, MVPageWords)
  }

  func heard(_ run: [AnyHashable: Any]) {
    _ = rows.heard(run, on: nil)
    if view.window != nil { MVSettings.shared.fit() }
  }

  /// The app carries its own trace processor and is updated under General; a copy by npm has no command to add.
  @nonobjc private final func offers() -> [[String]] {
    if !MVInTheApp() {
      return [
        ["tools", "Get Trace Tools", "Fetch Android's trace processor now, before a trace needs it.", "", "Get"],
        ["update", "Update", "Move to the latest release, verified before anything changes.", "", "Update"]
      ]
    }
    return [
      isOnPath
        ? ["path-off", "Take off PATH", "Take this appdyno off the PATH again.", "", "Remove"]
        : ["path-on", "Add to PATH", addsPath, "", "Add"]
    ]
  }

  @nonobjc private final var addsPath: String {
    "Every terminal will find appdyno. This adds a link at /usr/local/bin/appdyno, and macOS may ask for your password."
  }

  /// The link `appdyno path` makes, to the name in this person's home that follows the app.
  @nonobjc private final var isOnPath: Bool {
    let link = linkForTest ?? "/usr/local/bin/appdyno"
    let own = NSHomeDirectory() + "/Library/Application Support/appdyno/appdyno"
    return (try? FileManager.default.destinationOfSymbolicLink(atPath: link)) == own
  }
}
