// What the Network window's sidebar has a row for: all the requests, the problems, those that were mocked, are paused
// or pinned, each host, and an iPhone's own services, each by the name what narrows the list knows it by.
import AppKit

/// A host's requests: how many, and how many of them are problems.
struct HostCount: Equatable {
  let name: String
  let count: UInt
  let failed: UInt
}

/// A row, as a person reads it.
struct Source: Equatable {
  /// A part is a kind of what the scope over it is for.
  enum Kind { case scope, part, heading, kept, host, services }
  let kind: Kind
  /// A chip's name, a host's own, a set of conditions' after a space, or a heading's: no two rows have one.
  let name: String
  let words: String
  var symbol = ""
  var count: UInt = 0
  var failed: UInt = 0
  /// The list has none of its requests, as a person asked; and a heading's hosts stand under it.
  var isHidden = false
  var isOpen = false

  var isChoice: Bool { kind == .scope || kind == .part || kind == .kept || kind == .host }

  /// What it says to a screen reader: its words, how many, and what its marks say.
  var said: String {
    if kind == .heading { return words }
    // how many it finds is known only once it is asked for
    if kind == .kept { return words }
    var all = [words, MVFormat(count == 1 ? "%@ request" : "%@ requests", [MVCount(count)])]
    if failed > 0, kind == .host { all.append(problemsSaid(failed)) }
    if isHidden { all.append(MVWord("hidden")) }
    if kind == .services { all.append(MVWord(isOpen ? "open" : "closed")) }
    return all.joined(separator: ", ")
  }
}

/// How many of a host's or a group's requests are problems.
func problemsSaid(_ count: UInt) -> String { MVFormat(count == 1 ? "%@ problem" : "%@ problems", [MVCount(count)]) }

/// The kinds of problems, under them where there are some of each: a list of one says nothing more.
private let faults = [
  (name: "networkCarried", words: "HTTP, network"), (name: "networkInside", words: "GraphQL")
]

/// How requests went, each by its chip's name in the scope bar: the first two always have a row.
private let scopes = [
  (name: "networkAll", words: "All Requests", symbol: "list.bullet"),
  (name: "networkFailed", words: "Problems", symbol: "exclamationmark.triangle"),
  (name: "networkMocked", words: "Answered by a Rule", symbol: "arrow.triangle.turn.up.right.diamond"),
  (name: "networkPaused", words: "Paused", symbol: "pause.circle"),
  (name: "networkKept", words: "Pinned", symbol: "pin")
]

/// Where an iPhone's own services answer, each with every host under it.
private let phoneDomains = [
  "apple.com", "icloud.com", "icloud-content.com", "mzstatic.com", "aaplimg.com", "cdn-apple.com", "apple-dns.net"
]

/// Whether a host is one the phone itself asks, whatever app is open: Apple's own, and those a certificate is checked
/// at.
func isPhoneService(_ host: String) -> Bool {
  let name = host.prefix { $0 != ":" }.lowercased()
  if phoneDomains.contains(where: { name == $0 || name.hasSuffix("." + $0) }) { return true }
  let first = name.prefix { $0 != "." }, letters = first.prefix(while: \.isLetter)
  if first.count == name.count { return false }
  return ["ocsp", "crl"].contains(letters) && first.dropFirst(letters.count).allSatisfy(\.isNumber)
}

extension MVNetworkNarrow {
  /// What is on of how a request went, by its chip's name.
  var scopesOn: [String] {
    let problems = fault == .any ? "networkFailed" : faults[fault.rawValue - 1].name
    return [(failed, problems), (mocked, "networkMocked"), (paused, "networkPaused"), (kept, "networkKept")]
      .compactMap { $0.0 ? $0.1 : nil }
  }

  var host: String? { chosen["host"] as? String }

  /// The row that says it: a host's, whatever else is on beside it; else the one scope on, or all; of two none does. A
  /// set of conditions kept under a name is said by its own, where nothing is on beside it.
  @MainActor var source: String? {
    if let host { return host }
    if scopesOn.isEmpty, let kept = KeptConditions.standing(in: self) { return keptRow(kept) }
    let scopes = scopesOn
    return scopes.count > 1 ? nil : scopes.first ?? "networkAll"
  }
}

/// A kept set's row, by a name no host has.
func keptRow(_ name: String) -> String { " kept " + name }

/// The hosts of a capture, the most asked first and those asked as often by name; the phone's own services apart.
struct SourceHosts {
  private(set) var own: [HostCount] = []
  private(set) var services: [HostCount] = []

  init() {}

  init(_ counts: [String: [NSNumber]], ofPhone: Bool) {
    let all = counts
      .map { HostCount(name: $0.key, count: $0.value.first?.uintValue ?? 0, failed: $0.value.last?.uintValue ?? 0) }
      .sorted {
        if $0.count != $1.count { return $0.count > $1.count }
        return $0.name.localizedStandardCompare($1.name) == .orderedAscending
      }
    services = ofPhone ? all.filter { isPhoneService($0.name) } : []
    own = ofPhone ? all.filter { !isPhoneService($0.name) } : all
  }

  func has(_ host: String) -> Bool { (own + services).contains { $0.name == host } }

  /// Every row as the list is narrowed: what holds nothing has none, unless it is what narrows it.
  func rows(_ counts: [String: NSNumber], _ narrow: MVNetworkNarrow, kept: [String], isOpen: Bool) -> [Source] {
    let chosen = narrow.scopesOn, hidden = Set(narrow.hidden.array.compactMap { $0 as? String })
    let row = { (host: HostCount) in
      Source(
        kind: .host, name: host.name, words: host.name, symbol: "server.rack", count: host.count, failed: host.failed,
        isHidden: hidden.contains(host.name))
    }
    let many = { (name: String) in counts[name]?.uintValue ?? 0 }
    let parts = faults.allSatisfy { many($0.name) > 0 } || faults.contains { chosen.contains($0.name) }
    var rows = scopes.enumerated().flatMap { order, one -> [Source] in
      if order > 1, many(one.name) == 0, !chosen.contains(one.name) { return [] }
      let row = Source(
        kind: .scope, name: one.name, words: MVWord(one.words), symbol: one.symbol, count: many(one.name))
      if one.name != "networkFailed" || !parts { return [row] }
      return [row] + faults.map { Source(kind: .part, name: $0.name, words: MVWord($0.words), count: many($0.name)) }
    }
    if !kept.isEmpty { rows.append(Source(kind: .heading, name: " filters", words: MVWord("Saved Filters"))) }
    rows += kept.map {
      Source(kind: .kept, name: keptRow($0), words: $0, symbol: "line.3.horizontal.decrease.circle")
    }
    let gone = narrow.host.flatMap { has($0) ? nil : HostCount(name: $0, count: 0, failed: 0) }
    let own = own + [gone].compactMap { $0 }
    if !own.isEmpty { rows.append(Source(kind: .heading, name: " hosts", words: MVWord("Hosts"))) }
    rows += own.map(row)
    if services.isEmpty { return rows }
    let isHidden = services.allSatisfy { hidden.contains($0.name) }
    rows.append(Source(
      kind: .services, name: " services", words: MVWord("iOS Services"), count: services.reduce(0) { $0 + $1.count },
      isHidden: isHidden, isOpen: isOpen))
    return isOpen ? rows + services.map(row) : rows
  }
}
