// An endpoint in the Network window's list, as its row over its requests says it: its method, its path with each id in
// it the same, how many calls it had, how many of them failed, and how long they took.
import AppKit

struct Endpoint {
  /// `GET api.test/orders/{id}`, as the parent names it: what the row is known by.
  let name: String
  let method: String, host: String, path: String
  /// How many calls, how many failed, and how long they took on average and at most, in milliseconds: none that is
  /// under way or that a rule ended has a time.
  let count: UInt, failed: UInt, mean: Double?, longest: Double?

  /// Of the whole capture where the parent counted it, and of the requests listed where it did not.
  init(_ name: String, _ own: [MVRow], _ counted: [NSNumber]?) {
    self.name = name
    let words = name.split(separator: " ", maxSplits: 1, omittingEmptySubsequences: false)
    let address = words.count == 2 ? words[1] : words[0], ends = address.firstIndex(of: "/") ?? address.endIndex
    method = words.count == 2 ? String(words[0]) : ""
    host = String(address[..<ends])
    path = String(address[ends...])
    if let counted, counted.count == 4 {
      count = own.counted(counted)
      failed = counted[1].uintValue
      let took = counted[3].doubleValue > 0
      mean = took ? counted[2].doubleValue : nil
      longest = took ? counted[3].doubleValue : nil
      return
    }
    count = UInt(own.count)
    failed = MVNetworkBad(own)
    let times = own.map { MVNetworkOwnMs($0) }.filter { $0 >= 0 }
    mean = times.isEmpty ? nil : times.reduce(0, +) / Double(times.count)
    longest = times.max()
  }

  /// Its row, which is no request. `ends` is how long its calls took in all the words there are for it, `detail` in the
  /// fewest.
  var head: MVRow {
    let row = MVRow.headerNamed(name)
    row.count = count
    row.failed = failed
    row.method = method
    // a connection that passed unread names no path of its own
    let bare = method == "CONNECT" || path.isEmpty
    row.line = bare ? host : path
    row.aside = bare ? nil : host
    var says = [[method, bare ? host : path].joined(separator: " ")]
    if !bare { says.append(host) }
    says += row.countsSaid
    if let mean, let longest {
      let average = MVNetworkTook(mean.rounded()), most = MVNetworkTook(longest)
      row.detail = count == 1 ? most : MVFormat("avg %@", [average])
      // where all took as long, the longest says nothing more
      row.ends = count == 1 || average == most ? row.detail : MVFormat("avg %@ · max %@", [average, most])
      says.append(count == 1 ? most : MVFormat("average %@, longest %@", [average, most]))
    }
    row.says = says.joined(separator: ", ")
    return row
  }
}
