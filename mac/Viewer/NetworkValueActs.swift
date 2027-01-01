// What a person does with one value of a JSON body, from the menu it opens in the tree or in the text, and from the
// menu bar while the tree has the keyboard: copies it, its path or both it and its key; lists the requests that hold
// it; and has the next answer give another in its place.
import AppKit

@MainActor final class JsonActs: NSObject, NSMenuItemValidation {
  var body: JsonBody?
  /// The value a menu opened on, or the one chosen.
  var value: Int?
  /// Its body came back: an answer's value is one a rule can change.
  var isAnswer = false
  /// Why no rule can be made now, or that one can: as the window's own Answer It Yourself says it.
  var whyNoRule: (() -> String?)?
  var onOnly: ((String) -> Void)?
  var onField: ((_ name: String, _ field: [String: String]) -> Void)?
  var onAnswer: ((_ path: String) -> Void)?

  /// The acts in their groups, each with its words; the first of a group has its symbol.
  private static let groups: [(symbol: String, acts: [(act: Selector, words: String)])] = [
    ("doc.on.doc", [
      (#selector(copyValue), "Copy Value"), (#selector(copyPath), "Copy Path"),
      (#selector(copyKeyAndValue), "Copy Key and Value")
    ]),
    ("line.3.horizontal.decrease.circle", [
      (#selector(showOnlyValue), "Show Only Requests With This Value"), (#selector(addCondition), "Add as Condition"),
      (#selector(showAsColumn), "Show as Column")
    ]),
    ("arrow.triangle.turn.up.right.diamond", [(#selector(answerWithValue), "Answer With Another Value…")])
  ]

  /// Aimed at `target`, or with none at whatever has the keyboard.
  static func menuItems(_ target: AnyObject?) -> [NSMenuItem] {
    var items: [NSMenuItem] = []
    for (symbol, acts) in groups {
      if !items.isEmpty { items.append(.separator()) }
      for (at, one) in acts.enumerated() {
        let item = NSMenuItem(title: MVWord(one.words), action: one.act, keyEquivalent: "")
        item.identifier = NSUserInterfaceItemIdentifier(String(NSStringFromSelector(one.act).dropLast()))
        item.target = target
        if at == 0 { item.image = MVSystemSymbol(symbol, nil) }
        items.append(item)
      }
    }
    return items
  }

  private var chosen: (body: JsonBody, at: Int)? {
    guard let body, let value, body.values.indices.contains(value) else { return nil }
    return (body, value)
  }

  /// Why an act does not work on the value chosen, in English; nil where it does.
  private func whyOff(_ act: Selector?) -> String? {
    guard let (body, at) = chosen else { return "Choose a value first" }
    let one = body.values[at], hidden = one.kind == .hidden
    switch act {
    case #selector(copyPath):
      return body.path(at) == nil ? "A key on its way cannot stand in a path" : at == 0 ? "This is the whole body" : nil
    case #selector(showOnlyValue):
      return hidden ? "Its value is hidden" : one.kind == .object || one.kind == .list ? "It holds other values" : nil
    case #selector(addCondition), #selector(showAsColumn):
      if at == 0 { return "This is the whole body" }
      return pathReads(body.shownPath(at)) ? nil : "A key on its way cannot stand in a path"
    case #selector(answerWithValue):
      if !isAnswer { return "A rule changes an answer, not what was sent" }
      if at == 0 { return "This is the whole body" }
      return body.path(at) == nil ? "A key on its way cannot stand in a path" : whyNoRule?()
    default: return nil
    }
  }

  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    let why = whyOff(item.action)
    item.toolTip = why.map(MVWord)
    return why == nil
  }

  private func act(_ named: Selector, _ does: (JsonBody, Int) -> Void) {
    if let (body, at) = chosen, whyOff(named) == nil { does(body, at) }
  }

  @objc func copy(_: Any?) { copyValue(nil) }

  @objc func copyValue(_: Any?) {
    act(#selector(copyValue)) { body, at in MVCopyText(body.copied(at), MVPlaceBoard()) }
  }

  @objc func copyPath(_: Any?) {
    act(#selector(copyPath)) { body, at in MVCopyText(body.path(at) ?? "", MVPlaceBoard()) }
  }

  /// As JSON writes the two; a list's value goes by no key.
  @objc func copyKeyAndValue(_: Any?) {
    act(#selector(copyKeyAndValue)) { body, at in
      let key = body.values[at].key.map { body.source.substring(with: $0) + ": " } ?? ""
      MVCopyText(key + body.written(at), MVPlaceBoard())
    }
  }

  @objc func showOnlyValue(_: Any?) {
    act(#selector(showOnlyValue)) { body, at in onOnly?(body.sought(at)) }
  }

  /// Its value at its path; where that is hidden, or holds others, that there is one.
  @objc func addCondition(_: Any?) {
    act(#selector(addCondition)) { body, at in
      let plain = [.text, .number, .word].contains(body.values[at].kind)
      let asks = plain ? ["is": "is", "value": body.copied(at)] : ["is": "there"]
      onField?("networkWhere", asks.merging(["field": "json", "name": body.shownPath(at)]) { $1 })
    }
  }

  /// What stands at its path in every request, as a column of the list.
  @objc func showAsColumn(_: Any?) {
    act(#selector(showAsColumn)) { body, at in
      onField?("networkColumn", ["field": "json", "name": body.shownPath(at)])
    }
  }

  @objc func answerWithValue(_: Any?) {
    act(#selector(answerWithValue)) { body, at in onAnswer?(body.path(at) ?? "") }
  }
}

@_cdecl("MVJsonTreeItems") @MainActor func jsonTreeItems(_ target: AnyObject?) -> [NSMenuItem] {
  JsonActs.menuItems(target)
}
