// A cURL command read into the parts of a request, as a person pastes one in the address of a new request: what a
// shell would make of its words, and what curl would send of them. What the form cannot send is named, never guessed.
import Foundation

/// A request as the command has it, and the options of it that the form has no place for.
struct CurlRequest {
  var draft = RequestDraft()
  var leftOut: [String] = []

  /// What was made of the command, in a person's own language.
  @MainActor var says: String {
    if leftOut.isEmpty { return MVWord("Filled in from the cURL command") }
    return MVFormat(
      "Filled in from the cURL command, without %@, which cannot be sent from here", [leftOut.joined(separator: ", ")])
  }
}

/// The command among what was pasted, or after the address it was pasted behind; nil where there is none, or none with
/// an address.
func curlRequest(in text: String) -> CurlRequest? {
  guard let from = text.range(of: "curl(\\.exe)?(?=\\s)", options: .regularExpression) else { return nil }
  var reader = CurlReader(words: ShellWords.read(String(text[from.upperBound...])))
  return reader.read()
}

/// The words of one command as a shell reads them, up to where another begins.
private struct ShellWords {
  private let text: [Character]
  private var at = 0

  static func read(_ text: String) -> [String] {
    // a line that goes on ends in a backslash, and its two letters are one in Swift where the file is from Windows
    var words = ShellWords(text: Array(text.replacingOccurrences(of: "\r\n", with: "\n"))), all: [String] = []
    while let word = words.next() { all.append(word) }
    return all
  }

  private init(text: [Character]) { self.text = text }

  private func letter(_ past: Int = 0) -> Character? { at + past < text.count ? text[at + past] : nil }

  private mutating func next() -> String? {
    while let c = letter(), c.isWhitespace || (c == "\\" && letter(1)?.isNewline == true) {
      if c.isNewline { return nil }
      at += c == "\\" ? 2 : 1
    }
    guard let first = letter(), !"|;&<>#".contains(first) else { return nil }
    var word = ""
    while let c = letter(), !c.isWhitespace, !"|;&<>".contains(c) {
      at += 1
      word += piece(c)
    }
    return word
  }

  /// What a letter of a word begins: words in marks, a letter a backslash stands before, or itself.
  private mutating func piece(_ first: Character) -> String {
    switch first {
    case "'": return quoted(by: "'") { _ in nil }
    case "\"": return quoted(by: "\"") { "\"\\$`".contains($0) ? String($0) : $0.isNewline ? "" : nil }
    case "$" where letter() == "'":
      at += 1
      return coded()
    case "\\":
      guard let taken = letter() else { return "" }
      at += 1
      return taken.isNewline ? "" : String(taken)
    default: return String(first)
    }
  }

  /// Up to the mark that closes it: `taken` says what a letter after a backslash stands for, nil where both stand.
  private mutating func quoted(by mark: Character, _ taken: (Character) -> String?) -> String {
    var all = ""
    while let c = letter(), c != mark {
      at += 1
      if mark == "\"", c == "\\", let one = letter(), let said = taken(one) {
        at += 1
        all += said
      } else {
        all.append(c)
      }
    }
    at += 1
    return all
  }

  /// `$'…'`, where a backslash begins a code.
  private mutating func coded() -> String {
    let marks: [Character: String] = [
      "n": "\n", "r": "\r", "t": "\t", "b": "\u{8}", "f": "\u{c}", "a": "\u{7}", "v": "\u{b}", "e": "\u{1b}",
      "0": "\0"
    ]
    let codes: [Character: Int] = ["x": 2, "u": 4, "U": 8]
    var units: [UInt16] = []
    while let c = letter(), c != "'" {
      at += 1
      guard c == "\\", let one = letter() else {
        units += Array(String(c).utf16)
        continue
      }
      at += 1
      if let most = codes[one] {
        var digits = ""
        while digits.count < most, let digit = letter(), digit.isHexDigit {
          digits.append(digit)
          at += 1
        }
        // a letter past the first 65,536 comes as its two halves, each a code of its own
        if let code = UInt32(digits, radix: 16) {
          let whole = Unicode.Scalar(code).map(Character.init) ?? "\u{FFFD}"
          units += code > 0xFFFF ? Array(String(whole).utf16) : [UInt16(code)]
        }
      } else {
        units += Array((marks[one] ?? String(one)).utf16)
      }
    }
    at += 1
    return String(decoding: units, as: UTF16.self)
  }
}

private struct CurlReader {
  let words: [String]

  /// What an option the form takes makes of the request, with its value and its name.
  private typealias Take = @Sendable (inout CurlReader, String, String) -> Void
  /// Those that come with no value.
  private static let bare: [String: Take] = {
    let get: Take = { reader, _, _ in reader.isGet = true }, head: Take = { reader, _, _ in reader.isHead = true }
    return ["-G": get, "--get": get, "-I": head, "--head": head]
  }()
  private static let valued: [String: Take] = {
    let options: [([String], Take)] = [
      (["-X", "--request"], { reader, value, _ in reader.method = value.uppercased() }),
      (["-H", "--header"], { reader, value, _ in reader.header(value) }),
      (["-d", "--data", "--data-ascii", "--data-binary"], { reader, value, name in reader.add(value, name) }),
      (["--data-raw"], { reader, value, _ in reader.data.append(value) }),
      (["--data-urlencode"], { reader, value, name in reader.coded(value, name) }),
      (["--json"], { reader, value, name in
        reader.isJson = true
        reader.add(value, name)
      }),
      (["--url"], { reader, value, _ in reader.address = reader.address ?? value }),
      (["-A", "--user-agent"], { reader, value, _ in reader.put("User-Agent", value) }),
      (["-e", "--referer"], { reader, value, _ in reader.put("Referer", value) }),
      (["-b", "--cookie"], { reader, value, name in reader.cookie(value, name) }),
      (["-u", "--user"], { reader, value, _ in
        reader.put("Authorization", "Basic " + Data(value.utf8).base64EncodedString())
      })
    ]
    return Dictionary(uniqueKeysWithValues: options.flatMap { names, take in names.map { ($0, take) } })
  }()
  /// Those that say how curl goes about it, or what it does with the answer: nothing of the request is theirs.
  private static let passed: Set<String> = [
    "-s", "--silent", "-S", "--show-error", "-L", "--location", "-k", "--insecure", "-v", "--verbose", "-i",
    "--include", "-f", "--fail", "-g", "--globoff", "-N", "--no-buffer", "-O", "--remote-name", "-#",
    "--progress-bar", "--compressed", "--http1.1", "--http2", "--http2-prior-knowledge", "--http3", "-0", "--http1.0",
    "--fail-with-body", "--location-trusted", "--path-as-is", "-4", "--ipv4", "-6", "--ipv6", "--no-progress-meter",
    "-q", "--disable", "-J", "--remote-header-name", "--tcp-nodelay", "--no-keepalive", "--ssl-reqd", "--tlsv1.2",
    "--tlsv1.3"
  ]
  private static let passedWithValue: Set<String> = [
    "-o", "--output", "-w", "--write-out", "-m", "--max-time", "--connect-timeout", "--retry", "--retry-delay",
    "--retry-max-time", "--max-redirs", "-D", "--dump-header", "-c", "--cookie-jar", "--trace", "--trace-ascii",
    "--stderr", "--limit-rate", "--keepalive-time"
  ]
  /// Those the form has no place for, that come with a value: it is no address.
  private static let leftWithValue: Set<String> = [
    "-F", "--form", "--form-string", "-T", "--upload-file", "-x", "--proxy", "-U", "--proxy-user", "-E", "--cert",
    "--key", "--cacert", "--capath", "--resolve", "--connect-to", "--interface", "-K", "--config", "-r", "--range",
    "-C", "--continue-at", "-z", "--time-cond", "--unix-socket", "--oauth2-bearer", "--aws-sigv4", "--socks5",
    "--socks5-hostname", "--noproxy", "-Q", "--quote", "-t", "--telnet-option", "-y", "-Y", "-P", "--ciphers",
    "--proto", "--proto-default", "--url-query", "--request-target", "--variable", "--expand-url", "--expand-data"
  ]

  private var out = CurlRequest()
  private var method: String?, address: String?, headers: [RuleEntry] = [], data: [String] = []
  private var isGet = false, isHead = false, isJson = false

  init(words: [String]) { self.words = words }

  mutating func read() -> CurlRequest? {
    var left = words[...]
    while let word = left.popFirst() {
      if word == "--" { continue }
      guard word.count > 1, word.hasPrefix("-") else {
        address = address ?? word
        continue
      }
      if word.hasPrefix("--") { take(word, value: nil, from: &left) } else { takeShort(word, from: &left) }
    }
    return finished()
  }

  /// `-sSLX POST` and `-XPOST`: letters in one word, the first that has a value taking the rest of it.
  private mutating func takeShort(_ word: String, from left: inout ArraySlice<String>) {
    var letters = word.dropFirst()
    while let letter = letters.popFirst() {
      let name = "-\(letter)"
      let rest = hasValue(name) && !letters.isEmpty ? String(letters) : nil
      take(name, value: rest, from: &left)
      if hasValue(name) { break }
    }
  }

  private func hasValue(_ name: String) -> Bool {
    Self.valued[name] != nil || Self.passedWithValue.contains(name) || Self.leftWithValue.contains(name)
  }

  private mutating func take(_ name: String, value: String?, from left: inout ArraySlice<String>) {
    let value = hasValue(name) ? value ?? left.popFirst() ?? "" : ""
    if let take = Self.valued[name] ?? Self.bare[name] {
      take(&self, value, name)
    } else if !Self.passed.contains(name), !Self.passedWithValue.contains(name) {
      leave(name)
    }
  }

  /// A body of a file's name is that file's, which is not read here.
  private mutating func add(_ value: String, _ name: String) {
    if value.hasPrefix("@") { leave("\(name) \(value)") } else { data.append(value) }
  }

  /// With no `=` in it, it is a file's name.
  private mutating func cookie(_ value: String, _ name: String) {
    if value.contains("=") { put("Cookie", value) } else { leave("\(name) \(value)") }
  }

  private mutating func leave(_ name: String) {
    if !out.leftOut.contains(name) { out.leftOut.append(name) }
  }

  /// A header with no value is one curl takes out, and `Name;` one it sends empty, which no request here can have. How
  /// long the body is, this Mac says itself.
  private mutating func header(_ line: String) {
    if line.hasPrefix("@") { leave("-H \(line)") }
    guard !line.hasPrefix("@"), let colon = line.firstIndex(of: ":") else { return }
    let name = String(line[..<colon]).trimmed, value = String(line[line.index(after: colon)...]).trimmed
    if !value.isEmpty, !name.isEmpty, name.lowercased() != "content-length" { put(name, value) }
  }

  /// One header to a name, the last of them; but cookies add up.
  private mutating func put(_ name: String, _ value: String) {
    guard let at = headers.firstIndex(where: { $0.name.lowercased() == name.lowercased() }) else {
      headers.append(RuleEntry(name: name, value: value))
      return
    }
    headers[at].value = name.lowercased() == "cookie" ? "\(headers[at].value); \(value)" : value
  }

  /// `--data-urlencode`: the words after the name are coded, and the name goes as it is.
  private mutating func coded(_ value: String, _ option: String) {
    let mark = value.firstIndex { $0 == "=" || $0 == "@" }
    if let mark, value[mark] == "@" {
      leave("\(option) \(value)")
      return
    }
    let name = mark.map { String(value[..<$0]) } ?? ""
    let words = mark.map { String(value[value.index(after: $0)...]) } ?? value
    let plain = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
    let code = words.addingPercentEncoding(withAllowedCharacters: plain) ?? words
    data.append(name.isEmpty ? code : "\(name)=\(code)")
  }

  private func has(_ name: String) -> Bool { headers.contains { $0.name.lowercased() == name } }

  private mutating func finished() -> CurlRequest? {
    guard var url = address, !url.isEmpty else { return nil }
    if url.range(of: "^[a-zA-Z][a-zA-Z0-9+.-]*://", options: .regularExpression) == nil { url = "http://" + url }
    let body = data.joined(separator: isJson ? "" : "&")
    if isGet, !data.isEmpty {
      let hash = url.firstIndex(of: "#") ?? url.endIndex
      url.insert(contentsOf: (url[..<hash].contains("?") ? "&" : "?") + body, at: hash)
    }
    let sends = !isGet && !data.isEmpty
    if sends, !has("content-type") {
      put("Content-Type", isJson ? "application/json" : "application/x-www-form-urlencoded")
    }
    if isJson, !has("accept") { put("Accept", "application/json") }
    out.draft.url = url
    out.draft.method = method ?? (isHead ? "HEAD" : sends ? "POST" : "GET")
    out.draft.headerRows = headers
    out.draft.body = sends ? body : ""
    return out
  }
}
