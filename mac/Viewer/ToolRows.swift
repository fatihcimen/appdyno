// A command a row, by the command's name: what a press asks of the parent, and what comes of it.
import AppKit

@objc @implementation extension MVToolRows {
  var onRun: ((MVToolRow) -> [AnyHashable: Any]?)?
  var onSize: (() -> Void)?
  var all: [MVToolRow] { Array(rows.values) }
  @nonobjc private final var rows: [String: MVToolRow] = [:]

  func add(_ about: [String]) -> MVToolRow {
    let row = MVToolRow(about: about, owner: self, run: #selector(pressed), open: #selector(opened))
    row.onSize = { [weak self] in self?.onSize?() }
    rows[row.name] = row
    return row
  }

  func rowNamed(_ name: String) -> MVToolRow? { rows[name] ?? rows[name + "-preview"] }

  func heard(_ run: [AnyHashable: Any], on device: String?) -> MVToolRow? {
    guard let row = rowNamed(run["name"] as? String ?? "") else { return nil }
    if run["started"] != nil { row.began(run, device: device) }
    if let text = run["text"] as? String { row.heardText(text) }
    if let line = run["line"] as? String { row.heardText(line + "\n") }
    guard run["code"] != nil else { return nil }
    row.ended(run)
    if let file = row.file { MVRecentFiles.opened(file) }
    return row
  }

  @nonobjc private final func row(of sender: NSButton) -> MVToolRow? {
    rowNamed(String((sender.identifier?.rawValue ?? "").drop { $0 != ":" }.dropFirst()))
  }

  private func pressed(_ sender: NSButton) {
    guard let row = row(of: sender) else { return }
    if let running = row.running {
      MVAskClients("run", ["name": running, "stop": true])
    } else if let asked = onRun?(row) {
      MVAskClients("run", ["name": row.name].merging(asked) { $1 })
    }
  }

  private func opened(_ sender: NSButton) {
    if let file = row(of: sender)?.file { MVOpenPage(file) }
  }
}
