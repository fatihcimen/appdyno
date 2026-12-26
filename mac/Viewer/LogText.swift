// Text read on a card that scrolls, a log or a report: the card itself, each place a search's words stand in it, and a
// character's line put at the top of what shows, exactly.
import AppKit

/// Text to read, select and copy, by the name a click finds it by, and the card it stands on.
@MainActor func readText(_ name: String, _ label: String) -> (text: NSTextView, card: NSView) {
  let scroll = NSTextView.scrollableTextView()
  let text = scroll.documentView as? NSTextView ?? NSTextView()
  text.identifier = .init(name)
  text.setAccessibilityLabel(MVWord(label))
  text.isEditable = false
  text.isSelectable = true
  // nobody rewrites a log or a response: Writing Tools, asked of each text view as it is laid out, held a pane's first
  // show
  if #available(macOS 15.0, *) { text.writingToolsBehavior = .none }
  text.drawsBackground = false
  text.font = .monospacedSystemFont(ofSize: MVLogFontSize, weight: .regular)
  text.textColor = MVInkColor()
  text.textContainerInset = NSSize(width: 4, height: 4)
  scroll.drawsBackground = false
  scroll.autohidesScrollers = true
  return (text, MVCardInset(scroll, 2, 2))
}

@_cdecl("MVReadText") @MainActor
func readText(_ name: NSString, _ label: NSString, _ card: AutoreleasingUnsafeMutablePointer<NSView?>) -> NSTextView {
  let made = readText(name as String, label as String)
  card.pointee = made.card
  return made.text
}

extension NSString {
  /// Each place past `from` that holds `sought`, in any case; none where nothing is sought. By no language: by
  /// Turkish's rules a capital I is a dotless one's, and `info` missed `INFO`. And with its marks, where a list's
  /// search leaves them aside: a text folded can be shorter than it was, and the place found would not be the place in
  /// the line.
  func places(of sought: String, past from: Int = 0) -> some Sequence<NSRange> {
    sequence(state: sought.isEmpty ? length : from) { [self] next in
      guard next < length else { return nil }
      let rest = NSRange(location: next, length: length - next)
      let place = range(of: sought, options: .caseInsensitive, range: rest, locale: nil)
      guard place.location != NSNotFound, place.length > 0 else { return nil }
      next = place.upperBound
      return place
    }
  }

  func count(of sought: String) -> Int { places(of: sought).reduce(0) { count, _ in count + 1 } }
}

@_cdecl("MVFoundIn") func foundIn(_ text: NSString, _ sought: NSString) -> UInt {
  UInt(text.count(of: sought as String))
}

/// A text to be sent to where one character's line stands at the top.
@MainActor private struct TopLine {
  let text: NSTextView
  let layout: NSTextLayoutManager
  let content: NSTextContentManager
  let at: Int
  let location: any NSTextLocation

  init?(_ text: NSTextView, at: Int) {
    guard let layout = text.textLayoutManager, let content = layout.textContentManager,
      let location = content.location(content.documentRange.location, offsetBy: at)
    else { return nil }
    (self.text, self.layout, self.content, self.at, self.location) = (text, layout, content, at, location)
  }

  private var viewport: NSTextViewportLayoutController { layout.textViewportLayoutController }
  private var inset: CGFloat { text.textContainerOrigin.y }
  private func offset(_ place: any NSTextLocation) -> Int {
    content.offset(from: content.documentRange.location, to: place)
  }

  /// Each pass reads where the line stands as the viewport has just laid it out, and only that: a line laid out before,
  /// above what shows, keeps the place it had then, which the lines laid out since have moved.
  func show() {
    var y = viewport.relocateViewport(to: location)
    for _ in 0..<8 {
      text.scroll(NSPoint(x: 0, y: y))
      viewport.layoutViewport()
      let seen = text.visibleRect.minY
      if abs(seen - y) > 0.5 {
        // short of where it was sent: the end of the text shows, and the line stands as high as it can; or the text was
        // shorter than its layout has now made it, as after a change of size, and it is sent there again
        if text.visibleRect.maxY >= text.bounds.maxY - 0.5 { return }
        continue
      }
      let next = place(from: seen)
      if abs(seen - next) < 0.5, holdsLine(at: seen) { return }
      y = next
    }
  }

  /// The line laid out at the top of what shows, from `seen` down.
  private func top(at seen: CGFloat) -> NSTextLayoutFragment? {
    layout.textLayoutFragment(for: CGPoint(x: 0, y: max(0, seen - inset) + 1))
  }

  private func holdsLine(at seen: CGFloat) -> Bool {
    guard let range = top(at: seen)?.rangeInElement else { return false }
    return at >= offset(range.location) && at < offset(range.endLocation)
  }

  /// Where the text is sent for the line to stand at the top, as what shows from `seen` tells it.
  private func place(from seen: CGFloat) -> CGFloat {
    guard let top = top(at: seen) else { return viewport.relocateViewport(to: location) }
    let frame = top.layoutFragmentFrame
    if at >= offset(top.rangeInElement.endLocation) {
      // below: laid out where the viewport reaches it, else the viewport goes there anew
      let laid = viewport.viewportRange.map { at < offset($0.endLocation) } ?? false
      let line = laid ? layout.textLayoutFragment(for: location) : nil
      return line.map { $0.layoutFragmentFrame.minY + inset } ?? viewport.relocateViewport(to: location)
    }
    // the line at the top: its first line at the very top, the card's inset over the log's first
    if at >= offset(top.rangeInElement.location) { return frame.minY > 0 ? frame.minY + inset : 0 }
    // above: up by as many lines as stand between, each as high as the one at the top
    var between = 0
    layout.enumerateTextLayoutFragments(from: location, options: []) { one in
      guard one.rangeInElement.location.compare(top.rangeInElement.location) == .orderedAscending else { return false }
      between += 1
      return true
    }
    return max(0, seen - CGFloat(between) * frame.height)
  }
}

extension NSTextView {
  /// The line of the character `at`, at the top of what shows.
  func showAtTop(_ at: Int) {
    // TextKit 1 lays out what comes before, and places a line where it stands
    if let line = TopLine(self, at: at) { line.show() } else { scrollRangeToVisible(NSRange(location: at, length: 0)) }
  }
}

@_cdecl("MVLogShowAtTop") @MainActor func showAtTop(_ text: NSTextView, _ at: UInt) {
  text.showAtTop(Int(clamping: at))
}
