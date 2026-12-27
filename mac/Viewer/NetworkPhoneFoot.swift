// The connected phone at the foot of the Network window's sidebar: its mark, its name and, under that, how it stands in
// a line that is never cut. The whole of it is one menu, of what may be done of the connection. It draws its own words
// as the sidebar's rows do, on the same lines: the mark over theirs, and the words where theirs begin.
import AppKit

/// Where the mark's middle is and where the words begin, and the end of the arrows, at the standard text size.
private let markMiddle = 19.0, wordsFrom = 35.0, arrowsWide = 18.0, high = 36.0

/// How the phone stands: the words for it, the colour of its mark, and what more a pointer over it is told.
@MainActor private struct Standing {
  var words: String, ink: NSColor, more = ""

  init?(_ page: MVPhonePage, isCapturing: Bool) {
    if page.byAgent {
      (words, ink) = ("Connected by an agent", MVGreen())
    } else if !page.listens {
      return nil
    } else if !page.paired {
      (words, ink) = ("Waiting for the iPhone", MVQuietColor())
    } else if !isCapturing {
      (words, ink) = ("Has no network now", MVOrange())
      more = MVWord("The iPhone sends its requests through this Mac: until a capture starts, they fail.")
    } else if !page.trusts {
      (words, ink) = ("HTTPS not read yet", MVOrange())
      more = MVWord("Its requests come through. Install and trust the certificate to read HTTPS too.")
    } else {
      (words, ink) = ("Connected over Wi-Fi", MVGreen())
    }
    words = MVWord(words)
  }
}

@objc @implementation extension MVPhoneFoot {
  private final var name = "", words = "", ink = NSColor.clear

  init(items: [NSMenuItem]) {
    super.init(frame: .zero, pullsDown: true)
    identifier = NSUserInterfaceItemIdentifier("networkPhoneFoot")
    isBordered = false
    let menu = NSMenu()
    menu.addItem(withTitle: "", action: nil, keyEquivalent: "")
    items.forEach(menu.addItem)
    self.menu = menu
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  override init(frame _: NSRect, pullsDown _: Bool) { fatalError("made with its menu's items") }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  @objc(tell:capturing:) func tell(_ page: MVPhonePage, capturing: Bool) -> Bool {
    guard let now = Standing(page, isCapturing: capturing) else { return false }
    name = page.deviceName.isEmpty ? "iPhone" : page.deviceName
    (words, ink) = (now.words, now.ink)
    isEnabled = page.listens
    toolTip = now.more.isEmpty ? name : now.more
    setAccessibilityLabel("\(name), \(words)")
    needsDisplay = true
    return true
  }

  var said: String { "\(name)\n\(words)" }

  // MARK: - How it is drawn

  private final var scale: Double { MVPaneTextScale() }
  private final var room: CGFloat { bounds.width - (wordsFrom + (isEnabled ? arrowsWide : 0)) * scale }
  private final var line: NSFont { MVPaneFont(11, .regular) }

  override open var wantsUpdateLayer: Bool { false }
  override open var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: high * scale) }

  override open func draw(_: NSRect) {
    mark("iphone", ink, 17, middle: markMiddle * scale)
    if isEnabled { mark("chevron.up.chevron.down", MVQuietColor(), 9, middle: bounds.width - arrowsWide * scale / 2) }
    let title = MVPaneFont(13, .medium), gap = 1.0
    let tall = (MVLineHeight(title), MVLineHeight(line)), top = (bounds.height - tall.0 - tall.1 - gap) / 2
    write(name, title, MVInkColor(), NSRect(x: wordsFrom * scale, y: top, width: room, height: tall.0))
    write(words, line, MVQuietColor(), NSRect(x: wordsFrom * scale, y: top + tall.0 + gap, width: room, height: tall.1))
  }

  private final func mark(_ symbol: String, _ ink: NSColor, _ size: CGFloat, middle: CGFloat) {
    guard let mark = MVSymbol(symbol, ink, size * scale, .regular) else { return }
    let at = NSPoint(x: middle - mark.size.width / 2, y: (bounds.height - mark.size.height) / 2)
    let box = NSRect(origin: at, size: mark.size)
    mark.draw(in: box, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
  }

  private final func write(_ words: String, _ font: NSFont, _ ink: NSColor, _ box: NSRect) {
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingTail
    (words as NSString).draw(in: box, withAttributes: [.font: font, .foregroundColor: ink, .paragraphStyle: style])
  }

  override open func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 7, yRadius: 7).fill() }
  override open var focusRingMaskBounds: NSRect { bounds }
}

/// The line of how it stands is the window's own words, and whole; the name is the phone's, and may be cut.
extension MVPhoneFoot: MVFitsWords, MVTakesTextSize {
  public var shownWords: String { words }
  public var needs: CGFloat { ceil((words as NSString).size(withAttributes: [.font: line]).width) }
  public var cut: Bool { needs > room }

  public func take() {
    invalidateIntrinsicContentSize()
    needsDisplay = true
  }
}
