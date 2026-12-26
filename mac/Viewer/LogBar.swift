// What works on the log, over its card: the search, the pane's width, with how many times it found its words at its
// end, or a spinner while a long log is searched; and under it the level, and what holds, copies and clears what shows.
import AppKit

/// What the bar's controls do to the log, which is the pane's.
@objc @MainActor protocol LogActs {
  func searched()
  func levelChosen()
  func pauseOrResume()
  func copyLines()
  func clear()
}

final class LogBar: NSView {
  let search = MVPaneFilter("logSearch", "Search the log", NSNull(), #selector(LogActs.searched))
  let level = NSPopUpButton(), found = MVPaneNote(""), searching = NSProgressIndicator()
  // symbols on the line of what the pane follows, as a Mac's own log windows have them: the log keeps the room
  let pause = MVSymbolButton(
    named: "logPause", symbol: "pause.fill", size: 13, label: "Pause", target: NSNull(),
    action: #selector(LogActs.pauseOrResume))
  let copies = MVSymbolButton(
    named: "logCopy", symbol: "doc.on.doc", size: 13, label: "Copy", target: NSNull(),
    action: #selector(LogActs.copyLines))
  private let clear = MVSymbolButton(
    named: "logClear", symbol: "trash", size: 13, label: "Clear View", target: NSNull(),
    action: #selector(LogActs.clear))
  let buttons: NSStackView
  /// The count, or the spinner in its place: a stack, which takes no room for the one hidden.
  private let end: NSStackView
  /// The search the pane's width, or beside what stands at its end: a hidden count keeps its width, and held the search
  /// 63 points short.
  private lazy var toEnd = search.trailingAnchor.constraint(equalTo: trailingAnchor)
  private lazy var beside = search.trailingAnchor.constraint(equalTo: end.leadingAnchor, constant: -6)

  init() {
    buttons = NSStackView(views: [pause, copies, clear])
    end = NSStackView(views: [searching, found])
    super.init(frame: .zero)
    clear.toolTip = MVWord("Empties this view: the device keeps its log")
    buttons.spacing = 10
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
    layOut()
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func act(on log: any LogActs) { for control in [search, level, pause, copies, clear] { control.target = log } }

  /// The search the pane's width, then the level and what acts on the log on one line: at the Inspector's width the
  /// three on one line left the search too narrow for its own word. A view of its own, as the card is, not a stack: a
  /// stack hidden and shown again in the column came back at times at its least width, against the column's end.
  private func layOut() {
    for part in [search, end, level, buttons] {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
    }
    NSLayoutConstraint.activate([
      search.topAnchor.constraint(equalTo: topAnchor),
      search.leadingAnchor.constraint(equalTo: leadingAnchor),
      // how many it found, at the search's end, as a Mac's Find bar counts them
      end.centerYAnchor.constraint(equalTo: search.centerYAnchor),
      end.trailingAnchor.constraint(equalTo: trailingAnchor),
      level.topAnchor.constraint(equalTo: search.bottomAnchor, constant: 8),
      level.leadingAnchor.constraint(equalTo: leadingAnchor),
      level.bottomAnchor.constraint(equalTo: bottomAnchor),
      buttons.centerYAnchor.constraint(equalTo: level.centerYAnchor),
      buttons.trailingAnchor.constraint(equalTo: trailingAnchor),
      buttons.leadingAnchor.constraint(greaterThanOrEqualTo: level.trailingAnchor, constant: 8),
      toEnd
    ])
  }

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
    place()
  }

  /// A long log's making past a hitch: a spinner at the search's end, where its count stood.
  func spin(_ spins: Bool) {
    searching.isHidden = !spins
    if spins {
      found.isHidden = true
      searching.startAnimation(nil)
    } else { searching.stopAnimation(nil) }
    place()
  }

  private func place() {
    let isBeside = !found.isHidden || !searching.isHidden
    if beside.isActive == isBeside { return }
    (toEnd.isActive, beside.isActive) = (false, false)
    (isBeside ? beside : toEnd).isActive = true
  }
}
