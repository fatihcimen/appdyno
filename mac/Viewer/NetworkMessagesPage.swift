// A socket's or a stream's messages on a request's card in the Network window: the words they are sought by, how many
// there are and match, and each with when it came, which way, what it is and its text. The parent finds them, over all
// the capture kept, once a person pauses; after the capture ended they are found here, among those the card had.
import AppKit

private let side = 14.0, apart = 8.0

@objc @implementation extension MVMessagesPage {
  var listWords = ""
  var said: [AnyHashable: Any]? { didSet { if words(of: said).isEmpty { whole = said } } }
  var live = true
  var onSeek: (() -> Void)?

  /// The messages as they were last read with no words to seek them by, and the request they are of.
  private final var whole: [AnyHashable: Any]?
  private final var entry: [AnyHashable: Any] = [:]
  private final let field = NSSearchField()
  /// Beside the words they are sought by: over the messages, it would hide one.
  private final let count = MVWrappedText("", .sub)
  private final let why = MVWrappedText("", .callout)
  private final let scroll = NSTextView.scrollableTextView()
  private final var text: NSTextView? { scroll.documentView as? NSTextView }

  override init(frame: NSRect) {
    super.init(frame: frame)
    field.identifier = NSUserInterfaceItemIdentifier("networkMessagesFind")
    field.placeholderString = MVWord("Search Messages")
    field.setAccessibilityLabel(field.placeholderString)
    field.controlSize = .small
    field.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
    // the parent is asked once a person pauses, not at each key
    field.sendsSearchStringImmediately = false
    field.sendsWholeSearchString = false
    field.target = self
    field.action = #selector(seek)
    field.delegate = self
    count.identifier = NSUserInterfaceItemIdentifier("networkMessagesCount")
    why.textColor = MVQuietColor()
    why.alignment = .center
    for words in [count, why] {
      MVHoldContent(words)
      words.maximumNumberOfLines = 0
    }
    text?.identifier = NSUserInterfaceItemIdentifier("networkMessagesText")
    text?.setAccessibilityLabel(MVWord("Messages"))
    text?.isEditable = false
    text?.isSelectable = true
    text?.drawsBackground = false
    text?.textContainerInset = NSSize(width: side - 5, height: 10)
    scroll.drawsBackground = false
    scroll.autohidesScrollers = true
    for part in [field, count, scroll, why] { addSubview(part) }
    MVTakeTextSizes(self)
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  override open var isFlipped: Bool { true }

  /// The field as wide as the card, and how many under it, on more lines where a language needs them.
  override open func layout() {
    super.layout()
    let wide = max(bounds.width - 2 * side, 0), high = field.intrinsicContentSize.height
    field.frame = NSRect(x: side, y: apart, width: wide, height: high)
    count.preferredMaxLayoutWidth = wide
    count.isHidden = count.stringValue.isEmpty
    let counts = count.isHidden ? 0 : ceil(count.intrinsicContentSize.height) + 4
    // its words on the edge the messages' own stand on
    count.frame = count.frame(
      forAlignmentRect: NSRect(x: side, y: apart + high + 4, width: wide, height: max(counts - 4, 0)))
    let top = apart + high + counts + 4, rest = max(bounds.height - top, 0)
    scroll.frame = NSRect(x: 0, y: top, width: bounds.width, height: rest)
    why.preferredMaxLayoutWidth = wide
    let tall = why.isHidden ? 0 : ceil(why.intrinsicContentSize.height)
    why.frame = NSRect(x: side, y: top + max(floor((rest - tall) / 2), 0), width: wide, height: tall)
  }

  /// The same words set again at another size, which keeping them as they were would not.
  @objc(takeTextSize) func take() {
    let shown = scroll.isHidden ? nil : MVNetworkMessagesText(said?["list"] as? [Any] ?? [])
    if let shown { text?.textStorage?.setAttributedString(shown) }
    needsLayout = true
  }

  var words: String { field.stringValue.trimmed }

  func forget() {
    said = nil
    field.stringValue = ""
  }

  func showParts(_: [AnyHashable: Any], of entry: [AnyHashable: Any]) {
    self.entry = entry
    let none = MVNetworkMessagesNone(said, entry, live)
    why.stringValue = none ?? ""
    why.isHidden = none == nil
    count.stringValue = said.map(MVNetworkMessagesCount) ?? ""
    needsLayout = true
    layoutSubtreeIfNeeded()
    show(none == nil ? MVNetworkMessagesText(said?["list"] as? [Any] ?? []) : nil)
  }

  /// The same words again keep what a person selected in them, and where they had scrolled to. They follow their end
  /// while a person is at it, as a list does, and start there.
  private final func show(_ told: NSAttributedString?) {
    guard let text else { return }
    if told != nil { fit(text) }
    let isAtEnd = scroll.isHidden || scroll.contentView.documentVisibleRect.maxY >= text.frame.height - 2
    scroll.isHidden = told == nil
    // by their letters: two colours made apart are never one to the text's own comparison
    guard let told, text.string != told.string else { return }
    text.textStorage?.setAttributedString(told)
    guard isAtEnd else { return }
    fit(text)
    let clip = scroll.contentView
    clip.scroll(to: NSPoint(x: 0, y: max(0, text.frame.height - clip.bounds.height)))
    scroll.reflectScrolledClipView(clip)
  }

  /// As tall as its text now, not at the next pass: where its end is, is read and scrolled to by that.
  private final func fit(_ text: NSTextView) {
    if let container = text.textContainer { text.layoutManager?.ensureLayout(for: container) }
    text.sizeToFit()
  }

  /// They keep those that hold the words, so that there is no next one to go to.
  func finds(_ action: NSTextFinder.Action) -> Bool { action == .showFindInterface }
  func find(_: NSTextFinder.Action) { window?.makeFirstResponder(field) }

  var shown: String { why.isHidden ? text?.string ?? "" : why.stringValue }

  private func seek() {
    guard !live else { onSeek?(); return }
    said = found(words)
    showParts([:], of: entry)
  }

  /// Those of the messages last read that hold the words: all of them for none, and nil where none were read.
  private final func found(_ words: String) -> [AnyHashable: Any]? {
    guard !words.isEmpty, var found = whole, let all = found["list"] as? [[AnyHashable: Any]] else { return whole }
    let sought = MVFolded(words)
    let list = all.filter { MVHoldsFolded($0["text"] as? String ?? "", sought) }
    found["list"] = list
    found["matched"] = list.count
    found["kept"] = all.count
    found["words"] = words
    return found
  }

  private final func words(of said: [AnyHashable: Any]?) -> String { said?["words"] as? String ?? "" }
}

extension MVMessagesPage: NSSearchFieldDelegate {
  public func controlTextDidChange(_: Notification) {
    NSObject.cancelPreviousPerformRequests(withTarget: self, selector: #selector(seekNow), object: nil)
    perform(#selector(seekNow), with: nil, afterDelay: 0.3)
  }

  @objc private func seekNow() { seek() }
}
