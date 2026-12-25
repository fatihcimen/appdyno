// The find field over a body of the Network window's card: its words, which place of how many is shown, and the two
// marks that go to the next and the one before. Return goes on, ⇧Return back, and Esc clears it and gives the keyboard
// back to the body.
import AppKit

private let fieldLeast = 112.0, fieldMost = 200.0, apart = 6.0

extension NSView {
  /// As large as it asks, in the middle of a row: a label asks for its words alone, and its frame is a little more.
  /// Gives where it ends.
  @discardableResult func stand(at left: CGFloat, inRowOf high: CGFloat) -> CGFloat {
    let size = intrinsicContentSize, wide = ceil(size.width), tall = min(ceil(size.height), high)
    frame = frame(forAlignmentRect: NSRect(x: left, y: floor((high - tall) / 2), width: wide, height: tall))
    return left + wide
  }
}

@MainActor final class BodyFinder: NSView, NSSearchFieldDelegate {
  let field = NSSearchField()
  private let count = MVContentText("", .sub)
  private var steps: [MVSymbolButton] = []
  /// The words changed; the next place is asked for, or the one before; and the field is done with.
  var onWords: (() -> Void)?
  var onStep: ((Int) -> Void)?
  var onDone: (() -> Void)?

  override init(frame: NSRect) {
    super.init(frame: frame)
    field.identifier = NSUserInterfaceItemIdentifier("networkBodyFind")
    field.placeholderString = MVWord("Find in Body")
    field.setAccessibilityLabel(field.placeholderString)
    field.controlSize = .small
    field.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
    field.delegate = self
    count.identifier = NSUserInterfaceItemIdentifier("networkBodyCount")
    steps = [
      MVSymbolButton(
        named: "networkFindBefore", symbol: "chevron.left", size: 11, label: "Find Previous", target: self,
        action: #selector(goBack)),
      MVSymbolButton(
        named: "networkFindNext", symbol: "chevron.right", size: 11, label: "Find Next", target: self,
        action: #selector(goOn))
    ]
    for part in [field, count] + steps { addSubview(part) }
    say(nil)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  var words: String {
    get { field.stringValue }
    set { field.stringValue = newValue }
  }
  var said: String { count.isHidden ? "" : count.stringValue }

  func say(_ find: BodyFind?) {
    count.stringValue = find?.said ?? ""
    count.font = MVPaneDigits(11, .regular)
    count.isHidden = find == nil
    for step in steps { step.isHidden = (find?.found.count ?? 0) < 2 }
    needsLayout = true
  }

  /// What stands after the field, and the least and the most it takes with it.
  private var after: CGFloat {
    let shown = steps.filter { !$0.isHidden }
    let words = count.isHidden ? 0 : ceil(count.intrinsicContentSize.width) + apart
    return words + shown.reduce(0) { $0 + $1.intrinsicContentSize.width }
  }
  var least: CGFloat { fieldLeast + after }
  var most: CGFloat { fieldMost + after }

  override func layout() {
    super.layout()
    let high = field.intrinsicContentSize.height, wide = max(bounds.width - after, 0)
    field.frame = NSRect(x: 0, y: floor((bounds.height - high) / 2), width: wide, height: high)
    var left = wide + apart
    if !count.isHidden { left = count.stand(at: left, inRowOf: bounds.height) }
    for step in steps where !step.isHidden { left = step.stand(at: left, inRowOf: bounds.height) }
  }

  @objc private func goOn() { onStep?(1) }
  @objc private func goBack() { onStep?(-1) }

  func controlTextDidChange(_: Notification) { onWords?() }

  func control(_: NSControl, textView _: NSTextView, doCommandBy command: Selector) -> Bool {
    switch command {
    case #selector(NSResponder.insertNewline(_:)):
      onStep?(NSApp.currentEvent?.modifierFlags.contains(.shift) == true ? -1 : 1)
    case #selector(NSResponder.cancelOperation(_:)):
      field.stringValue = ""
      onWords?()
      onDone?()
    default: return false
    }
    return true
  }
}
