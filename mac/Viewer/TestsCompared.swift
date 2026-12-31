// How a comparison of two builds stands: the old one measured and the new one to come, or what the two came to.
import Foundation

struct TestsCompared: Equatable {
  let app: String, measure: TestsMeasure
  /// What it is measured by, as it was asked for: `launch`, `scroll` or a flow's file.
  let asked: String
  /// The flow it is measured by, by its name.
  let name: String
  /// Both builds were measured.
  let isAnswered: Bool
  let verdict: String, why: String?, reason: String?
  let percent: Int?
  let before: Double?, now: Double?, unit: String
  /// How many measures each number is of.
  let measuresBefore: Int, measuresNow: Int
  let runs: Int, at: Double

  init?(_ told: Told) {
    guard let app = told.words("app"), let stands = told.words("stands") else { return nil }
    self.app = app
    let measured = told.words("measure") ?? "launch"
    (asked, measure) = (measured, TestsMeasure(of: measured))
    name = ((measured as NSString).lastPathComponent as NSString).deletingPathExtension
    isAnswered = stands == "compared"
    (verdict, why, reason) = (told.words("verdict") ?? "", told.words("why"), told.words("reason"))
    percent = told.number("percent").map { Int($0) }
    (before, now, unit) = (told.number("before"), told.number("now"), told.words("unit") ?? "")
    (measuresBefore, measuresNow) = (told["samples"].count("before"), told["samples"].count("now"))
    (runs, at) = (told.count("runs"), told.number("at") ?? 0)
  }

  /// Where it stands, in a sentence, for the row that leads to it.
  var stands: String {
    if !isAnswered { return MVWord("Old build measured. The new one is next.") }
    return answer
  }

  /// What the two builds came to.
  var answer: String {
    switch verdict {
    case "slower": measure.got(slower: true, by: percent, name: name)
    case "faster": measure.got(slower: false, by: percent, name: name)
    case "same": measure.same(name)
    case "other": MVWord("Something else got worse")
    default: MVWord("Could not tell")
    }
  }
  /// Why it could not be told, in a sentence.
  var because: String? {
    if ["slower", "faster", "same", "other"].contains(verdict) { return nil }
    return switch why {
    case "few": MVWord("There are too few measures to decide. Measure the new build again.")
    case "busy": MVWord("This Mac was busy while it measured. Measure again when it is quiet.")
    case "unlike": MVWord("The two builds were not measured the same way, so they cannot be compared.")
    case "steps": MVWord("The flow's steps changed after the old build was measured.")
    default: MVWord("The measures vary too much. Measure the new build again.")
    }
  }
  var mark: TestsMark {
    switch verdict {
    case "slower", "other": .bad
    case "faster", "same": .good
    default: .watch
    }
  }
}
