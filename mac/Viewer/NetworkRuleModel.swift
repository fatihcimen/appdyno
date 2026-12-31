// A rule of the Network window as the fields of its form. The parent reads a rule's line into them and writes them as
// one, by the parser an agent's rules go through: this holds what it told, says what is wrong with a field before
// anything is sent, and never reads or writes a line itself.
import AppKit

/// What a rule asks of a request past its address, in the words of the wire.
enum RuleConditionKind: String, CaseIterable {
  case query, header, text, value, operation
  var isNamed: Bool { self != .text && self != .operation }
}

/// What a rule changes: of the real answer its status, a value of its body or a header, and a header of the request.
enum RuleChangeKind: String, CaseIterable {
  case value, answer, request, status
  var isNamed: Bool { self != .status }
}

/// A row of a form's list, in the words of the wire: what it is, its name where it has one, and its value.
struct RuleEntry: Equatable {
  var kind = "", name = "", value = ""
}

/// Where in the form something is wrong. A row of a list is named by its place in it.
enum RuleField: Hashable {
  case host, path, condition(Int), status, header(Int), change(Int), changes, to, hold, delay, times

  /// How far down the form it stands: its part, and its row in a list.
  var place: (Int, Int) {
    switch self {
    case .host: (0, 0)
    case .path: (1, 0)
    case .condition(let at): (2, at)
    case .status, .to, .hold: (3, 0)
    case .header(let at), .change(let at): (4, at)
    case .changes: (5, 0)
    case .delay: (6, 0)
    case .times: (7, 0)
    }
  }
}

/// What keeps a rule from being saved, in English: a field still to be filled, or one that says what no rule can.
enum RuleProblem: Equatable {
  case lacks(String), wrong(String)

  /// What is still to be written is in the way too, once a person has tried to save.
  var tried: RuleProblem {
    switch self {
    case .lacks(let says), .wrong(let says): .wrong(says)
    }
  }
}

struct RuleForm: Equatable {
  enum Does: String, CaseIterable { case answer, change, fail, send, pause, wait }

  var method: String?, host = "", path: String?
  var conditions: [RuleEntry] = []
  var does = Does.answer
  var status: String?, headers: [RuleEntry] = [], body: String?, file: String?
  var changes: [RuleEntry] = []
  var fail: String?, to: String?, pausesAnswer = false, holdMs: String?
  var delayMs: String?, times: String?
  /// The words of the rule the form has no field for, as its line has them: shown, and handed back as they came.
  var also: [String] = [], byPattern = false

  /// What is told of a rule is a form only where every word of it has a place here: one a newer parent has a word more
  /// of is none, so that it is shown as its text and nothing of it is lost by saving it.
  init?(_ told: Any?) {
    guard let told = told as? NSDictionary, let host = told["host"] as? String else { return nil }
    guard let does = (told["does"] as? String).flatMap(Does.init(rawValue:)) else { return nil }
    self.init()
    let text = { (key: String) in told[key] as? String }
    (method, self.host, path, self.does) = (text("method"), host, text("path"), does)
    (status, body, file, fail, to) = (text("status"), text("body"), text("file"), text("fail"), text("to"))
    (holdMs, delayMs, times) = (text("holdMs"), text("delayMs"), text("times"))
    pausesAnswer = text("at") == "answer"
    conditions = Self.entries(told["conditions"])
    headers = Self.entries(told["headers"])
    changes = Self.entries(told["changes"])
    also = told["also"] as? [String] ?? []
    byPattern = told["byPattern"] as? Bool ?? false
    if self.told != told || conditions.contains(where: { RuleConditionKind(rawValue: $0.kind) == nil }) { return nil }
    if changes.contains(where: { RuleChangeKind(rawValue: $0.kind) == nil }) { return nil }
  }

  init() {}

  /// A new one: it answers 200, and lacks only what it answers.
  static var fresh: RuleForm {
    var form = RuleForm()
    form.status = "200"
    return form
  }

  private static func entries(_ told: Any?) -> [RuleEntry] {
    (told as? [NSDictionary] ?? []).map {
      let text = { (key: String, one: NSDictionary) in one[key] as? String ?? "" }
      return RuleEntry(kind: text("is", $0), name: text("name", $0), value: text("value", $0))
    }
  }

  /// The form as the parent takes it: what it asks of a request, and the fields of what it does alone.
  var told: NSDictionary {
    let all = NSMutableDictionary(dictionary: ["host": host, "does": does.rawValue])
    let put = { (key: String, value: Any?) in if let value { all[key] = value } }
    let list = { (rows: [NSDictionary]) in rows.isEmpty ? nil : rows }
    put("method", method)
    put("path", path)
    put("conditions", list(conditions.map { Self.row($0, named: RuleConditionKind(rawValue: $0.kind)?.isNamed) }))
    switch does {
    case .answer:
      put("status", status)
      put("headers", list(headers.map { ["name": $0.name, "value": $0.value] }))
      put("body", file == nil ? body : nil)
      put("file", file)
    case .change:
      put("changes", list(changes.map { Self.row($0, named: RuleChangeKind(rawValue: $0.kind)?.isNamed) }))
    case .fail: put("fail", fail)
    case .send: put("to", to)
    case .pause:
      put("at", pausesAnswer ? "answer" : "request")
      put("holdMs", holdMs)
    case .wait: break
    }
    put("delayMs", delayMs)
    put("times", times)
    put("also", also.isEmpty ? nil : also)
    put("byPattern", byPattern ? true : nil)
    return all
  }

  private static func row(_ one: RuleEntry, named: Bool?) -> NSDictionary {
    named == true ? ["is": one.kind, "name": one.name, "value": one.value] : ["is": one.kind, "value": one.value]
  }
}

/// What the window can tell of a form as a person types in it. The parent has the last word of the rest.
extension RuleForm {
  var problems: [RuleField: RuleProblem] {
    var found: [RuleField: RuleProblem] = [:]
    let host = host.trimmed
    if host.isEmpty { found[.host] = .lacks("Write a host, or * for every host") }
    if host.contains("/") { found[.host] = .wrong("The path has its own field") }
    if let path = path?.trimmed, !path.isEmpty, !path.hasPrefix("/") { found[.path] = .wrong("A path starts with /") }
    for (at, one) in conditions.enumerated() { found[.condition(at)] = Self.problem(asking: one) }
    if !Self.whole(delayMs, 0...600_000) { found[.delay] = .wrong("A whole number up to 600,000") }
    if !Self.whole(times, 1...1_000_000) { found[.times] = .wrong("A whole number from 1") }
    if times?.trimmed.isEmpty == true { found[.times] = .lacks("Write how many times") }
    if does == .wait, (delayMs ?? "").trimmed.isEmpty { found[.delay] = .lacks("Write how long it waits") }
    return found.merging(ofDeed) { first, _ in first }
  }

  /// What is wrong with the fields of what it does.
  private var ofDeed: [RuleField: RuleProblem] {
    var found: [RuleField: RuleProblem] = [:]
    switch does {
    case .answer:
      if (status ?? "").isEmpty, headers.isEmpty, body == nil, file == nil { found[.status] = .lacks("Write a status") }
      if !Self.whole(status, 100...599) { found[.status] = Self.noStatus }
      for (at, one) in headers.enumerated() { found[.header(at)] = Self.problem(naming: one.name) }
    case .change:
      let asks = changes.contains { $0.kind != RuleChangeKind.status.rawValue }
      if !asks { found[.changes] = .lacks("Add a value or a header to change") }
      for (at, one) in changes.enumerated() { found[.change(at)] = Self.problem(changing: one) }
    case .send:
      if (to ?? "").trimmed.isEmpty { found[.to] = .lacks("Write a host") }
    case .pause:
      if !Self.whole(holdMs, 1_000...600_000) { found[.hold] = .wrong("From 1 to 600 seconds") }
    case .fail, .wait: break
    }
    return found
  }

  private static let noStatus = RuleProblem.wrong("A status is from 100 to 599")

  /// Nothing written is no wrong number.
  private static func whole(_ said: String?, _ range: ClosedRange<Int>) -> Bool {
    guard let said = said?.trimmed, !said.isEmpty else { return true }
    return Int(said).map(range.contains) ?? false
  }

  private static func problem(naming header: String) -> RuleProblem? {
    if header.contains(":") { return .wrong("A header's name has no colon") }
    return header.trimmed.isEmpty ? .lacks("Write the header's name") : nil
  }

  private static func problem(at path: String) -> RuleProblem? {
    let words = "Write where the value is, as items[0].name"
    return path.trimmed.isEmpty ? .lacks(words) : path.contains("=") ? .wrong(words) : nil
  }

  private static func problem(asking one: RuleEntry) -> RuleProblem? {
    switch RuleConditionKind(rawValue: one.kind) {
    case .query: return one.name.isEmpty ? .lacks("Write the query item's name") : nil
    case .header: return problem(naming: one.name)
    case .text: return one.value.isEmpty ? .lacks("Write the text to look for") : nil
    case .value: return problem(at: one.name)
    case .operation:
      let words = "Write the operation's name, as GetCart", name = one.value.trimmed
      let reads = name.range(of: "^[_A-Za-z][_0-9A-Za-z]*$", options: .regularExpression) != nil
      return reads ? nil : name.isEmpty ? .lacks(words) : .wrong(words)
    case nil: return nil
    }
  }

  private static func problem(changing one: RuleEntry) -> RuleProblem? {
    switch RuleChangeKind(rawValue: one.kind) {
    case .status: return one.value.trimmed.isEmpty || !whole(one.value, 100...599) ? noStatus : nil
    case .value: return problem(at: one.name)
    case .answer, .request: return problem(naming: one.name)
    case nil: return nil
    }
  }
}

/// A rule as a person reads it: what it takes, and what then happens.
extension RuleForm {
  /// The ways a request fails, each by the op's word and by its name here.
  static let fails = [
    ("offline", "Offline"), ("timeout", "Timeout"), ("reset", "Connection Lost"), ("dns", "No Such Host"),
    ("tls", "TLS Failure"), ("stall", "Stall After Headers"), ("cut", "Cut Off Half Way")
  ]

  /// The request it takes, as its method and its path say it: by its host where it names no path.
  var takes: String { asked(of: path ?? hosts) }

  private var hosts: String { host.trimmed == "*" && !byPattern ? MVWord("Every request") : host.trimmed }

  private func asked(of place: String) -> String {
    let asks = conditions.map { one in
      switch RuleConditionKind(rawValue: one.kind) {
      case .query: "\(one.name)=\(one.value)"
      case .header: "\(one.name): \(one.value)"
      case .value: "\(one.name) = \(one.value)"
      case .text: "“\(one.value)”"
      case .operation, nil: one.value
      }
    }
    let shown = [method, place, asks.isEmpty ? nil : "(\(asks.joined(separator: ", ")))"].compactMap { $0 } + also
    return shown.joined(separator: " ")
  }

  /// The whole of it in the window's language, the rule's own words as they are.
  var sentence: String { sentence(of: takes) }

  /// The same of a rule by itself, with no line under it that says its host: the whole of the address it takes.
  var effect: String { sentence(of: asked(of: path.map { host.trimmed + $0 } ?? hosts)) }

  private func sentence(of takes: String) -> String {
    var says = [MVFormat(deed.words, [takes] + deed.with)]
    if does != .wait, let wait = delayMs.flatMap(Double.init), wait > 0 {
      says.append(MVFormat("after %@", [MVNetworkTook(wait)]))
    }
    if let times { says.append(times == "1" ? MVWord("only once") : MVFormat("the first %@ times", [times])) }
    return says.joined(separator: ", ")
  }

  private var deed: (words: String, with: [String]) {
    switch does {
    case .answer: ("%@ answers %@", [status ?? "200"])
    case .change: ("%@ is changed: %@", [changes.map { $0.name.isEmpty ? $0.value : $0.name }.joined(separator: ", ")])
    case .fail: ("%@ fails: %@", [MVNetworkFailWord(fail ?? "")])
    case .send: ("%@ goes to %@", [to ?? ""])
    case .pause: (pausesAnswer ? "%@ is paused before its response" : "%@ is paused before it is sent", [])
    case .wait: ("%@ waits %@", [MVNetworkTook(delayMs.flatMap(Double.init) ?? 0)])
    }
  }
}
