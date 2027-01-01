// The path a person writes to values of a JSON body, `$.items[*]['a b'].id`, with or without its `$`, in the words the
// window's conditions and columns take.
import Foundation

/// A place, a key in either quotes, each of them, or a key as it is.
private let step = try? NSRegularExpression(
  pattern: "\\.?(?:\\[(\\d+)\\]|\\[(?:'([^']*)'|(\"(?:[^\"\\\\]|\\\\.)*\"))\\]|(\\[\\*\\]|(?<=\\.)\\*)"
    + "|(?<![\\w$-])([\\w$-]+))")

/// A path's steps, each a key or a place, and nil where it is each of them; none where the words are no path. A `$`
/// that more of a name follows is a letter of it.
private func stepsOf(_ path: String) -> [String?]? {
  let written = path.trimmed, rooted = written == "$" || ["$.", "$["].contains { written.hasPrefix($0) }
  let words = (rooted ? String(written.dropFirst()) : written) as NSString
  var steps: [String?] = [], from = 0
  while from < words.length {
    let rest = NSRange(location: from, length: words.length - from)
    // what stands before is seen: a key begins where none was under way
    let options: NSRegularExpression.MatchingOptions = [.anchored, .withTransparentBounds]
    guard let one = step?.firstMatch(in: words as String, options: options, range: rest) else { return nil }
    let part = { (at: Int) in
      one.range(at: at).location == NSNotFound ? nil : words.substring(with: one.range(at: at))
    }
    if let quoted = part(3) {
      guard let key = jsonUnquoted(quoted) else { return nil }
      steps.append(key)
    } else {
      steps.append(part(4) != nil ? nil : part(1) ?? part(2) ?? part(5))
    }
    from = NSMaxRange(one.range)
  }
  return steps.isEmpty ? nil : steps
}

extension JsonBody {
  /// Every value a path leads to, in their order.
  func led(by path: String) -> [Int] {
    guard let steps = stepsOf(path) else { return [] }
    var led = [0]
    for step in steps { led = led.flatMap { held(by: $0) }.filter { step == nil || key($0) == step } }
    return led
  }
}
