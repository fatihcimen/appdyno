// The groups of the Network window's list: a row for each host, endpoint or action, over its requests, which a press
// on it closes over them and opens again. What a person closed stays closed as more comes and in the next capture;
// while words or the scope bar narrow the list every group is open, or what was looked for would stand out of sight.
import AppKit

/// What may stand under a group's row or be put away: each host's requests stand at first, and each endpoint's do not,
/// as a list of endpoints is read for how many calls each had, how many failed and how long they took.
private struct Folds {
  /// How a group stands that no person turned, one that comes later too; and those turned.
  var closed: Bool
  var turned: Set<String> = []

  func closes(_ name: String) -> Bool { closed != turned.contains(name) }
  mutating func turn(_ name: String) {
    if turned.remove(name) == nil { turned.insert(name) }
  }
}

@objc @implementation extension MVNetworkGroups {
  /// By how the list is grouped. An action's requests stand under it at first, as a host's do.
  @nonobjc private final var standing: [MVNetworkGrouping: Folds] = [.endpoint: Folds(closed: true)]
  /// How the groups stand while the list is narrowed.
  @nonobjc private final var sought: Folds?
  /// Every group of the list last made.
  private var names: [String] = []
  private var listed: [MVRow] = []

  var grouping = MVNetworkGrouping.none
  var acts: [AnyHashable: Any]?

  @nonobjc private final var folds: Folds {
    get { sought ?? standing[grouping] ?? Folds(closed: false) }
    set { if sought != nil { sought = newValue } else { standing[grouping] = newValue } }
  }

  var narrowed = false {
    didSet { if narrowed != oldValue { sought = narrowed ? Folds(closed: false) : nil } }
  }

  func turn(_ name: String) { folds.turn(name) }

  func open(_ name: String) -> Bool {
    let was = folds.closes(name)
    if was { folds.turn(name) }
    return was
  }

  var anyClosed: Bool { folds.closed || !folds.turned.isEmpty }

  var allClosed: Bool { !names.isEmpty && names.allSatisfy(folds.closes) }

  func closeAll(_ all: Bool) { folds = Folds(closed: all) }

  var requests: [MVRow] { listed }

  func rows(
    of rows: [MVRow], by nameOf: (MVRow) -> String, counted: (String) -> [NSNumber]?, down: Bool
  ) -> [MVRow] {
    var own: [String: [MVRow]] = [:], out: [MVRow] = []
    names = []
    for row in rows {
      let name = nameOf(row)
      if name.isEmpty { out.append(row) } else if own[name]?.append(row) == nil {
        own[name] = [row]
        // an endpoint stands where the first of its requests does: sorted by how long, the slowest is on top
        names.append(name)
      }
    }
    listed = out
    if grouping == .host {
      names.sort { $0.localizedStandardCompare($1) == (down ? .orderedDescending : .orderedAscending) }
    }
    if grouping == .act { names = names.actsFirst }
    let heads = names.map { head($0, own[$0] ?? [], counted($0)) }
    // one host's alone, as an app's own server's, are told apart by nothing it says
    if grouping == .endpoint, Set(heads.map(\.aside)).count == 1 { heads.forEach { $0.aside = nil } }
    for head in heads {
      let under = own[head.title] ?? []
      // no request's: a request's key is its number
      head.key = "group \(head.title)"
      head.closed = folds.closes(head.title)
      out.append(head)
      if !head.closed { out += under }
      listed += under
    }
    return out
  }

  /// The row of a group, by what the list is grouped by.
  @nonobjc private final func head(_ name: String, _ own: [MVRow], _ counted: [NSNumber]?) -> MVRow {
    switch grouping {
    case .endpoint: Endpoint(name, own, counted).head
    case .act: MVRow.act(name, own, acts as NSDictionary?)
    default: host(name, own, counted)
    }
  }

  /// A host's row: its name, its counts, and the words a screen reader has of it.
  @nonobjc private final func host(_ name: String, _ own: [MVRow], _ counted: [NSNumber]?) -> MVRow {
    let row = MVRow.headerNamed(name)
    let whole = counted?.count == 2 ? counted : nil
    row.count = own.counted(whole)
    row.failed = whole?[1].uintValue ?? MVNetworkBad(own)
    row.says = ([name] + row.countsSaid).joined(separator: ", ")
    return row
  }
}

extension [MVRow] {
  /// How many requests stand under a group's row: those that ended, as the parent counted the whole capture's, with
  /// what is under way here; and those listed where it counted none.
  func counted(_ whole: [NSNumber]?) -> UInt {
    guard let ended = whole?.first else { return UInt(count) }
    return ended.uintValue + UInt(filter { ($0.entry?["inFlight"] as? NSNumber)?.boolValue ?? false }.count)
  }
}

extension MVRow {
  /// How many requests a group's row stands over, and how many of them failed.
  var countsSaid: [String] {
    let all = MVFormat(count == 1 ? "%@ request" : "%@ requests", [MVCount(count)])
    return failed > 0 ? [all, MVFormat("%@ failed", [MVCount(failed)])] : [all]
  }
}
