// What the strip at a device's foot says: who is there, over what they did last or ask for.
import AppKit

/// Who over what, which it draws itself; what a person is asked for stands whole, on as many lines as it takes, and
/// past six it scrolls. A click opens all the agent did.
final class AgentWords: MVBarButton, MVFitsWords {
  /// What stands under who.
  enum Said: Equatable {
    /// All there is to say, then the same in fewer words, to the least: the first that fits stands. `isOwn`: the least
    /// is the window's own words, which are never cut.
    case line([String], isOwn: Bool, failed: Bool = false)
    /// What is asked of a person.
    case asked(String)
  }

  private(set) var who = ""
  private var said = Said.line([""], isOwn: false)
  /// Whether who is said in the window's own words, and not by an agent's name.
  private var isOwn = false
  private let fonts = (who: NSFont.systemFont(ofSize: 13, weight: .semibold), what: NSFont.systemFont(ofSize: 12))
  /// As high as it is with a line of each, and how many lines of what is asked stand at once: a part of the last shows
  /// that more follows.
  private static let low = 32.0, most = 6.0, more = 6.5
  /// A failed call's mark, and how far its line stands from it.
  private static let mark = 12.0, beside = 6.0
  /// How high who and what stand.
  private var high = (who: 0.0, what: 0.0)
  /// What is asked, in a page that scrolls; the words of the button say it to a screen reader.
  private let page = NSScrollView(), asks = NSTextField(wrappingLabelWithString: "")
  /// A label's words stand as far in from its edges.
  private static let labelInset = 2.0

  override init(frame: NSRect) {
    super.init(frame: frame)
    high = (MVLineHeight(fonts.who), MVLineHeight(fonts.what))
    asks.font = fonts.what
    asks.textColor = MVQuietColor()
    asks.isSelectable = false
    page.identifier = .init("agentAsked")
    page.drawsBackground = false
    page.hasVerticalScroller = true
    page.scrollerStyle = .overlay
    page.verticalScrollElasticity = .none
    page.documentView = asks
    page.isHidden = true
    addSubview(page)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func say(_ who: String, isOwn: Bool, _ said: Said, tip: String) {
    if (who, isOwn, said) == (self.who, self.isOwn, self.said), tip == toolTip { return }
    (self.who, self.isOwn, self.said) = (who, isOwn, said)
    // whole under the pointer and to a screen reader, whatever stands
    toolTip = tip
    setAccessibilityLabel("\(who), \(tip)")
    if case let .asked(reason) = said {
      asks.stringValue = reason
      asks.scroll(.zero)
      page.isHidden = false
    } else {
      page.isHidden = true
    }
    (needsDisplay, needsLayout) = (true, true)
  }

  // MARK: - How high it stands

  /// How much taller it stands where it is as wide as this: by what is asked of a person alone, and who asks.
  func fit(in width: Double) -> Double {
    let had = high
    high = (MVLineHeight(fonts.who), MVLineHeight(fonts.what))
    if case .asked = said {
      if named > width { high.who *= 2 }
      let all = tall(in: width), line = high.what
      // at whole points: where a point is one pixel, a page half a point off stood scrolled by as much
      high.what = (all > (Self.most + 0.5) * line ? Self.more * line : max(all, line)).rounded(.up)
    }
    if had != high {
      invalidateIntrinsicContentSize()
      (needsDisplay, needsLayout) = (true, true)
    }
    return intrinsicContentSize.height - Self.low
  }

  /// How high all that is asked stands.
  private func tall(in width: Double) -> Double {
    let bounds = NSRect(x: 0, y: 0, width: width + 2 * Self.labelInset, height: .greatestFiniteMagnitude)
    return ceil(asks.cell?.cellSize(forBounds: bounds).height ?? 0)
  }

  override var intrinsicContentSize: NSSize {
    let least = MVLineHeight(fonts.who) + MVLineHeight(fonts.what)
    return NSSize(width: NSView.noIntrinsicMetric, height: Self.low + high.who + high.what - least)
  }

  override func layout() {
    super.layout()
    if page.isHidden { return }
    let box = boxes.what.insetBy(dx: -Self.labelInset, dy: 0)
    page.frame = box
    let all = NSSize(width: box.width, height: max(tall(in: bounds.width), box.height))
    if asks.frame.size == all { return }
    asks.setFrameSize(all)
    if all.height > box.height { page.flashScrollers() }
  }

  // MARK: - What it draws

  override var wantsUpdateLayer: Bool { false }

  private var boxes: (who: NSRect, what: NSRect) {
    let top = ((bounds.height - high.who - high.what) / 2).rounded(.down)
    return (
      NSRect(x: 0, y: top, width: bounds.width, height: high.who),
      NSRect(x: 0, y: top + high.who, width: bounds.width, height: high.what)
    )
  }

  override func draw(_: NSRect) {
    var (who, line) = boxes
    write(self.who, fonts.who, MVInkColor(), who)
    if !page.isHidden { return }
    if hasFailed, let mark = MVSymbol("xmark.octagon.fill", MVRed(), Self.mark, .regular) {
      let size = mark.size
      mark.draw(
        in: NSRect(x: 0, y: line.midY - size.height / 2, width: size.width, height: size.height), from: .zero,
        operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
      who = line
      line = NSRect(x: marked, y: who.minY, width: who.width - marked, height: who.height)
    }
    write(what, fonts.what, MVQuietColor(), line)
  }

  private func write(_ words: String, _ font: NSFont, _ ink: NSColor, _ box: NSRect) {
    let style = NSMutableParagraphStyle()
    // in its middle, where an element's long words stand: what was done to them is said at the end in Turkish
    style.lineBreakMode = box.height > MVLineHeight(font) ? .byWordWrapping : .byTruncatingMiddle
    (words as NSString).draw(
      with: box, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine],
      attributes: [.font: font, .foregroundColor: ink, .paragraphStyle: style])
  }

  override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 6, yRadius: 6).fill() }
  override var focusRingMaskBounds: NSRect { bounds }

  // MARK: - What stands

  var what: String {
    switch said {
    case let .asked(reason): reason
    case let .line(ways, _, _): ways.first { marked + wide($0, fonts.what) <= bounds.width } ?? ways.last ?? ""
    }
  }
  /// Whether its line is of a call that failed, which has a mark before it.
  @objc var hasFailed: Bool {
    if case .line(_, _, true) = said { true } else { false }
  }
  /// How far in its line stands, past the mark of a call that failed.
  private var marked: Double { hasFailed ? Self.mark + Self.beside : 0 }

  var shownWords: String { "\(who)\n\(what)" }
  /// As wide as it is with who it speaks of on one line, and with all of its line whole too.
  var named: Double { wide(who, fonts.who) }
  var whole: Double {
    guard case let .line(ways, _, _) = said else { return named }
    return max(named, marked + wide(ways.first ?? "", fonts.what))
  }
  private func wide(_ words: String, _ font: NSFont) -> Double {
    ceil((words as NSString).size(withAttributes: [.font: font]).width)
  }
  var needs: CGFloat {
    // on two lines, who is as wide as it is let be
    let who = isOwn ? min(named, high.who > MVLineHeight(fonts.who) ? bounds.width : named) : 0
    if case .line(_, true, _) = said { return max(who, marked + wide(what, fonts.what)) }
    return who
  }
  var cut: Bool { needs > bounds.width }

  // MARK: - What is asked, scrolled

  private var scrolls: Bool { !page.isHidden && asks.frame.height > page.frame.height }

  /// Its page is part of the button, but for the page's scroller.
  override func hitTest(_ point: NSPoint) -> NSView? {
    let hit = super.hitTest(point)
    return hit == nil || hit is NSScroller ? hit : self
  }

  override func scrollWheel(with event: NSEvent) {
    if scrolls { page.scrollWheel(with: event) } else { super.scrollWheel(with: event) }
  }

  override func keyDown(with event: NSEvent) {
    switch event.specialKey {
    case .downArrow where scrolls: go(by: 1)
    case .upArrow where scrolls: go(by: -1)
    default: super.keyDown(with: event)
    }
  }
  private func go(by lines: Double) {
    let top = page.contentView.bounds.minY + lines * MVLineHeight(fonts.what)
    asks.scroll(NSPoint(x: 0, y: max(0, min(top, asks.frame.height - page.contentView.bounds.height))))
  }
}
