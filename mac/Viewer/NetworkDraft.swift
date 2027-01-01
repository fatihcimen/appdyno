// What the editor of a request holds, as text: what the parent gave, and what a person made of it. The rows of its
// query and of its headers are read from those texts and written back into them, so that a row left alone stays as it
// was sent.

/// What stands for a hidden value in what the parent shows.
private let hiddenMark = "•••"

extension RuleEntry {
  var isBlank: Bool { name.trimmed.isEmpty && value.trimmed.isEmpty }
}

/// Where in a draft something is wrong. A header is named by its place among the rows.
enum DraftField: Hashable {
  case status, method, url, header(Int), body
}

struct RequestDraft: Equatable {
  var method = "", url = "", status = "", headers = "", body = ""

  init() {}

  /// The parts of a request or of its answer, as the parent gives them.
  init(_ form: [AnyHashable: Any]) {
    let texts = MVHeldTexts(form)
    (method, url, status, headers, body) = (texts[0], texts[1], texts[2], texts[3], texts[4])
  }

  /// This, typed on `was`, as the parent shows the same parts anew: with real values, or with them hidden again.
  func kept(from was: RequestDraft, to now: RequestDraft) -> RequestDraft {
    var all = self
    let parts: [WritableKeyPath<RequestDraft, String>] = [\.method, \.url, \.status, \.headers, \.body]
    for part in parts { all[keyPath: part] = MVKeptEdit(self[keyPath: part], was[keyPath: part], now[keyPath: part]) }
    return all
  }

  /// What the parent takes of it: of an answer its status, of a request its method and its address.
  func form(isAnswer: Bool, isText: Bool) -> [AnyHashable: Any] {
    var form: [AnyHashable: Any] = ["headers": headers]
    if isText { form["body"] = body }
    if isAnswer { form["status"] = status } else { (form["method"], form["url"]) = (method, url) }
    return form
  }

  var isHiding: Bool { [url, headers, body].contains { $0.contains(hiddenMark) } }

  /// Its headers a row each: a line that has no colon is a name alone.
  var headerRows: [RuleEntry] {
    get {
      headers.split(whereSeparator: \.isNewline).filter { !$0.allSatisfy(\.isWhitespace) }.map { line in
        let sides = line.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
        let value = sides.count > 1 ? sides[1] : ""
        return RuleEntry(name: sides[0], value: value.hasPrefix(" ") ? String(value.dropFirst()) : value)
      }
    }
    set { headers = newValue.filter { !$0.isBlank }.map { "\($0.name): \($0.value)" }.joined(separator: "\n") }
  }

  /// Rows where a name holds whole headers, a line each, or a name with its colon: each a row of its own, with the last
  /// of them; nil where none does.
  static func spread(_ rows: [RuleEntry]) -> (rows: [RuleEntry], last: Int)? {
    let holds = { (row: RuleEntry) in
      row.value.isEmpty && (row.name.contains(": ") || row.name.contains(where: \.isNewline))
    }
    guard let at = rows.firstIndex(where: holds) else { return nil }
    var part = RequestDraft()
    part.headers = rows[at].name
    let these = part.headerRows
    return these.isEmpty ? nil : (rows[..<at] + these + rows[(at + 1)...], at + these.count - 1)
  }

  /// What keeps it from being sent, each at its field, in English. `rows` are its headers as they stand in the editor,
  /// the empty ones among them; the parent has the last word of the rest.
  func problems(isAnswer: Bool, shown: RequestDraft, rows: [RuleEntry]) -> [DraftField: String] {
    var found: [DraftField: String] = [:]
    if isAnswer {
      if !MVHeldStatusValid(status) { found[.status] = "Enter an HTTP status from 100 to 599." }
    } else {
      if !MVHeldMethodValid(method) { found[.method] = "Enter an HTTP method, like GET or POST." }
      if !MVHeldAddressValid(url, shown.url) { found[.url] = "Enter a full URL, including the host." }
    }
    for (at, row) in rows.enumerated() where !row.isBlank && !MVHeldMethodValid(row.name) {
      let isNamed = !row.name.trimmed.isEmpty
      found[.header(at)] = isNamed ? "Use letters, digits and hyphens in a header's name" : "Write the header's name"
    }
    // the parent reads a changed body that starts with @ as a file to send
    if body.hasPrefix("@"), body != shown.body {
      found[.body] = "An edited body cannot start with @. The editor accepts text only."
    }
    return found
  }
}

/// An address by its query: each pair as it is written there and as a person reads it.
struct AddressQuery {
  private let before: String, pairs: [String], after: String

  init(_ address: String) {
    let hash = address.firstIndex(of: "#") ?? address.endIndex
    let mark = address[..<hash].firstIndex(of: "?") ?? hash
    before = String(address[..<mark])
    after = String(address[hash...])
    pairs = address[mark..<hash].dropFirst().split(separator: "&").map(String.init)
  }

  var rows: [RuleEntry] { pairs.map(Self.read) }

  /// The address with these rows for its query. One a person left alone is written as it was, letter for letter:
  /// written anew, a server that signs its address would refuse it.
  func address(with rows: [RuleEntry]) -> String {
    var left = pairs
    let query = rows.filter { !$0.isBlank }.map { row in
      if let same = left.firstIndex(where: { Self.read($0) == row }) { return left.remove(at: same) }
      return Self.written(row.name, but: "=") + "=" + Self.written(row.value)
    }
    return before + (query.isEmpty ? "" : "?" + query.joined(separator: "&")) + after
  }

  /// The value of each of the rows as it stands in the address, which is what a search finds it by.
  var writtenValues: [String] {
    pairs.map { pair in pair.firstIndex(of: "=").map { String(pair[pair.index(after: $0)...]) } ?? "" }
  }

  /// A `+` is a space in a query, and one that is meant stands as `%2B`.
  private static func read(_ pair: String) -> RuleEntry {
    let sides = pair.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
      .map { $0.replacingOccurrences(of: "+", with: " ").removingPercentEncoding ?? String($0) }
    return RuleEntry(name: sides[0], value: sides.count > 1 ? sides[1] : "")
  }

  /// Written as an address takes it, a hidden value left as its mark.
  private static func written(_ text: String, but marks: String = "") -> String {
    let taken = CharacterSet.urlQueryAllowed.subtracting(CharacterSet(charactersIn: "&#;+" + marks))
    return text.components(separatedBy: hiddenMark)
      .map { $0.addingPercentEncoding(withAllowedCharacters: taken) ?? $0 }.joined(separator: hiddenMark)
  }
}

extension RuleRows {
  /// A row a person added and has not written in yet is no change.
  func put(_ rows: [RuleEntry]) {
    if entries.filter({ !$0.isBlank }) != rows { entries = rows }
  }

  /// How many of them say something; none where none does.
  var written: String? {
    let all = entries.filter { !$0.isBlank }.count
    return all > 0 ? MVCount(UInt(all)) : nil
  }
}
