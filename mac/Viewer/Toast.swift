// The one toast of a window: where it stands, how long, and what holds it. Its clock is one timer that fires once, at
// its end, and none while the pointer rests on it; its place is a few constraints, made again only as a banner comes.
import AppKit

/// How long a result stands, unless the pointer rests on it: long enough to be read twice, and gone before it is in the
/// way.
private let stands = 7.0
/// What it stands at least once the pointer leaves it: a person who read it and looked away has time to look back.
private let afterPointer = 3.0
private let gap = 10.0, side = 16.0, widest = 440.0, between = 10.0
private let fadeSeconds = 0.2, dropSeconds = 0.35, dropFrom = 8.0

/// Where a window's toast stands: the view of its content where it is split, as the hub's room and a device's own
/// window are, past a sidebar and short of an Inspector; else its one view, as the Network window's.
@MainActor private func host(of window: NSWindow) -> NSView? {
  let split = window.contentViewController as? NSSplitViewController
  let content = split?.splitViewItems.first { $0.behavior == .default }
  return content.map(\.viewController.view) ?? window.contentView
}

/// The banners that stand in `view` now, a few levels down: the hub's note is the room's own, and a device's banner
/// stands in its stage, inside its root.
@MainActor private func banners(in view: NSView, depth: Int) -> [NSView] {
  view.subviews.filter { !$0.isHidden && !($0 is MVToastView) }.flatMap { child in
    if child.identifier?.rawValue == MVBannerName { return [child] }
    return depth > 1 ? banners(in: child, depth: depth - 1) : []
  }
}

@objc @implementation extension MVToastView {
  var words: String { said }
  var action: NSButton? { act }
  var wait: MVWaitView? { waiting }
  var ends: Date? {
    get { due as Date? }
    set {
      due = newValue as NSDate?
      arm()
    }
  }
  var held: Bool { isHeld }
  var gone: Bool { isGone }

  private final var said = ""
  private final var act: NSButton?, waiting: MVWaitView?
  private final var onAct: (() -> Void)?
  /// When it goes, held as an object: a class Objective-C knows takes no `Date` of Swift's in its own storage.
  private final var due: NSDate?
  private final var isHeld = false, isGone = false
  private final var timer: Timer?
  /// What was left of its time as the pointer came onto it.
  private final var rest = 0.0
  private final var placed: [NSLayoutConstraint] = []

  override init(frame: NSRect) {
    super.init(frame: frame)
    identifier = .init("toast")
    translatesAutoresizingMaskIntoConstraints = false
    wantsLayer = true
    setAccessibilityElement(true)
    setAccessibilityRole(.group)
    // always, as these windows are seldom the key one: the pointer on it holds it wherever the keyboard is
    let options: NSTrackingArea.Options = [.mouseEnteredAndExited, .activeAlways, .inVisibleRect]
    addTrackingArea(NSTrackingArea(rect: .zero, options: options, owner: self))
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  @nonobjc fileprivate convenience init(_ words: String, action title: String?, act: (() -> Void)?, waits: Bool) {
    self.init(frame: .zero)
    (said, onAct) = (words, act)
    if waits { waiting = MVNewWait(.body, widest) }
    waiting?.words = words
    self.act = title.map { MVPlaceButton($0, "toastAction", self, #selector(acted)) }
    // a click on it leaves the keyboard where it was, with the device or the pane a person types in
    self.act?.refusesFirstResponder = true
    let line = NSStackView(views: [waiting ?? field(), self.act].compactMap { $0 })
    line.spacing = between
    line.alignment = .centerY
    MVPinEdges(MVNote(line), self)
    setAccessibilityLabel(words)
  }

  /// Its words: its caller said them in the Mac's language, a file's or an app's name in them as it is.
  private final func field() -> NSView {
    let field = MVWrappedText("", .body)
    field.maximumNumberOfLines = 0
    MVHoldContent(field)
    MVWrapsAtItsWidth(field, widest)
    field.stringValue = words
    return field
  }

  func stand() {
    guard let host = superview else { return }
    NSLayoutConstraint.deactivate(placed)
    let safe = host.safeAreaLayoutGuide
    // as high as it may stand: under the toolbar, and below each banner; a banner that goes takes its constraint with
    // it, and the toast rises to the toolbar again
    let high = topAnchor.constraint(equalTo: safe.topAnchor, constant: gap)
    high.priority = .defaultLow
    placed = [
      high, topAnchor.constraint(greaterThanOrEqualTo: safe.topAnchor, constant: gap),
      centerXAnchor.constraint(equalTo: safe.centerXAnchor),
      widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -2 * side)
    ]
    placed += banners(in: host, depth: 3).map {
      topAnchor.constraint(greaterThanOrEqualTo: $0.bottomAnchor, constant: gap)
    }
    NSLayoutConstraint.activate(placed)
  }

  /// In where it stands, as a new view arrives: a fade, and a short drop from under the toolbar for a person who has
  /// not asked for less motion. Spoken once.
  fileprivate final func arrive() {
    stand()
    if let layer {
      MVFade(layer, 0, 1, fadeSeconds)
      if MVMoves() {
        let drop = MVSpring("transform.translation.y", dropSeconds, 0)
        (drop.fromValue, drop.toValue) = (dropFrom, 0)
        layer.add(drop, forKey: "drop")
      }
    }
    MVAnnounce(words)
  }

  /// Its one timer, at its end: none while the pointer holds it, none for a wait, none once gone.
  private final func arm() {
    timer?.invalidate()
    timer = nil
    guard let ends, !isHeld, !isGone else { return }
    let end = Timer(timeInterval: max(ends.timeIntervalSinceNow, 0), repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.leave() }
    }
    end.tolerance = 0.2
    RunLoop.main.add(end, forMode: .common)
    timer = end
  }

  override open func mouseEntered(with _: NSEvent) {
    if isHeld { return }
    isHeld = true
    rest = ends.map { max($0.timeIntervalSinceNow, 0) } ?? 0
    arm()
  }

  override open func mouseExited(with _: NSEvent) {
    if !isHeld { return }
    isHeld = false
    if ends != nil { ends = Date(timeIntervalSinceNow: max(rest, afterPointer)) }
  }

  func leave() {
    if isGone { return }
    isGone = true
    timer?.invalidate()
    timer = nil
    guard MVMoves(), window != nil, let layer else {
      removeFromSuperview()
      return
    }
    MVFade(layer, 1, 0, fadeSeconds)
    DispatchQueue.main.asyncAfter(deadline: .now() + fadeSeconds) { self.removeFromSuperview() }
  }

  /// What it names, done: it has said what it had to, and goes.
  private func acted() {
    leave()
    onAct?()
  }
}

/// The toast the window shows now.
@_cdecl("MVToastOf") @MainActor func toast(of window: NSWindow?) -> MVToastView? {
  let views = window.flatMap(host(of:))?.subviews ?? []
  return views.reversed().lazy.compactMap { $0 as? MVToastView }.first { !$0.gone }
}

/// In its window's host, in place of the toast there: none where the window has none.
@MainActor private func show(_ made: MVToastView, in window: NSWindow?) -> MVToastView? {
  guard let window, let host = host(of: window) else { return nil }
  toast(of: window)?.leave()
  host.addSubview(made)
  made.arrive()
  return made
}

@_cdecl("MVToast") @MainActor
func toast(_ window: NSWindow?, _ words: NSString, _ action: NSString?, _ act: (() -> Void)?) -> MVToastView? {
  let shown = show(MVToastView(words as String, action: action as String?, act: act, waits: false), in: window)
  shown?.ends = Date(timeIntervalSinceNow: stands)
  return shown
}

@_cdecl("MVToastSaved") @MainActor
func toastSaved(_ window: NSWindow?, _ words: NSString, _ file: NSString) -> MVToastView? {
  let path = file as String
  // a HAR, a flow or a report saved is a file File › Open… opens: the hub's tip of it may come
  if ["har", "flow", "html"].contains(file.pathExtension.lowercased()) { MVFirstRunMeet("madeFile") }
  let shown = toast(window, words, "Show in Finder") {
    // a window kept behind for a test only notes it: nothing opens on the Mac of the person it runs on
    if MVPlaceIsBehind() { return MVOpenOutside(path) }
    NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)])
  }
  shown?.action?.toolTip = MVWord("Show in Finder") + "\n" + file.abbreviatingWithTildeInPath
  return shown
}

@_cdecl("MVToastWaiting") @MainActor
func toastWaiting(_ window: NSWindow?, _ words: NSString, _ name: NSString) -> MVToastView? {
  let made = MVToastView(words as String, action: nil, act: nil, waits: true)
  made.identifier = .init(name as String)
  // its time from now: past 3 s it says how long it has waited
  made.wait?.since = Date()
  return show(made, in: window)
}
