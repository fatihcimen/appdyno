// What the strip at a device's foot says: who is there, over what they did last or ask for.
import AppKit

/// Who over what, which it draws itself, and on two lines what a person is asked for; a click opens all the agent did.
final class AgentWords: MVBarButton, MVFitsWords {
  private(set) var who = ""
  /// All it has to say under who, then the same in fewer words, to the least: the first that fits its width stands.
  private var ways = [""]
  var what: String {
    isAsking ? ways[0] : ways.first { wide($0, fonts.what) <= bounds.width } ?? ways.last ?? ""
  }
  /// What is asked of a person, said whole on as many lines as there may be.
  private var isAsking = false
  private let low = 32.0
  private var lines = 1 {
    didSet { if lines != oldValue { invalidateIntrinsicContentSize() } }
  }
  /// Which of the two are the window's own words, and not an agent's name or its call: those are never cut.
  private var own = (who: false, what: false)
  private let fonts = (who: NSFont.systemFont(ofSize: 13, weight: .semibold), what: NSFont.systemFont(ofSize: 12))

  func say(_ who: String, _ ways: [String], own: (who: Bool, what: Bool)) {
    say(who, ways, own: own, tip: ways[0], isAsking: false)
  }

  /// `reason`, asked of a person until `until`.
  func ask(_ who: String, _ reason: String, until: String?) {
    let tip = [reason, until].compactMap(\.self).joined(separator: "\n")
    say(who, [reason], own: (false, false), tip: tip, isAsking: true)
  }

  private func say(_ who: String, _ ways: [String], own: (who: Bool, what: Bool), tip: String, isAsking: Bool) {
    if (who, ways, isAsking) == (self.who, self.ways, self.isAsking), tip == toolTip { return }
    (self.who, self.ways, self.own, self.isAsking) = (who, ways, own, isAsking)
    // whole under the pointer and to a screen reader, whatever stands
    toolTip = tip
    setAccessibilityLabel("\(who), \(tip)")
    needsDisplay = true
  }

  /// How much taller it stands where it is as wide as this: by a second line, for what is asked of a person alone.
  func fit(in width: CGFloat) -> CGFloat {
    lines = isAsking && wide(ways[0], fonts.what) > width ? 2 : 1
    return intrinsicContentSize.height - low
  }

  override var wantsUpdateLayer: Bool { false }
  override var intrinsicContentSize: NSSize {
    NSSize(width: NSView.noIntrinsicMetric, height: low + CGFloat(lines - 1) * MVLineHeight(fonts.what))
  }

  override func draw(_: NSRect) {
    let tall = (MVLineHeight(fonts.who), MVLineHeight(fonts.what) * CGFloat(lines))
    let top = (bounds.height - tall.0 - tall.1) / 2
    write(who, fonts.who, MVInkColor(), NSRect(x: 0, y: top, width: bounds.width, height: tall.0))
    write(what, fonts.what, MVQuietColor(), NSRect(x: 0, y: top + tall.0, width: bounds.width, height: tall.1))
  }

  private func write(_ words: String, _ font: NSFont, _ ink: NSColor, _ box: NSRect) {
    let style = NSMutableParagraphStyle()
    // in its middle, where an element's long words stand: what was done to them is said at the end in Turkish
    style.lineBreakMode = isAsking && font == fonts.what ? .byWordWrapping : .byTruncatingMiddle
    (words as NSString).draw(
      with: box, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine],
      attributes: [.font: font, .foregroundColor: ink, .paragraphStyle: style])
  }

  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 6, yRadius: 6).fill() }
  override var focusRingMaskBounds: NSRect { bounds }

  var shownWords: String { "\(who)\n\(what)" }
  /// As wide as it is with who it speaks of whole.
  var named: CGFloat { wide(who, fonts.who) }
  private func wide(_ words: String, _ font: NSFont) -> CGFloat {
    ceil((words as NSString).size(withAttributes: [.font: font]).width)
  }
  var needs: CGFloat {
    max(own.who ? wide(who, fonts.who) : 0, own.what ? wide(what, fonts.what) : 0)
  }
  var cut: Bool { needs > bounds.width }
}
