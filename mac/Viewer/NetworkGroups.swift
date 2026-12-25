// The groups of the Network window's list: a row for each host over its requests, which a press on it closes over them
// and opens again. What a person closed stays closed as more comes and in the next capture; while words or the scope
// bar narrow the list every group is open, or what was looked for would stand out of sight.
import AppKit

@objc @implementation extension MVNetworkGroups {
  /// The groups closed; and those closed before the list was narrowed.
  private var closed: Set<String> = [], before: Set<String> = []
  /// Every group of the list last made.
  private var names: [String] = []
  private var listed: [MVRow] = []

  var narrowed = false {
    didSet {
      if narrowed == oldValue { return }
      if narrowed { before = closed }
      closed = narrowed ? [] : before
    }
  }

  func turn(_ name: String) {
    if closed.remove(name) == nil { closed.insert(name) }
  }

  func open(_ name: String) -> Bool { closed.remove(name) != nil }

  var anyClosed: Bool { !closed.isEmpty }

  var allClosed: Bool { !names.isEmpty && closed.isSuperset(of: names) }

  func closeAll(_ all: Bool) {
    if all { closed.formUnion(names) } else { closed = [] }
  }

  var requests: [MVRow] { listed }

  func rows(of rows: [MVRow], by nameOf: (MVRow) -> String, counts: [String: [NSNumber]]?, down: Bool) -> [MVRow] {
    var own: [String: [MVRow]] = [:], out: [MVRow] = []
    for row in rows {
      let name = nameOf(row)
      if name.isEmpty { out.append(row) } else { own[name, default: []].append(row) }
    }
    listed = out
    names = own.keys.sorted { $0.localizedStandardCompare($1) == (down ? .orderedDescending : .orderedAscending) }
    for name in names {
      let under = own[name] ?? []
      let counted = counts?[name].flatMap { $0.count == 2 ? $0.map(\.uintValue) : nil }
      let head = headed(name, count: counted?[0] ?? UInt(under.count), failed: counted?[1] ?? MVNetworkBad(under))
      out.append(head)
      if !head.closed { out += under }
      listed += under
    }
    return out
  }

  /// A group's row, which is no request: its name, its counts, and the words a screen reader has of it.
  private final func headed(_ name: String, count: UInt, failed: UInt) -> MVRow {
    let row = MVRow.headerNamed(name)
    // no request's: a request's key is its number
    row.key = "host \(name)"
    row.count = count
    row.failed = failed
    row.closed = closed.contains(name)
    var says = [name, MVFormat(count == 1 ? "%@ request" : "%@ requests", [MVCount(count)])]
    if failed > 0 { says.append(MVFormat("%@ failed", [MVCount(failed)])) }
    row.says = says.joined(separator: ", ")
    return row
  }
}
