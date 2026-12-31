// How a comparison of two builds stands: the old one measured and the new one to come, or what the two came to.
import Foundation

struct TestsCompared {
  let app: String, measure: TestsMeasure
  /// The flow it is measured by, by its name.
  let name: String
  /// Both builds were measured.
  let isAnswered: Bool
  let verdict: String, why: String?, reason: String?
  let percent: Int?
  let before: Double?, now: Double?, unit: String
  let samples: (before: Int, now: Int)
  let runs: Int, at: Double

  init?(_ told: Told) {
    guard let app = told.words("app"), let stands = told.words("stands") else { return nil }
    self.app = app
    let measured = told.words("measure") ?? "launch"
    measure = TestsMeasure(of: measured)
    name = ((measured as NSString).lastPathComponent as NSString).deletingPathExtension
    isAnswered = stands == "compared"
    (verdict, why, reason) = (told.words("verdict") ?? "", told.words("why"), told.words("reason"))
    percent = told.number("percent").map { Int($0) }
    (before, now, unit) = (told.number("before"), told.number("now"), told.words("unit") ?? "")
    samples = (told["samples"].count("before"), told["samples"].count("now"))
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
  var mark: TestsMark {
    switch verdict {
    case "slower", "other": .bad
    case "faster", "same": .good
    default: .watch
    }
  }
}
