// What a GraphQL request asks, from the JSON body it was sent in: its operation by name, and its query with the line
// breaks a person reads it by, as an app may send it with none.
import Foundation

struct GraphQL {
  /// As `query GetCart`.
  let operation: String
  let query: String

  /// Longer than this, a body is not looked in for one.
  private static let most = 262_144
  private static let kinds = ["query", "mutation", "subscription"]

  init?(_ text: NSString) {
    guard text.length <= Self.most, text.range(of: "\"query\"").location != NSNotFound,
      let body = JsonBody(text), body.values[0].kind == .object
    else { return nil }
    let held = body.held(by: 0)
    let said = { (key: String) -> String? in
      held.first { body.key($0) == key && body.values[$0].kind == .text }.map { body.copied($0) }
    }
    guard let query = said("query")?.trimmed, let first = query.split(whereSeparator: { !$0.isLetter }).first,
      query.hasPrefix("{") || (Self.kinds + ["fragment"]).contains(String(first))
    else { return nil }
    let begins = Self.kinds.contains { query.hasPrefix($0) }
    let after = query.dropFirst(first.count).drop { $0 == " " }.prefix { $0.isLetter || $0.isNumber || $0 == "_" }
    let named = said("operationName") ?? (begins ? String(after) : "")
    let kind = begins ? String(first) : "query"
    operation = named.isEmpty ? kind : "\(kind) \(named)"
    self.query = query.contains("\n") ? query : Self.setOut(query)
  }

  /// One field to a line, two spaces in for each brace around it; what stands in round brackets, as it is.
  static func setOut(_ query: String) -> String {
    var out = "", depth = 0, before = "", last = ""
    let line = { "\n" + String(repeating: "  ", count: max(depth, 0)) }
    for one in tokens(query) {
      switch one {
      case "{":
        out += out.isEmpty ? "{" : last == "{" || last == "}" ? line() + "{" : " {"
        depth += 1
      case "}":
        depth -= 1
        out += line() + "}"
      default:
        // an alias and its field, a directive, a fragment and its type stand on one line
        let joined = one == ":" || one.hasPrefix("(") || (last == "..." && one != "on")
        let named = last == "on" && before == "..."
        let follows = one.hasPrefix("@") || [":", "..."].contains(last) || named || depth == 0
        let starts = ["{", "}"].contains(last) || last.hasPrefix("#") || !follows
        out += out.isEmpty || joined ? "" : starts ? line() : " "
        out += one
      }
      (before, last) = (last, one)
    }
    return out
  }

  /// Its words and its marks: a comment to its line's end, all in round brackets, `...`, and a directive, each as one.
  private static func tokens(_ query: String) -> [String] {
    let text = query as NSString, one = ##"#[^\n]*|\((?:"(?:[^"\\]|\\.)*"|[^()"])*\)|\.\.\.|@?[\w$]+|[^\s,]"##
    let whole = NSRange(location: 0, length: text.length)
    let found = try? NSRegularExpression(pattern: one).matches(in: query, range: whole)
    return found.map { $0.map { text.substring(with: $0.range) } } ?? []
  }
}
