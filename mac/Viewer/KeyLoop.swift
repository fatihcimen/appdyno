// The way the keyboard goes through a window: every control in the order it is read, round and round, by Tab and back
// by ⇧Tab, its toolbar with it. AppKit lays its own way once, as a window first shows, so that a page put in since had
// no stop in it; and it joined the toolbar to ours at another place forward than back.
import AppKit

/// Two controls within this stand on one row, whatever their heights; and what scrolls begins on the row this far under
/// its top, as a control beside it does.
private let rowApart = 6.0, underTop = 12.0

/// A place the keyboard goes to, and the stops in it: one control, or all that one view scrolls.
private struct Place {
  let stops: [NSView]
  /// Where it is read from: the middle of a control, and the top of what scrolls, which is as high as its window.
  let line: Double, left: Double

  @MainActor init(_ view: NSView, _ stops: [NSView], scrolls: Bool) {
    let at = view.convert(view.bounds, to: nil)
    (self.stops, line, left) = (stops, scrolls ? at.maxY - underTop : at.midY, at.minX)
  }
}

/// Places in rows from the top, each row from the left, as one line of stops.
private func inRows(_ places: [Place]) -> [NSView] {
  var rows: [[Place]] = []
  for place in places.sorted(by: { $0.line > $1.line }) {
    if let first = rows.last?.first, first.line - place.line < rowApart {
      rows[rows.count - 1].append(place)
    } else {
      rows.append([place])
    }
  }
  return rows.flatMap { $0.sorted { $0.left < $1.left }.flatMap(\.stops) }
}

/// The stops under a view, but those taken by a part before it.
@MainActor private struct Stops {
  private var taken: Set<NSView> = []

  /// What scrolls is one place, its stops after each other however far they scrolled: by where each stood in the
  /// window, a row scrolled under the foot came after the foot's buttons. And so is each pane of a split view.
  mutating func places(in view: NSView) -> [Place] {
    if view.isHidden || !taken.insert(view).inserted { return [] }
    let table = view as? NSTableView
    // a list's rows are the arrows', and one with none has nothing to go to
    if let table {
      guard table.numberOfRows > 0, table.acceptsFirstResponder else { return [] }
      return [Place(view, [view] + acts(in: table), scrolls: false)]
    }
    let scroll = view as? NSScrollView, split = view as? NSSplitView
    // neither a scroll view nor its clip view is a stop of its own: each gives the keyboard to the view it shows, which
    // left no way past the two. And a scroller, which a Mac with a mouse keeps in sight, is a control to AppKit
    let isScrolling = scroll != nil || view is NSClipView || view is NSScroller
    let isStop = !isScrolling && (view.acceptsFirstResponder || view is NSControl)
    var found = isStop ? [Place(view, [view], scrolls: false)] : []
    for sub in view.subviews where split?.isSubviewCollapsed(sub) != true && !isWindows(sub) {
      let inner = places(in: sub)
      found += split == nil || inner.isEmpty ? inner : [Place(sub, inRows(inner), scrolls: true)]
    }
    return scroll == nil || found.isEmpty ? found : [Place(view, inRows(found), scrolls: true)]
  }

  /// The buttons of the row chosen, and of the headings, which no arrow stops at, after the list they stand in: AppKit
  /// went to the first of them alone, and never back.
  private func acts(in table: NSTableView) -> [NSView] {
    let shown = table.rows(in: table.visibleRect)
    return (shown.lowerBound..<shown.upperBound).flatMap { row -> [NSView] in
      let heads = table.delegate?.tableView?(table, shouldSelectRow: row) == false
      guard heads || table.isRowSelected(row), let view = table.rowView(atRow: row, makeIfNecessary: false)
      else { return [] }
      return inRows(buttons(in: view).map { Place($0, [$0], scrolls: false) })
    }
  }

  private func buttons(in view: NSView) -> [NSView] {
    if view.isHidden { return [] }
    // the triangle of a row that opens is the arrows' too
    if view.identifier == NSOutlineView.disclosureButtonIdentifier { return [] }
    return view is NSButton || view is NSSwitch ? [view] : view.subviews.flatMap { buttons(in: $0) }
  }

  /// A window's own buttons are no stop of a Mac's: ⌘W, ⌘M and the Window menu are their keys.
  private func isWindows(_ view: NSView) -> Bool {
    [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].contains {
      view.window?.standardWindowButton($0) === view
    }
  }
}

/// Every stop of a window in turn, its parts in the order its delegate names them, else its toolbar and then the rest.
@MainActor private func stops(of window: NSWindow) -> [NSView] {
  let named = (window.delegate as? MVKeyParts)?.keyParts()
  var found = Stops()
  return (named ?? [keyBar(window), window.contentView].compactMap { $0 }).flatMap { inRows(found.places(in: $0)) }
}

/// The stop a key last went to in a window, and those before it, the nearest first: a row a person took out had the
/// keyboard, and Tab goes on from where it stood, not from the window's beginning.
@MainActor private final class Trail {
  static let all = NSMapTable<NSWindow, Trail>.weakToStrongObjects()
  private struct Left { weak var stop: NSView? }
  private let left: [Left]
  private weak var last: NSView?

  init(_ stops: ArraySlice<NSView>) {
    left = stops.reversed().map { Left(stop: $0) }
    last = stops.last
  }

  /// Where to go on from among the stops there now. Back from a place whose stop is gone goes to the one before it.
  func place(in all: [NSView], _ back: Bool) -> Int? {
    guard let near = left.lazy.compactMap(\.stop).first(where: all.contains), let at = all.firstIndex(of: near)
    else { return nil }
    return back && near !== last ? at + 1 : at
  }
}

/// Where the keyboard has been nowhere yet, a window's first stop is the next.
@MainActor private func beginning(of window: NSWindow, in all: [NSView], _ back: Bool) -> Int {
  let first = window.initialFirstResponder.flatMap { all.firstIndex(of: $0) } ?? 0
  return back ? first : first - 1
}

@_cdecl("MVKeyBar") @MainActor
func keyBar(_ window: NSWindow) -> NSView? {
  // what the window's own buttons stand in, as high as the toolbar: with none, it has no bar
  var at: NSView? = window.standardWindowButton(.closeButton)
  let frame = window.contentView?.superview
  while let view = at, view.superview !== frame { at = view.superview }
  return at
}

/// Whether the keyboard goes by a key now: what a click leaves it away from takes it then alone.
@MainActor private(set) var isKeyStepping = false

@_cdecl("MVKeyStep") @MainActor
func keyStep(_ window: NSWindow, _ from: NSView?, _ back: Bool) -> Bool {
  let all = stops(of: window)
  // AppKit asks the links too, as where the stop that has the keyboard goes away
  for (at, stop) in all.enumerated() { stop.nextKeyView = all[(at + 1) % all.count] }
  // the field, where the text a window lends its fields has the keyboard; the stop around what a control holds
  let editor = from as? NSText
  var holds = editor?.isFieldEditor == true ? editor?.delegate as? NSView : from
  while let view = holds, !all.contains(view) { holds = view.superview }
  let start = holds.flatMap { all.firstIndex(of: $0) } ?? Trail.all.object(forKey: window)?.place(in: all, back)
    ?? beginning(of: window, in: all, back)
  isKeyStepping = true
  defer { isKeyStepping = false }
  for step in 1...max(all.count, 1) where !all.isEmpty {
    let next = (start + (back ? -step : step) + 2 * all.count) % all.count, stop = all[next]
    // a button takes the keyboard only with the Mac's Keyboard Navigation on
    guard stop.canBecomeKeyView, window.makeFirstResponder(stop) else { continue }
    Trail.all.setObject(Trail(all[...next]), forKey: window)
    let whole = stop.enclosingScrollView.flatMap { $0.documentView === stop ? $0 : nil } ?? stop
    whole.scrollToVisible(whole.bounds)
    return true
  }
  return false
}
