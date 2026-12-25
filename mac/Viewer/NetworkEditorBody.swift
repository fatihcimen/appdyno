// The body a person writes in the editor of a request: JSON in the inks the card reads it in, with whether it is whole
// or the line of what is wrong with it, and Format, which sets it out a value to a line.
import AppKit

/// The longest body painted as it is typed, in characters: past it each key would wait for the inks.
private let inkMost = 200_000

final class BodyEditor: NSView, NSTextViewDelegate {
  var onEdit: (() -> Void)?
  /// Esc in it, which would offer to finish a word: whether it was taken.
  var onEscape: (() -> Bool)?
  /// What it says of its text, and Format: they stand on the line of the tabs, over it.
  let says = MVContentText("", .sub)
  let format = MVPlaceButton("Format", "networkHeldFormat", NSNull(), #selector(setOut))
  private(set) var text = NSTextView()

  init() {
    super.init(frame: .zero)
    var well = NSView()
    text = MVNetworkEditor("Request Body", "networkHeldBody", &well)
    text.delegate = self
    MVPinEdges(well, self)
    format.target = self
    format.toolTip = MVWord("Sets the JSON out, a value to a line")
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  var string: String {
    get { text.string }
    set {
      // the same text put in again would lose the place of a person who types in it
      if text.string != newValue { text.string = newValue }
      paint()
    }
  }

  /// What is said while it shows: what is `wrong` with it, or else how its JSON reads.
  func say(shows: Bool, wrong: String?) {
    let read = shows && text.isEditable ? bodyRead(text.string) : nil
    says.stringValue = wrong ?? read?.says ?? ""
    says.toolTip = says.stringValue
    says.textColor = wrong != nil ? MVRed() : read?.isWhole == false ? MVOrange() : MVQuietColor()
    says.isHidden = !shows || says.stringValue.isEmpty
    format.isHidden = read?.isWhole != true || wrong != nil
  }

  /// What cannot be read keeps the inks it had.
  private func paint() {
    let source = text.string as NSString
    guard source.length <= inkMost, let manager = text.layoutManager, let read = JsonBody(source) else { return }
    let all = NSRange(location: 0, length: read.source.length)
    manager.removeTemporaryAttribute(.foregroundColor, forCharacterRange: all)
    let ink = { (color: NSColor, range: NSRange) in
      manager.addTemporaryAttribute(.foregroundColor, value: color, forCharacterRange: range)
    }
    for value in read.values {
      if let key = value.key { ink(MVAccent(), key) }
      if ![.object, .list, .text].contains(value.kind) { ink(jsonInk(value.kind), value.written) }
    }
  }

  @objc private func setOut() {
    guard let read = JsonBody(text.string as NSString) else { return }
    let set = CodeLines(read).text as String, all = NSRange(location: 0, length: read.source.length)
    // as if it were typed, so that Undo takes it back
    if set == text.string || !text.shouldChangeText(in: all, replacementString: set) { return }
    text.textStorage?.replaceCharacters(in: all, with: set)
    text.didChangeText()
  }

  func textDidChange(_: Notification) {
    paint()
    onEdit?()
  }

  func textView(_: NSTextView, doCommandBy command: Selector) -> Bool {
    command == #selector(NSResponder.cancelOperation(_:)) && onEscape?() == true
  }
}
