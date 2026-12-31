// What works on the log, each where the Inspector's column has its kind: the search and the level over it, how many
// times the search found its words and Pause on the line of state, and Clear and Copy at the foot.
import AppKit

/// What the bar's controls do to the log, which is the pane's.
@objc @MainActor protocol LogActs {
  func searched()
  func levelChosen()
  func pauseOrResume()
  func copyLines()
  func clear()
}

/// A choice as wide as what is chosen, not as the longest it offers: beside a filter that takes the rest of the row.
final class ChosenChoice: NSPopUpButton {
  private static var sizes: [String: NSSize] = [:]

  override var intrinsicContentSize: NSSize {
    let said = titleOfSelectedItem ?? ""
    if let kept = Self.sizes[said] { return kept }
    let alone = NSPopUpButton()
    alone.addItem(withTitle: said)
    let size = alone.intrinsicContentSize
    Self.sizes[said] = size
    return size
  }
}

@MainActor final class LogBar {
  let search = MVPaneFilter("logSearch", "Search the log", NSNull(), #selector(LogActs.searched))
  let level: NSPopUpButton = ChosenChoice(), found = MVPaneNote(""), searching = NSProgressIndicator()
  let pause = MVSymbolButton(
    named: "logPause", symbol: "pause.fill", size: 13, label: "Pause", target: NSNull(),
    action: #selector(LogActs.pauseOrResume))
  let copies = MVPlaceButton("Copy All", "logCopy", NSNull(), #selector(LogActs.copyLines))
  let clear = MVPlaceButton("Clear View", "logClear", NSNull(), #selector(LogActs.clear))

  init() {
    clear.toolTip = MVWord("Empties this view: the device keeps its log")
    for one in LogLevel.allCases { level.addItem(withTitle: MVWord(one.title)) }
    level.selectItem(at: LogLevel.allCases.firstIndex(of: .info) ?? 0)
    level.identifier = .init("logLevel")
    level.toolTip = MVWord("Lowest level shown")
    level.setAccessibilityLabel(level.toolTip)
    level.action = #selector(LogActs.levelChosen)
    level.setContentHuggingPriority(.required, for: .horizontal)
    found.identifier = .init("logFound")
    found.isHidden = true
    found.setContentCompressionResistancePriority(.required, for: .horizontal)
    searching.style = .spinning
    searching.controlSize = .small
    searching.isHidden = true
    searching.identifier = .init("logSearching")
    searching.toolTip = MVWord("Searching the log")
    searching.setAccessibilityLabel(searching.toolTip)
  }

  func act(on log: any LogActs) { for control in [search, level, pause, copies, clear] { control.target = log } }

  var lowest: LogLevel { LogLevel.allCases.dropFirst(level.indexOfSelectedItem).first ?? .verbose }

  /// How many times what is sought stands in the lines kept; none, and nothing is counted.
  func count(_ hits: Int?) {
    found.isHidden = hits == nil
    let many = hits ?? 0
    found.stringValue = switch many {
    case ...0: MVWord("No matches")
    case 1: MVWord("1 match")
    default: MVFormat("%@ matches", [MVCount(UInt(many))])
    }
  }

  /// A long log's making past a hitch: a spinner where the count stood.
  func spin(_ spins: Bool) {
    searching.isHidden = !spins
    if spins {
      found.isHidden = true
      searching.startAnimation(nil)
    } else { searching.stopAnimation(nil) }
  }
}
