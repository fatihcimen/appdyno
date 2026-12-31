// What a request of the Network window came after: the last thing done on the device before it began, a person's own in
// this window or an agent's call, or how often it comes, where it comes at regular intervals. The line its card says of
// that, and the row of such an act over its requests in the list.
import AppKit

/// The groups that are no act: what comes again and again at one interval, whatever makes it, or once by itself.
private let atIntervals = "intervals", onItsOwn = "own"

/// Something done on the device, as the parent tells it once for all the requests that came after it.
private struct Act {
  let words: String, who: String?, at: Double

  init?(_ told: [AnyHashable: Any]?) {
    guard let told, let said = told["said"] as? String else { return nil }
    // it names what it touched as the app does: `Tapped Settings` keeps its Settings
    var words = MVSentence(said)
    if let what = told["on"] as? String { words += " “\(what)”" }
    self.words = words
    who = told["client"] as? String
    at = (told["at"] as? NSNumber)?.doubleValue ?? 0
  }
}

/// The acts told before, by their numbers, with those of this telling: a request kept in the list past the latest told
/// is of an act that is told no more.
@_cdecl("MVNetworkActsWith") @MainActor
func actsWith(_ before: NSDictionary?, _ told: Any?) -> NSDictionary {
  let all = NSMutableDictionary(dictionary: before ?? [:])
  for case let act as NSDictionary in told as? NSArray ?? [] {
    if let id = act["id"] as? NSNumber { all[id] = act }
  }
  return all
}

/// The group a request stands under where the list is grouped by action.
@_cdecl("MVNetworkActKey") @MainActor
func actKey(_ entry: NSDictionary?) -> NSString {
  if entry?["everyMs"] is NSNumber { return atIntervals as NSString }
  return (entry?["act"] as? NSNumber).map { "act \($0)" as NSString } ?? onItsOwn as NSString
}

/// What a request's card says it came after; nil for one of its own.
@_cdecl("MVNetworkCame") @MainActor
func cameWords(_ entry: NSDictionary, _ acts: NSDictionary?) -> NSString? {
  if let every = entry["everyMs"] as? NSNumber {
    let seconds = every.doubleValue / 1000
    let beat = MVFigure(seconds, seconds < 10 && abs(seconds - seconds.rounded()) >= 0.05 ? 1 : 0) + MVWord(" s")
    return MVFormat("Comes about every %@", [beat]) as NSString
  }
  guard let id = entry["act"] as? NSNumber, let act = Act(acts?[id] as? [AnyHashable: Any]) else { return nil }
  let before = MVFormat("%@ before", [MVNetworkTook((entry["actMs"] as? NSNumber)?.doubleValue ?? 0)])
  return (["\(act.words), \(before)", act.who].compactMap { $0 }.joined(separator: " · ")) as NSString
}

extension [String] {
  /// The groups as their first requests stand, but those of no act after every act.
  var actsFirst: [String] {
    let last = [atIntervals, onItsOwn]
    return filter { !last.contains($0) } + last.filter(contains)
  }
}

extension MVRow {
  /// The row over the requests that came after an act.
  static func act(_ name: String, _ own: [MVRow], _ acts: NSDictionary?) -> MVRow {
    let row = MVRow.headerNamed(name), id = Int(name.dropFirst(4))
    let act = id.flatMap { Act(acts?[NSNumber(value: $0)] as? [AnyHashable: Any]) }
    let words = act?.words ?? MVWord(name == atIntervals ? "At Regular Intervals" : "On Its Own")
    let when = act.map { MVClockOf($0.at) }
    row.line = words
    row.aside = [act?.who, when].compactMap { $0 }.joined(separator: " · ")
    row.count = UInt(own.count)
    row.failed = MVNetworkBad(own)
    row.says = ([words, act?.who, when].compactMap { $0 } + row.countsSaid).joined(separator: ", ")
    return row
  }
}
