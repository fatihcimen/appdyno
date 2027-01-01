// A build as a person tells it from another: by its version with its number, and by its file's day where two have one.
import Foundation

/// A day as the words around it are written, with the time where two are of one day.
func daySaid(_ ms: Double, timed: Bool) -> String {
  let day = Date(timeIntervalSince1970: ms / 1000), write = DateFormatter()
  // it writes as this Mac does, in the Mac's own language alone
  if write.locale.language.languageCode?.identifier != (MVTurkish() ? "tr" : "en") {
    write.locale = Locale(identifier: MVTurkish() ? "tr_TR" : "en_GB")
  }
  let isThisYear = Calendar.current.isDate(day, equalTo: Date(), toGranularity: .year)
  write.setLocalizedDateFormatFromTemplate((isThisYear ? "dMMM" : "dMMMyyyy") + (timed ? "jmm" : ""))
  return write.string(from: day)
}

struct TestsBuild: Equatable {
  /// What its device or its file said of it, `1.4.2 (318)`, and when that file was made, in ms.
  let version: String?, made: Double?
  /// How many of its runs an answer is of.
  let runs: Int

  init(_ told: Told) {
    (version, made, runs) = (told.words("version"), told.number("made"), told.count("runs"))
  }

  /// The one told under a key, where there is one: a build nothing is known of is still one.
  static func under(_ key: String, of told: Told) -> Self? {
    told.all[key] is NSDictionary ? Self(told[key]) : nil
  }

  /// Beside another: its version is its name, until the other has the same.
  func name(beside other: TestsBuild?) -> String? {
    guard let other, other.version == version, let made else { return version }
    let isOneDay = other.made.map {
      Calendar.current.isDate(
        Date(timeIntervalSince1970: $0 / 1000), inSameDayAs: Date(timeIntervalSince1970: made / 1000))
    }
    return [version, daySaid(made, timed: isOneDay == true)].compactMap { $0 }.joined(separator: ", ")
  }
}

/// The two an answer is of.
struct TestsBuilds: Equatable {
  let before: TestsBuild, now: TestsBuild

  init?(_ told: Told) {
    guard let before = TestsBuild.under("before", of: told), let now = TestsBuild.under("now", of: told) else {
      return nil
    }
    (self.before, self.now) = (before, now)
  }

  /// Each with what it is here, and its name where it has one.
  var old: String {
    before.name(beside: now).map { MVFormat("Old build %@", [$0]) } ?? MVWord("Old build")
  }
  var new: String {
    now.name(beside: before).map { MVFormat("New build %@", [$0]) } ?? MVWord("New build")
  }
  /// Both in a few words, for a row of a list; nothing where either has no name.
  var short: String? {
    guard let old = before.name(beside: now), let new = now.name(beside: before) else { return nil }
    return "\(old) → \(new)"
  }
  /// How many runs of each the answer is of.
  var runs: String {
    before.runs == now.runs
      ? MVFormat("%@ runs each", [String(before.runs)])
      : MVFormat("%@ runs on the old build, %@ on the new", [String(before.runs), String(now.runs)])
  }
}
