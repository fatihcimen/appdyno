// The line over the list of the Network window while no capture runs. A capture that stopped takes nothing of a
// person's with it: the line says that it stopped, that their rules and their speed stand for the next one, and has the
// one button that takes them off.
import AppKit

/// Its ground stands in from the edges as the list's own bar does, and its words in from the ground's.
private let margin = 14.0, side = 12.0, tall = 8.0, gap = 8.0, markWide = 16.0

/// What the line says of what it was given: what stopped, in strong words, what is left of it, and the button's words.
@MainActor private struct KeptWords {
  var lead = "", rest = "", button: String?

  init(_ line: MVNetworkKept) {
    let rules = Int(line.rules)
    var parts: [String] = []
    if rules > 0 {
      parts.append(MVFormat(rules == 1 ? "%@ rule" : "%@ rules", [MVCount(line.rules)]))
    } else if line.choices {
      parts.append(MVWord("The setting for failed requests"))
    }
    if let speed = line.speed { parts.append(speed) }
    let kept = parts.count == 2 ? MVFormat("%@ and %@", parts) : parts.first ?? ""
    let isOne = parts.count == 1 && rules < 2
    if line.stopped { lead = Self.end(line) }
    if parts.isEmpty {
      guard line.stopped else { return }
      rest = MVWord(
        line.whole
          ? "You can still read, compare, copy and save its requests." : "You can still search its requests.")
      return
    }
    // with a capture named before it, the next one is one of two
    let words =
      line.stopped
      ? isOne ? "%@ is kept for the next one." : "%@ are kept for the next one."
      : isOne ? "%@ is kept for the next capture." : "%@ are kept for the next capture."
    rest = MVFormat(words, [kept])
    button = MVWord(
      parts.count == 2
        ? "Remove Both"
        : line.speed != nil
          ? "Full Speed" : rules == 0 ? "Remove Setting" : rules == 1 ? "Remove Rule" : "Remove Rules")
  }

  /// That it stopped, by whom where that was not this window, and what went with it.
  private static func end(_ line: MVNetworkKept) -> String {
    guard let name = line.stoppedBy else {
      return MVWord(line.lost ? "Capture stopped, and its bodies were not kept." : "Capture stopped.")
    }
    // a command line gives itself no name of its own
    let who = name == "cli" ? MVWord("The command line") : name
    return MVFormat(
      line.lost ? "%@ stopped this capture, and its bodies were not kept." : "%@ stopped this capture.", [who])
  }
}

@objc @implementation extension MVNetworkKept {
  var onDrop: (([AnyHashable: Any]) -> Void)?
  var stopped = false
  var lost = false
  var whole = false
  var stoppedBy: String?
  var rules: UInt = 0
  var choices = false
  var speed: String?
  private var line = ""
  var said: String { isHidden ? "" : line }
  private let mark = NSImageView()
  private let words = MVPaneNote("")
  private let drop = MVPlaceButton("", "networkDrop", NSNull(), #selector(dropKept))

  override init(frame: NSRect) {
    super.init(frame: frame)
    identifier = .init("networkStopped")
    isHidden = true
    words.maximumNumberOfLines = 0
    MVHoldContent(words)
    // as many lines as the room beside its button makes of it, and never what makes the window wider
    MVWrapsAtItsWidth(words, 900)
    words.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    words.setContentHuggingPriority(.init(1), for: .horizontal)
    drop.target = self
    drop.setContentHuggingPriority(.required, for: .horizontal)
    drop.setContentCompressionResistancePriority(.required, for: .horizontal)
    mark.setContentHuggingPriority(.required, for: .horizontal)
    mark.widthAnchor.constraint(equalToConstant: markWide).isActive = true
    MVUnheard(mark)
    let row = NSStackView(views: [mark, words, drop])
    row.spacing = gap
    row.setHuggingPriority(.init(1), for: .horizontal)
    MVInsetIn(self, MVCardInset(row, tall, side), NSEdgeInsets(top: margin, left: margin, bottom: 0, right: margin))
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  func tell() {
    let now = KeptWords(self)
    let all = [now.lead, now.rest].filter { !$0.isEmpty }.joined(separator: " ")
    isHidden = all.isEmpty
    guard all != line else { return }
    line = all
    guard !all.isEmpty else { return }
    let whole = NSMutableAttributedString(
      string: all, attributes: [.font: NSFont.systemFont(ofSize: 12), .foregroundColor: MVQuietColor()])
    whole.addAttributes(
      [.font: NSFont.systemFont(ofSize: 12, weight: .semibold), .foregroundColor: MVInkColor()],
      range: NSRange(location: 0, length: (now.lead as NSString).length))
    words.attributedStringValue = whole
    drop.isHidden = now.button == nil
    drop.title = now.button ?? ""
    let looks =
      lost
      ? ("exclamationmark.triangle", MVMarkAmber())
      : (stopped ? "stop.circle" : "arrow.triangle.turn.up.right.diamond", MVQuietColor())
    mark.image = MVSymbol(looks.0, looks.1, 13, .medium)
    // told while no one sees the window, it is read there as it opens
    if window?.isVisible == true { MVAnnounce(all) }
  }

  private func dropKept() {
    var control: [AnyHashable: Any] = ["op": "control", "name": "networkDrop"]
    if rules > 0 || choices { control["rules"] = true }
    if speed != nil { control["throttle"] = true }
    onDrop?(control)
  }
}
