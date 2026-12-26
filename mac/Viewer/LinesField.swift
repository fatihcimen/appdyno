// The Push form's fields whose words run to lines, Body and Data: each grows with its lines, as many as a few, then
// scrolls, and its plate grows with it. Return begins a line there, which the pane says to the field editor.
import AppKit

/// The most lines a field shows before it scrolls; the least a plate stands, as a field of one line's does, and what it
/// keeps around its field.
private let mostLines = 6.0, plateLeast = 30.0, plateAround = 12.0

final class LinesField: NSTextField {
  /// One named as a pane's fields are, its delegate the pane, which says what Return does in it.
  convenience init(_ name: String, _ placeholder: String, _ label: String, delegate: any NSTextFieldDelegate) {
    self.init(string: "")
    identifier = .init(name)
    placeholderString = MVWord(placeholder)
    setAccessibilityLabel(MVWord(label))
    toolTip = MVWord("Return begins a new line; ⌘Return sends")
    usesSingleLineMode = false
    cell?.wraps = true
    cell?.isScrollable = false
    lineBreakMode = .byWordWrapping
    self.delegate = delegate
    sizeChosen()
    let told = NotificationCenter.default
    told.addObserver(self, selector: #selector(sizeChosen), name: .MVPaneFontsChanged, object: nil)
  }

  /// As tall as its words at its width, while they are typed too: the cell has them only once editing ends.
  override var intrinsicContentSize: NSSize {
    let wide = bounds.width
    guard wide > 0, let measure = cell?.copy() as? NSTextFieldCell, let font else { return super.intrinsicContentSize }
    if let typed = currentEditor() { measure.stringValue = typed.string }
    let room = NSRect(x: 0, y: 0, width: wide, height: .greatestFiniteMagnitude)
    let line = (font.ascender - font.descender + font.leading).rounded(.up)
    let high = min(measure.cellSize(forBounds: room).height, line * mostLines)
    return NSSize(width: NSView.noIntrinsicMetric, height: high.rounded(.up))
  }

  /// Its words at the size a person chose for the panes' text, as a body's and data's lines are read and written.
  @objc private func sizeChosen() {
    font = MVPaneFont(NSFont.systemFontSize, .regular)
    invalidateIntrinsicContentSize()
  }

  override func textDidChange(_ note: Notification) {
    super.textDidChange(note)
    invalidateIntrinsicContentSize()
  }

  override var stringValue: String {
    get { super.stringValue }
    set {
      super.stringValue = newValue
      invalidateIntrinsicContentSize()
    }
  }

  /// Its words wrap anew at another width.
  override func setFrameSize(_ size: NSSize) {
    let other = size.width != frame.width
    super.setFrameSize(size)
    if other { invalidateIntrinsicContentSize() }
  }

  /// It on a plate as the form's other fields are, the plate as tall as its lines.
  func onPlate() -> NSView {
    let plate = MVFieldPlate(self, nil)
    // the plate a field of one line stands on is of one height: this one is as tall as its field's lines
    for fixed in plate.constraints
    where fixed.firstItem === plate && fixed.firstAttribute == .height && fixed.secondItem == nil {
      fixed.isActive = false
    }
    let least = plate.heightAnchor.constraint(equalToConstant: plateLeast)
    least.priority = .defaultLow
    NSLayoutConstraint.activate([
      least, plate.heightAnchor.constraint(greaterThanOrEqualToConstant: plateLeast),
      plate.heightAnchor.constraint(greaterThanOrEqualTo: heightAnchor, constant: plateAround)
    ])
    return plate
  }
}
