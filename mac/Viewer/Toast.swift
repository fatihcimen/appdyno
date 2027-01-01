// The one toast of a window: where it stands, how long, and what holds it. Its clock is one timer that fires once, at
// its end, and none while the pointer rests on it; its place is a few constraints, made again as what it must not lie
// on comes or goes.
import AppKit

/// How long a result stands, unless the pointer rests on it: long enough to be read twice, and gone before it is in the
/// way.
private let stands = 7.0
/// What it stands at least once the pointer leaves it: a person who read it and looked away has time to look back.
private let afterPointer = 3.0
private let gap = 12.0, side = 16.0, widest = 440.0, between = 8.0, inset = 12.0
/// Under the toolbar: near enough to it that a device's status bar is all it lies on.
private let underBar = 6.0
private let fadeSeconds = 0.2, riseSeconds = 0.18, riseFrom = 8.0

private enum ToastPlace { case column, foot, strip, banner }

/// Laid in a column, or in what stands at a foot, to find it by, and to hear of it as it comes and goes: what a toast
/// stands on may go while it stands, as a form closes, and what it must not lie on may come, as one opens.
@MainActor private final class ToastMark: NSView {
  static let all = NSHashTable<ToastMark>.weakObjects()
  let place: ToastPlace, edge: Double

  init(_ place: ToastPlace, edge: Double = 0, in view: NSView) {
    (self.place, self.edge) = (place, edge)
    super.init(frame: .zero)
    setAccessibilityElement(false)
    Self.all.add(self)
    view.addSubview(self)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  var shows: Bool { window != nil && !isHiddenOrHasHiddenAncestor && superview?.bounds.isEmpty == false }

  override func hitTest(_: NSPoint) -> NSView? { nil }
  override func viewDidHide() { moved() }
  override func viewDidUnhide() { moved() }
  override func viewDidMoveToWindow() { moved() }

  /// In a pass of its own: what shows it now has not been laid out yet.
  private func moved() {
    guard let shown = toast(of: window) else { return }
    DispatchQueue.main.async { shown.stand() }
  }
}

@_cdecl("MVToastColumn") @MainActor func toastColumn(_ column: NSView, _ edge: CGFloat) {
  _ = ToastMark(.column, edge: edge, in: column)
}

@_cdecl("MVToastAbove") @MainActor func toastAbove(_ foot: NSView) {
  _ = ToastMark(.foot, in: foot)
}

@_cdecl("MVToastClear") @MainActor func toastClear(_ strip: NSView) {
  _ = ToastMark(.strip, in: strip)
}

@_cdecl("MVToastBelow") @MainActor func toastBelow(_ banner: NSView) {
  _ = ToastMark(.banner, in: banner)
}

/// Its one button. A click leaves the keyboard where it was, with the device or the pane a person types in; Tab brings
/// it here, which holds the toast as the pointer on it does.
private final class ToastAct: MVAccentButton {
  var onKeyboard: ((Bool) -> Void)?

  override var acceptsFirstResponder: Bool { isKeyStepping && super.acceptsFirstResponder }
  override func becomeFirstResponder() -> Bool {
    let took = super.becomeFirstResponder()
    if took { onKeyboard?(true) }
    return took
  }

  override func resignFirstResponder() -> Bool {
    let left = super.resignFirstResponder()
    if left { onKeyboard?(false) }
    return left
  }
}

@MainActor private func toastAct(_ title: String, _ target: MVToastView, _ act: Selector) -> ToastAct? {
  let button = MVMadeButton(ToastAct.self, MVWord(title), target, act) as? ToastAct
  button?.identifier = .init("toastAction")
  button?.isBordered = false
  button?.quiet = true
  button?.setContentHuggingPriority(.required, for: .horizontal)
  button?.setContentCompressionResistancePriority(.required, for: .horizontal)
  button?.onKeyboard = { [weak target] holds in target?.hold(holds) }
  return button
}

/// The window of what a toast is said at: a view's, or itself.
@MainActor func toastWindow(_ at: NSResponder?) -> NSWindow? {
  at as? NSWindow ?? (at as? NSView)?.window
}

/// The view of a window's content where it is split, as the hub's room and a device's own window are, past a sidebar
/// and short of an Inspector; else its one view, as the Network window's.
@MainActor private func host(of window: NSWindow) -> NSView? {
  let split = window.contentViewController as? NSSplitViewController
  let content = split?.splitViewItems.first { $0.behavior == .default }
  return content.map(\.viewController.view) ?? window.contentView
}

/// The mark of the column a view is in.
@MainActor private func columnMark(over view: NSView?) -> ToastMark? {
  var at = view
  while let here = at {
    let marks = here.subviews.lazy.compactMap { $0 as? ToastMark }
    if let mark = marks.first(where: { $0.place == .column }) { return mark }
    at = here.superview
  }
  return nil
}

/// Words with a file's whole path in them, which nobody reads in a line that passes: the file by its name, and the path
/// for the pointer. An address of a server's has slashes too: a file is one by its ending.
private func named(_ words: String) -> (words: String, path: String?) {
  let folders = #"(?<![\w.~])~?/([^/\s:;\x22][^/\n:;\x22]*/)+"#, file = #"[^/\s:;\x22]*\.\w{1,8}\b"#
  guard let path = words.range(of: folders + file, options: .regularExpression) else { return (words, nil) }
  let whole = String(words[path])
  return (words.replacingCharacters(in: path, with: (whole as NSString).lastPathComponent), whole)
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
  /// What a person who hears it is told past its words: the key that does what its button does.
  @nonobjc fileprivate final var taught = ""
  /// What had the keyboard before it came, which has it again as the button that took it goes.
  @nonobjc private final weak var before: NSResponder?
  /// The column it was done in, while that is there.
  @nonobjc private final weak var column: ToastMark?
  private final var act: NSButton?, waiting: MVWaitView?
  private final var onAct: (() -> Void)?
  /// When it goes, held as an object: a class Objective-C knows takes no `Date` of Swift's in its own storage.
  private final var due: NSDate?
  private final var isHeld = false, isGone = false
  /// It came at the top, as a strip stood at the foot. Told once: as the strip goes, or comes later, it would cross the
  /// whole window under a person's eyes.
  private final var isHigh = false, isPlaced = false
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
    let (words, path) = named(words)
    (said, toolTip, onAct) = (words, path.map { ($0 as NSString).abbreviatingWithTildeInPath }, act)
    if waits { waiting = MVNewWait(.body, widest) }
    waiting?.words = words
    self.act = title.flatMap { toastAct($0, self, #selector(acted)) }
    let line = NSStackView(views: [waiting ?? field(), self.act].compactMap { $0 })
    line.spacing = between
    line.alignment = .centerY
    // the strip's own card: on the plate of a page's note it was 1.04:1 on the stage in light, right over that strip
    let card = FloatCard("toastCard")
    _ = MVInsetIn(card, line, NSEdgeInsets(top: inset, left: inset, bottom: inset, right: inset))
    MVPinEdges(card, self)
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
    guard let host = superview, !isGone else { return }
    NSLayoutConstraint.deactivate(placed)
    let mark = column.flatMap { $0.shows ? $0 : nil }, edge = mark?.edge ?? side
    // over a column that went, the foot of what holds it
    let ground = mark?.superview ?? host, safe = ground.safeAreaLayoutGuide
    // over the highest of what stands at that foot, as that is laid out now. Tied to one, and asking for nothing: a
    // wish to stand low pressed what it stood on down, which sprang back under a person's pointer as the toast went
    ground.layoutSubtreeIfNeeded()
    let marks = ToastMark.all.allObjects.filter { $0.place != .column && $0.shows && $0.isDescendant(of: ground) }
    let has = { (place: ToastPlace) in marks.contains { $0.place == place } }
    isHigh = (isPlaced ? isHigh : has(.strip)) && !has(.banner)
    isPlaced = true
    let top = { (view: NSView) in view.convert(view.bounds, to: nil).maxY }
    let under = marks.filter { $0.place != .banner }.compactMap(\.superview).max { top($0) < top($1) }
    let over = under.map { bottomAnchor.constraint(equalTo: $0.topAnchor, constant: -gap) }
    placed = [
      isHigh ? topAnchor.constraint(equalTo: safe.topAnchor, constant: underBar)
        : over ?? bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -edge),
      centerXAnchor.constraint(equalTo: safe.centerXAnchor),
      widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -2 * edge)
    ]
    NSLayoutConstraint.activate(placed)
  }

  /// In `window`, in the column of the view it was done in, in place of the toast there.
  fileprivate final func show(at: NSResponder?) -> Self? {
    guard let window = toastWindow(at), let content = host(of: window) else { return nil }
    toast(of: window)?.leave()
    // a field's words are typed in an editor its window lends it: the field is what has the keyboard
    let typing = (window.firstResponder as? NSText).flatMap { $0.isFieldEditor ? $0.delegate as? NSResponder : nil }
    before = typing ?? window.firstResponder
    column = columnMark(over: at as? NSView)
    // an Inspector is no part of the content: its column holds its own
    let ground = column?.superview
    (ground.map { $0.isDescendant(of: content) ? content : $0 } ?? content).addSubview(self)
    toasts.add(self)
    arrive()
    return self
  }

  /// In where it stands, as a new view arrives: a fade, and a short way from the edge it stands at for a person who has
  /// not asked for less motion. Spoken once.
  fileprivate final func arrive() {
    stand()
    if let layer {
      MVFade(layer, 0, 1, fadeSeconds)
      if MVMoves() {
        let rise = MVSpring("transform.translation.y", riseSeconds, 0)
        (rise.fromValue, rise.toValue) = (isHigh ? riseFrom : -riseFrom, 0)
        layer.add(rise, forKey: "rise")
      }
    }
    let ends = words.hasSuffix(".") || words.hasSuffix("…")
    MVAnnounce(taught.isEmpty ? words : words + (ends ? " " : ". ") + taught)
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

  override open func mouseEntered(with _: NSEvent) { hold(true) }
  override open func mouseExited(with _: NSEvent) { if !hasKeyboard { hold(false) } }

  @nonobjc private final var hasKeyboard: Bool { act.map { $0 === window?.firstResponder } ?? false }

  /// For as long as the pointer rests on it or its button has the keyboard, and a few seconds past that.
  @nonobjc fileprivate final func hold(_ holds: Bool) {
    if isHeld == holds || isGone { return }
    isHeld = holds
    if holds {
      rest = ends.map { max($0.timeIntervalSinceNow, 0) } ?? 0
      arm()
    } else if ends != nil {
      ends = Date(timeIntervalSinceNow: max(rest, afterPointer))
    }
  }

  func leave() {
    if isGone { return }
    isGone = true
    if hasKeyboard { window?.makeFirstResponder(before) }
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

/// Every toast that stands, to find a window's by, whichever column it is in.
@MainActor private let toasts = NSHashTable<MVToastView>.weakObjects()

/// The toast the window shows now.
@_cdecl("MVToastOf") @MainActor func toast(of window: NSWindow?) -> MVToastView? {
  toasts.allObjects.first { !$0.gone && $0.superview != nil && $0.window === window }
}

@_cdecl("MVToast") @MainActor
func toast(_ at: NSResponder?, _ words: NSString, _ action: NSString?, _ act: (() -> Void)?) -> MVToastView? {
  toast(at, words, action, teaching: "", act)
}

/// The same, which tells a person who hears it `teaching` past its words.
@MainActor
func toast(
  _ at: NSResponder?, _ words: NSString, _ action: NSString?, teaching: String, _ act: (() -> Void)?
) -> MVToastView? {
  let made = MVToastView(words as String, action: action as String?, act: act, waits: false)
  made.taught = teaching
  let shown = made.show(at: at)
  shown?.ends = Date(timeIntervalSinceNow: stands)
  return shown
}

@_cdecl("MVToastSaved") @MainActor
func toastSaved(_ at: NSResponder?, _ words: NSString, _ file: NSString) -> MVToastView? {
  let path = file as String, short = file.abbreviatingWithTildeInPath
  // a HAR, a flow or a report saved is a file File › Open… opens: the hub's tip of it may come
  if ["har", "flow", "html"].contains(file.pathExtension.lowercased()) { MVFirstRunMeet("madeFile") }
  let named = words.replacingOccurrences(of: path, with: file.lastPathComponent) as NSString
  let shown = toast(at, named, "Show in Finder") {
    // a window kept behind for a test only notes it: nothing opens on the Mac of the person it runs on
    if MVPlaceIsBehind() { return MVOpenOutside(path) }
    NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)])
  }
  shown?.toolTip = short
  shown?.action?.toolTip = MVWord("Show in Finder") + "\n" + short
  return shown
}

@_cdecl("MVToastWaiting") @MainActor
func toastWaiting(_ at: NSResponder?, _ words: NSString, _ name: NSString) -> MVToastView? {
  let made = MVToastView(words as String, action: nil, act: nil, waits: true)
  made.identifier = .init(name as String)
  // its time from now: past 3 s it says how long it has waited
  made.wait?.since = Date()
  return made.show(at: at)
}
