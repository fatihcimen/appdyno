// How long ago something was, as a person says it.
import Foundation

private struct AgoUnit {
  let long: Double
  let one, many: String
}

private let units = [
  AgoUnit(long: 1e3, one: "1 second ago", many: "%@ seconds ago"),
  AgoUnit(long: 60e3, one: "1 minute ago", many: "%@ minutes ago"),
  AgoUnit(long: 3600e3, one: "1 hour ago", many: "%@ hours ago"),
  AgoUnit(long: 86_400e3, one: "1 day ago", many: "%@ days ago")
]

/// Of a time in ms since 1970: said as a row draws, so that it moves on.
func saidAgo(_ at: Double) -> String {
  let gone = Date().timeIntervalSince1970 * 1000 - at
  guard let unit = units.last(where: { gone >= $0.long }) ?? units.first else { return "" }
  let count = max(Int(exactly: (gone / unit.long).rounded()) ?? 1, 1)
  return count == 1 ? MVWord(unit.one) : MVFormat(unit.many, [String(count)])
}
