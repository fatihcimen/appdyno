// A run in lanes as it goes, under the pool that runs it: each lane's newest line beside the device it leased, then the
// run's own last lines.
import AppKit

private let nameWide = 150.0

@MainActor final class PoolLanes {
  /// A lane by the name its lines come under, or a line of the run's own by itself; and what it said last.
  private struct Lane {
    var name: String
    let who: NSTextField, said: NSTextField
  }

  let view = MVPlaceColumn([], 4)
  private var lanes: [Lane] = []
  /// What came of a line not yet whole; none before a run.
  private var partial: String?

  var lines: [String] { lanes.map { "\($0.name) \($0.said.stringValue)" } }

  func start() {
    for row in view.arrangedSubviews { row.removeFromSuperview() }
    lanes = []
    partial = ""
  }

  /// What a run printed: each whole line under the lane it came from.
  func hear(_ text: String) {
    guard let before = partial else { return }
    var lines = (before + text).components(separatedBy: "\n")
    partial = lines.popLast()
    lines.forEach(take)
  }

  /// A lane is named by its number until it says which device it leased; the lines without a lane, at the end, are the
  /// run's own: a lane's, by its number, and the host's.
  private func take(_ line: String) {
    guard let laned = line.wholeMatch(of: #/\[([^\]]+)\] +(.*)\r?/#) else {
      if line.hasPrefix("lane ") || line.hasPrefix("host load ") { say(line, by: "") }
      return
    }
    var name = String(laned.1)
    let said = String(laned.2)
    // `[lane 2] emulator-5556:` names the device a lane of the pool leased: its row goes by that name from here
    if name.hasPrefix("lane "), said.hasSuffix(":"), !said.hasPrefix("pool") {
      let device = String(said.dropLast())
      if let at = lanes.firstIndex(where: { $0.name == name }) {
        lanes[at].name = device
        lanes[at].who.stringValue = device
      }
      name = device
    }
    say(said.trimmingCharacters(in: .whitespaces), by: name)
  }

  /// A lane's newest line, beside its name; a line of the run's own stands whole.
  private func say(_ line: String, by name: String) {
    let key = name.isEmpty ? line : name
    let said = lanes.first { $0.name == key }?.said ?? add(key, isLane: !name.isEmpty)
    said.stringValue = line
    said.toolTip = line
  }

  private func add(_ name: String, isLane: Bool) -> NSTextField {
    let who = MVContentText(name, .body), said = MVContentText("", .sub)
    said.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    for words in [who, said] { words.lineBreakMode = .byTruncatingMiddle }
    who.widthAnchor.constraint(equalToConstant: nameWide).isActive = true
    let row = NSStackView(views: isLane ? [who, said] : [said])
    row.spacing = 8
    view.addArrangedSubview(row)
    lanes.append(Lane(name: name, who: who, said: said))
    return said
  }
}
