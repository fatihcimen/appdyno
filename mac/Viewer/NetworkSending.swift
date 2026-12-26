// What the editor of a request says of what it sends, and the time a paused request has left before it goes on as it
// was. That time stands still while a person types in the request: its holder is asked for the seconds they typed, in
// steps, and for what is owed as they stop, up to the longest a pause may be.
import AppKit

/// How often its holder is asked for more while a person types, in seconds: each second where little is left.
private let pauseStep = 5.0, pauseShort = 6.0

/// What the editor is open for: what a rule holds, a request of the list sent again, and a new one.
enum EditorUse {
  case paused, again, new

  /// Its title, in English; what its Send goes by; and the control the parent takes.
  struct Names { let title, send, control: String }

  var names: Names {
    switch self {
    case .paused: Names(title: "Request paused", send: "networkRelease", control: "networkRelease")
    case .again: Names(title: "Edit and Repeat", send: "networkRepeatSend", control: "networkRepeat")
    case .new: Names(title: "New Request", send: "networkNewSend", control: "networkNew")
    }
  }
}

/// How the editor stands, for what it says.
struct EditorState {
  var use = EditorUse.paused, isAnswer = false
  /// Its parts are not read yet; what it sent is not answered yet; and a person types in it.
  var isLoading = false, isWaiting = false, isTyping = false
  /// When what is paused goes on, as the parent writes a time, and the latest it may be, in ms.
  var until = "", most = 0.0
}

struct PauseTime {
  /// The seconds left; whether they stand still as a person types; and whether no more of them is given.
  var left = 0.0, isStill = false, isMost = false
  var isShort: Bool { !isStill && left < pauseShort }
}

/// Views in one line from end to end, the one that holds its room least taking what is left.
@MainActor func editorLine(_ views: [NSView]) -> NSStackView {
  let line = NSStackView(views: views)
  (line.distribution, line.spacing) = (.fill, 6)
  return line
}

final class SendingLine: NSStackView {
  /// Its holder is asked to hold it so many ms longer; and a second passed while it shows.
  var onLonger: ((Double) -> Void)?
  var onTick: (() -> Void)?
  private let mark = MVInk(symbol: "timer", color: MVQuietColor(), size: 13)
  private let words = MVWrappedText("", .callout)
  /// Since when a person types, the seconds left as they began, and those its holder was asked for since.
  private struct Typing { var since = Date(), left: Double, given = 0.0 }
  private var typing: Typing?
  private var timer: Timer?
  private let whole = ISO8601DateFormatter(), exact = ISO8601DateFormatter()

  init() {
    super.init(frame: .zero)
    exact.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    MVHoldContent(words)
    words.maximumNumberOfLines = 0
    words.setContentCompressionResistancePriority(.init(1), for: .horizontal)
    for view in [mark, words] { addArrangedSubview(view) }
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  var said: String { words.stringValue }

  /// Its words take the whole line before they go on to the next.
  override func layout() {
    super.layout()
    let wide = bounds.width - words.frame.minX
    if wide > 0, words.preferredMaxLayoutWidth != wide { words.preferredMaxLayoutWidth = wide }
  }

  /// Its time ticks from now on, while it shows.
  func start() {
    if timer != nil { return }
    timer = .scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.ticked() }
    }
  }

  private func ticked() {
    if window != nil, !isHiddenOrHasHiddenAncestor {
      onTick?()
    } else {
      timer?.invalidate()
      timer = nil
    }
  }

  func forget() { typing = nil }

  /// Whether more time may be asked for.
  func say(_ state: EditorState) -> Bool {
    let isPaused = state.use == .paused, time = isPaused ? read(state) : PauseTime()
    var says = [MVWord(Self.fromHere(state.use))]
    if isPaused {
      let goes = state.isAnswer ? "The app will receive the original response in %@ s."
        : "The original request will be sent in %@ s."
      says = [MVFormat(goes, [String(Int(time.left.rounded(.up)))])]
      if time.isStill { says.append(MVWord("The timer stops while you edit.")) }
      if time.isMost { says.append(MVWord("A request is paused for 10 minutes at most") + ".") }
    }
    if state.isLoading { says.append(MVWord("Loading content…")) }
    let all = state.isWaiting ? MVWord("Sending…") : says.joined(separator: " ")
    if words.stringValue != all {
      words.stringValue = all
      let rests = !isPaused ? "desktopcomputer" : time.isStill ? "pause.circle" : "timer"
      let isShort = isPaused && time.isShort
      mark.paint(state.isWaiting ? "paperplane.fill" : rests, color: isShort ? MVMarkAmber() : MVQuietColor())
    }
    return !time.isMost
  }

  private static func fromHere(_ use: EditorUse) -> String {
    use == .new ? "This Mac sends it, without the app's session and cookies."
      : "This Mac sends it, so its session and cookies may not be the device's."
  }

  private func read(_ state: EditorState) -> PauseTime {
    let end = exact.date(from: state.until) ?? whole.date(from: state.until)
    let left = max(0, end?.timeIntervalSinceNow ?? 0)
    // held as long as a pause can be: no more is given, and its time runs whatever a person does
    let isMost = state.most > 0 && (end?.timeIntervalSince1970 ?? 0) * 1000 >= state.most - 500
    let isTyping = state.isTyping && !isMost && left > 0
    if typing == nil, !isTyping { return PauseTime(left: left, isMost: isMost) }
    let began = typing ?? Typing(left: left)
    typing = began
    let owed = floor(-began.since.timeIntervalSinceNow - began.given + 0.1)
    if owed >= (!isTyping || left < pauseShort ? 1 : pauseStep) {
      typing?.given += owed
      onLonger?(owed * 1000)
    }
    if isTyping { return PauseTime(left: began.left, isStill: true, isMost: isMost) }
    typing = nil
    return PauseTime(left: left, isMost: isMost)
  }
}
