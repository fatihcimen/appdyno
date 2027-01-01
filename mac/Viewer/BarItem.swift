// A toolbar's item that holds one button is heard by that button's words, as they are now.
import AppKit

/// What the one button a view holds and shows says, where it holds one and nothing else.
@MainActor private func said(by view: NSView?) -> String? {
  let shown = (view as? NSStackView)?.arrangedSubviews.filter { !$0.isHidden } ?? [view].compactMap { $0 }
  guard shown.count == 1, let button = shown[0] as? NSButton, !(button is NSPopUpButton) else { return nil }
  let words = button.accessibilityLabel() ?? ""
  return words.isEmpty ? nil : words
}

@objc @implementation extension MVHeardItem {
  override open var label: String {
    get { MainActor.assumeIsolated { said(by: view) } ?? super.label }
    set { super.label = newValue }
  }
}

@objc @implementation extension MVHeardGroup {
  override open var label: String {
    get { MainActor.assumeIsolated { subitems.count == 1 ? said(by: subitems[0].view) : nil } ?? super.label }
    set { super.label = newValue }
  }
}
