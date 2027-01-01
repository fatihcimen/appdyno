// The Inspector's tabs as buttons that draw themselves, and the row that gives each its place: a symbol over its word,
// all seven as wide as their words, or the seven symbols with the chosen one's word beside it. A tab is measured by its
// word at its boldest, chosen or not, so that a choice moves none of them while all are named.
import AppKit

private let round = 6.0, markSize = 13.0, wordSize = 11.0, aloneSize = 12.0
/// The symbol's middle and the word's from the top of a tab that is named.
private let markMiddle = 11.0, wordMiddle = 26.0
/// The room a word has at its sides, as the row's width leaves it.
private let leastBeside = 3.0, mostBeside = 11.0
/// Where no word but the chosen one's fits: how high a tab is, the most a symbol's is wide, and the word's room.
private let briefHigh = 28.0, mostMarkWide = 36.0, markWide = 15.0, beforeWord = 5.0, briefIn = 8.0
/// How far into the row a pane's own words begin, under which the first tab's stands.
private let wordsBegin = 8.0

@objc @implementation extension MVPaneTab {
  @nonobjc fileprivate final var word = "", symbol = ""
  @nonobjc fileprivate final var isNamed = true { didSet { if isNamed != oldValue { needsDisplay = true } } }
  @nonobjc fileprivate final var isChosen = false {
    didSet {
      answersPointer = !isChosen
      // the row is one stop of Tab's, at the tab chosen
      refusesFirstResponder = !isChosen
      setAccessibilityValue(isChosen)
      needsDisplay = true
    }
  }
  @nonobjc fileprivate private(set) lazy final var namedWide = Self.wide(word, wordSize)
  @nonobjc fileprivate private(set) lazy final var aloneWide = markWide + beforeWord + Self.wide(word, aloneSize)

  @nonobjc private static func wide(_ word: String, _ size: Double) -> Double {
    ceil((word as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: .semibold)]).width)
  }

  @nonobjc private final var ink: NSColor { isChosen ? MVAccent() : MVQuietColor() }

  @nonobjc private final func said(_ size: Double) -> NSAttributedString {
    let font = NSFont.systemFont(ofSize: size, weight: isChosen ? .semibold : .regular)
    return NSAttributedString(string: word, attributes: [.font: font, .foregroundColor: ink])
  }

  var shownWords: String { isNamed || isChosen ? word : "" }
  var needs: CGFloat { isNamed ? namedWide : isChosen ? aloneWide : 0 }
  var cut: Bool { needs > bounds.width }

  override open func draw(_: NSRect) {
    let mark = MVSymbol(symbol, ink, markSize, isChosen ? .semibold : .regular), size = mark?.size ?? .zero
    func drawMark(_ x: Double, _ y: Double) {
      mark?.draw(in: NSRect(x: x - size.width / 2, y: y - size.height / 2, width: size.width, height: size.height))
    }
    if isNamed {
      let words = said(wordSize), wide = words.size()
      drawMark(bounds.midX, markMiddle)
      words.draw(at: NSPoint(x: bounds.midX - wide.width / 2, y: (wordMiddle - wide.height / 2).rounded()))
    } else if isChosen {
      let words = said(aloneSize), wide = words.size(), all = size.width + beforeWord + wide.width
      drawMark(bounds.midX - all / 2 + size.width / 2, bounds.midY)
      words.draw(at: NSPoint(x: bounds.midX + all / 2 - wide.width, y: (bounds.midY - wide.height / 2).rounded()))
    } else {
      drawMark(bounds.midX, bounds.midY)
    }
  }

  override open func drawFocusRingMask() {
    NSBezierPath(roundedRect: bounds, xRadius: round, yRadius: round).fill()
  }

  override open var focusRingMaskBounds: NSRect { bounds }
}

@objc @implementation extension MVPaneTabs {
  let tabs: [MVPaneTab]
  var onChoose: ((Int) -> Void)?
  var named: Bool { says }
  @objc(_says) private final var says = true
  var chosen = -1 {
    didSet {
      for tab in tabs { tab.isChosen = tab.tag == chosen }
      place()
      plate.slide(to: under)
    }
  }
  @objc(_plate) private final let plate = MVSlidingPlate(
    fill: { _ in MVAccent().withAlphaComponent(MVTabAlpha) }, round: round)

  init(names: [String], titles: [String], symbols: [String]) {
    tabs = names.indices.map { at in
      let tab = MVPaneTab(frame: .zero)
      tab.title = ""
      tab.isBordered = false
      tab.tag = at
      tab.identifier = .init(names[at])
      tab.word = MVWord(titles[at])
      tab.symbol = symbols[at]
      tab.toolTip = tab.word
      tab.setAccessibilityLabel(tab.word)
      tab.setAccessibilityRole(.radioButton)
      tab.setAccessibilitySubrole(.tabButtonSubrole)
      tab.isChosen = false
      return tab
    }
    super.init(frame: .zero)
    addSubview(plate)
    for tab in tabs {
      tab.target = self
      tab.action = #selector(pressed(_:))
      addSubview(tab)
    }
    // a tab group, as an NSTabView's is to VoiceOver: "Logs, tab, 3 of 7", and one stop of the keyboard's, ← and →
    // within it
    setAccessibilityElement(true)
    setAccessibilityRole(.tabGroup)
    setAccessibilityLabel(MVWord("Inspector"))
    setAccessibilityTabs(tabs)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override open var isFlipped: Bool { true }

  private var under: NSRect { tabs.indices.contains(chosen) ? tabs[chosen].frame : .zero }

  /// The plate stays under its tab as the Inspector is made wider.
  override open func layout() {
    super.layout()
    place()
    plate.frame = under
  }

  private final func place() {
    let wide = bounds.width, count = Double(tabs.count)
    let words = tabs.map(\.namedWide), all = words.reduce(0, +)
    says = all + 2 * count * leastBeside <= wide
    let beside = min((wide - all) / (2 * count), mostBeside)
    let chosenWide = tabs.indices.contains(chosen) ? tabs[chosen].aloneWide + 2 * briefIn : 0
    let markWide = min((wide - chosenWide) / (count - 1), mostMarkWide), high = says ? bounds.height : briefHigh
    var left = says ? max(0, min(wordsBegin - beside, wide - all - 2 * count * beside)) : 0
    for (at, tab) in tabs.enumerated() {
      tab.isNamed = says
      let width = says ? words[at] + 2 * beside : at == chosen ? chosenWide : markWide
      tab.frame = NSRect(x: left, y: ((bounds.height - high) / 2).rounded(), width: max(0, width), height: high)
      left += width
    }
  }

  private func pressed(_ tab: NSButton) { onChoose?(tab.tag) }

  /// ← and → choose the tab beside the one with the keyboard, and give it the keyboard, as a tab group's arrows do.
  override open func keyDown(with event: NSEvent) {
    guard let here = window?.firstResponder as? MVPaneTab, tabs.contains(here),
      let key = event.specialKey, key == .leftArrow || key == .rightArrow,
      tabs.indices.contains(here.tag + (key == .leftArrow ? -1 : 1))
    else {
      super.keyDown(with: event)
      return
    }
    let to = tabs[here.tag + (key == .leftArrow ? -1 : 1)]
    onChoose?(to.tag)
    window?.makeFirstResponder(to)
  }
}
