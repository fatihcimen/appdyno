// What a person does with a difference the Design pane lists: its node opened in Figma, the difference copied, and a
// comment they write, posted in Figma pinned to the node, on their Post alone. A comment is offered only where the
// token was saved with the scope to write one; what Figma refuses is said in the sheet, and the words written stay as
// written.
import AppKit

private let sheetWide = 440.0, sheetTall = 260.0, sheetInset = 20.0
/// The scope Figma asks of a token that writes a comment.
private let commentScope = "file_comments:write"

/// The difference chosen, said whole, and what may be done with it.
final class DesignCard: NSStackView {
  let title = MVWrappedText("", .strong), words = MVPaneNote("")
  private let open = MVPlaceButton("Open in Figma", "designOpen", NSNull(), #selector(MVDesignPane.openInFigma(_:)))
  let copy = MVPlaceButton("Copy", "designCopy", NSNull(), #selector(MVDesignPane.copyDifference))
  private let comment = MVPlaceButton(
    "Comment in Figma…", "designComment", NSNull(), #selector(MVDesignPane.commentInFigma(_:)))
  private var one: DesignDifference?
  var offersComment: Bool { !comment.isHidden }

  init() {
    super.init(frame: .zero)
    words.maximumNumberOfLines = 0
    words.isSelectable = true
    for said in [title, words] { MVHoldContent(said) }
    copy.toolTip = MVWord("Copies what the comparison says of it, its node and its element")
    comment.toolTip = MVWord("Pins a comment you write to its node, for everyone who opens the file")
    let column = MVPaneStack([title, words, MVPaneFoot([open, copy], [comment])], 6)
    column.setHuggingPriority(.init(1), for: .horizontal)
    MVPinEdges(MVCardInset(column, 8, 12), self)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  func act(_ pane: MVDesignPane) { for button in [open, copy, comment] { button.target = pane } }

  func show(_ one: DesignDifference?) {
    self.one = one
    isHidden = one == nil
    if let one {
      title.stringValue = "\(MVWord(one.kind.word)): “\(one.label ?? "")”"
      let node = one.node.map { MVFormat("Node %@", [$0]) }
      words.stringValue = [MVCapitalized(one.says), one.sure, node].compactMap { $0 }.joined(separator: "\n")
    }
    enable()
  }

  /// What may be done with it, as it and the token stand.
  func enable() {
    let link = one?.link
    open.isEnabled = link != nil
    open.toolTip = MVWord(link == nil ? "Its frame came with no Figma link" : "Opens its node in Figma")
    copy.isEnabled = one != nil
    // never offered before the parent has said the token has the scope: Figma tells no one a token's scopes
    let figma = MVFigma.shared
    comment.isHidden = !(link != nil && figma.known && figma.saved && figma.hasScope(commentScope))
  }
}

/// The sheet a comment is written in: Esc and Cancel close it, ⌘Return and Post post it, Return adds a line.
private final class CommentSheet: NSWindow {
  let answer = MVAnswerView()
  let post = NSButton(title: MVWord("Post"), target: nil, action: #selector(MVDesignPane.postComment(_:)))
  private(set) var text: NSTextView?
  /// The node it is posted to: the pane may show another comparison by then.
  let link: String?

  /// Of one difference, and the device it was seen on.
  init(_ one: DesignDifference, seenOn device: String) {
    link = one.link
    let size = NSSize(width: sheetWide, height: sheetTall), box = NSRect(origin: .zero, size: size)
    super.init(contentRect: box, styleMask: [.titled, .resizable], backing: .buffered, defer: true)
    isReleasedWhenClosed = false
    contentMinSize = size
    let label = one.label ?? ""
    let title = MVContentText(MVFormat("Comment on “%@” in Figma", [label]), .strong)
    let well = NSTextView.scrollableTextView()
    well.borderType = .bezelBorder
    well.setContentHuggingPriority(.init(1), for: .vertical)
    text = well.documentView as? NSTextView
    text?.identifier = .init("designCommentText")
    text?.setAccessibilityLabel(MVWord("Comment"))
    text?.isRichText = false
    text?.font = .systemFont(ofSize: NSFont.systemFontSize)
    // the words a comment starts with, the person's to change: what stands apart, and the screen it was seen on
    text?.string = MVFormat("“%@”: %@. Seen on %@.", [label, one.says, device])
    let pinned = MVFormat("Pinned to node %@ of the design. Everyone who can open the file reads it.", [one.node ?? ""])
    let cancel = NSButton(title: MVWord("Cancel"), target: self, action: #selector(cancel(_:)))
    cancel.identifier = .init("designCommentCancel")
    cancel.keyEquivalent = "\u{1b}"
    post.identifier = .init("designCommentPost")
    // Return writes a line, so ⌘↩ posts, and AppKit draws only Return's button as the main one
    post.bezelColor = .controlAccentColor
    post.keyEquivalent = "\r"
    post.keyEquivalentModifierMask = .command
    let column = MVPaneStack([title, well, MVPaneNote(pinned), answer, MVPaneFoot([], [cancel, post])], 10)
    column.edgeInsets = NSEdgeInsets(top: sheetInset, left: sheetInset, bottom: sheetInset, right: sheetInset)
    contentView = column
  }

  @objc func cancel(_: Any?) { sheetParent?.endSheet(self) }
}

@objc(Acts) @implementation extension MVDesignPane {
  /// Each row offers what its card does, to a secondary click and to a screen reader: Open in Figma and Copy, of that
  /// row.
  final func offerOnRows() {
    let menu = NSMenu()
    menu.addItem(withTitle: MVWord("Open in Figma"), action: #selector(openRow), keyEquivalent: "").target = self
    menu.addItem(withTitle: MVWord("Copy"), action: #selector(copyRow), keyEquivalent: "").target = self
    list.rowMenu = menu
    list.rowActions = { [weak self] row in
      guard let self, let one = difference(at: row.key) else { return [] }
      let act = { [weak self] (name: String, does: @escaping (MVDesignPane) -> Void) in
        NSAccessibilityCustomAction(name: MVWord(name)) { [weak self] in
          guard let self, chooseRow(row.key) else { return false }
          does(self)
          return true
        }
      }
      let copy = act("Copy") { $0.copyDifference(nil) }
      return one.link == nil ? [copy] : [act("Open in Figma") { $0.openInFigma(nil) }, copy]
    }
  }

  /// That row chosen, as a click on it chooses it, for its card's buttons to act on; none where it is no difference.
  private final func chooseRow(_ key: String?) -> Bool {
    if difference(at: key) == nil { return false }
    choose(key)
    return true
  }

  private func openRow() { if chooseRow(list.clickedKey) { openInFigma(nil) } }
  private func copyRow() { if chooseRow(list.clickedKey) { copyDifference(nil) } }

  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    let one = difference(at: list.clickedKey)
    return item.action == #selector(openRow) ? one?.link != nil : one != nil
  }

  func openInFigma(_: Any?) { if let link = chosenDifference?.link { MVOpenOutside(link) } }

  func copyDifference(_: Any?) {
    guard let one = chosenDifference else { return }
    MVCopyText([one.line ?? "", one.link].compactMap { $0 }.joined(separator: "\n"), MVPlaceBoard())
    MVSayCopied(card.copy)
  }

  private final var writing: CommentSheet? { window?.attachedSheet as? CommentSheet }
  var commentSheet: NSWindow? { writing }
  var commentWords: String { writing?.text?.string ?? "" }

  func commentInFigma(_: Any?) {
    guard let one = chosenDifference, one.link != nil, card.offersComment, writing == nil, let window else { return }
    let sheet = CommentSheet(one, seenOn: Told(compared).words("device") ?? "")
    sheet.post.target = self
    window.beginSheet(sheet)
    sheet.makeFirstResponder(sheet.text)
  }

  /// Only here, on a person's Post: the words they left, to the node of the difference the sheet names, once.
  func postComment(_: Any?) {
    guard let sheet = writing, let link = sheet.link, !sheet.answer.waiting else { return }
    let words = commentWords.trimmed
    if words.isEmpty {
      sheet.answer.tell(MVWord("Write a comment first"), what: "", tone: .failed)
      return
    }
    sheet.post.isEnabled = false
    sheet.answer.sending(MVWord("Posting in Figma"))
    MVPaneSend(self, ["op": "control", "name": "designComment", "link": link, "message": words])
  }

  /// The parent's word of a comment posted, or why not.
  final func posted(_ answer: [AnyHashable: Any]) {
    let sheet = writing, done = (answer["posted"] as? NSNumber)?.boolValue == true
    guard let sheet, !done else {
      if let sheet { window?.endSheet(sheet) }
      head.show(answer)
      return
    }
    // refused: said where it was asked, and what the person wrote stays for them to post again
    sheet.answer.show(answer)
    sheet.post.isEnabled = true
  }
}
