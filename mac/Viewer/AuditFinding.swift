// A check of the screen as the parent tells it, read once into types of its own, and what a finding says: in its row,
// and whole in the card under the list. A key that is missing or of another kind is as one never told.
import AppKit

/// As many as one finding can stand for: a count comes from outside, and is added to others.
private let mostPiled = 1_000_000

/// How sure a finding is, in words and with a symbol of its own, as a colour says nothing to many.
enum AuditSure: String {
  case certain, likely, human = "needs-human"

  var word: String {
    switch self {
    case .certain: MVWord("Certain")
    case .likely: MVWord("Likely")
    case .human: MVWord("Needs a person")
    }
  }
  var symbol: String {
    switch self {
    case .certain: "xmark.octagon.fill"
    case .likely: "exclamationmark.triangle.fill"
    case .human: "person.fill.questionmark"
    }
  }
}

/// What a project's accessibility baseline file says of a finding: not in it, in it, or let through by a waiver in it.
enum AuditBaseline: String {
  case new, known, waived

  var word: String {
    switch self {
    case .new: MVWord("Not in the baseline")
    case .known: MVWord("In the baseline")
    case .waived: MVWord("Waived")
    }
  }
}

/// The criteria's names in WCAG's words, by their numbers.
struct AuditNames {
  private let names: Told
  init(_ told: Told) { names = told }

  func name(_ criterion: String) -> String { names.words(criterion) ?? criterion }
  func whole(_ criterion: String) -> String { names.words(criterion).map { "\(criterion) \($0)" } ?? criterion }
}

extension Told {
  /// A list's words, each a string or a number.
  func each(_ key: String) -> [String] {
    list(key).compactMap { $0 as? String ?? ($0 as? NSNumber)?.stringValue }
  }

  /// How many, as a person reads it.
  func tally(_ key: String) -> String { MVCount(UInt(max(count(key), 0))) }
}

/// One finding, or one a baseline file or the last check held.
struct AuditFinding {
  /// Where it is listed: among WCAG's failures, what a person must check, what the platform asks, or good practice.
  enum Kind { case failed, person, platform, practice }

  let id: String
  /// The setting it was found under, where it was found under one.
  let variant: String?
  let kind: Kind
  /// Where it stands on the picture.
  let place: NSDictionary?
  /// How many say the same at one place, as a list piles rows while it loads.
  let count: Int
  let verdict: String?
  /// The tool's own words of it.
  let message: String
  private let sure: AuditSure
  private let isFailed: Bool
  private let baseline: AuditBaseline?
  private let criteria, advice: [String]
  private let label, asks, shown, anchor, key, fix: String?

  init(_ told: Told) {
    id = told.words("id") ?? ""
    variant = told.words("variant")
    isFailed = told.words("outcome") == "failed"
    kind = switch told.words("class") {
    case "platform": .platform
    case "wcag": isFailed ? .failed : .person
    default: .practice
    }
    place = told.all["rect"] as? NSDictionary
    count = min(max(told.count("count"), 1), mostPiled)
    verdict = told.words("verdict")
    message = told.words("message") ?? ""
    sure = told.words("confidence").flatMap(AuditSure.init) ?? .human
    baseline = told.words("baseline").flatMap(AuditBaseline.init)
    criteria = told.each("criteria")
    advice = told.each("advisory")
    label = told.words("label")
    asks = told.words("guidance") ?? told.words("rule")
    shown = told.all["shown"] as? String
    anchor = told.words("anchor")
    key = told.words("key")
    fix = told.words("fix")
  }

  /// Its id, and the setting it was found under where it was: one id may stand under two.
  var choice: String { variant.map { "\(id) \($0)" } ?? id }

  /// The element's own words, quoted as it names itself.
  var quoted: String? { label.map { "“\($0)”" } }

  /// Its words as a person reads them: a contrast's figures where the parent gave them, else the tool's own.
  private var said: String { MVCapitalized(MVFindingWords(shown ?? message)) }
  private var asked: String { MVCapitalized(MVSentence(asks ?? "")) }

  /// The criteria it names, each with its name in WCAG's words; else the platform's or good practice's words.
  func title(_ names: AuditNames) -> String {
    criteria.isEmpty ? asked : criteria.map(names.whole).joined(separator: " · ")
  }

  /// What it fails, by the criteria's names alone, as a row says it beside the element.
  func fails(_ names: AuditNames) -> String {
    criteria.isEmpty ? asked : criteria.map(names.name).joined(separator: " · ")
  }

  /// By the element's words, else what is wrong, then what it fails: as a question that lists it names it. One the
  /// baseline file holds, by its element as the file names it.
  func name(_ names: AuditNames) -> String { "\(quoted ?? anchor ?? said) · \(fails(names))" }

  /// Whole, as the card under the list says it: how bad and how sure, what is wrong, where, and how to fix it.
  func whole(_ names: AuditNames) -> String {
    // a failure says so, and how sure it is; what a person must check says only that
    let head = [isFailed ? MVWord("Failed") : nil, sure.word, baseline?.word, variant.map(settingWords)]
    let missed = advice.map(names.whole).joined(separator: " · ")
    let lines = [
      head.compactMap { $0 }.joined(separator: " · "), said,
      quoted.map { MVFormat("On the element %@", [$0]) },
      count > 1 ? MVFormat("%@ the same at this place", [String(count)]) : nil,
      key.map { MVFormat("Search the source for %@", [$0]) },
      fix.map { MVFormat("Fix with %@", [$0]) },
      advice.isEmpty ? nil : MVFormat("Also misses, as advice: %@", [missed])
    ]
    return lines.compactMap { $0 }.joined(separator: "\n")
  }

  /// The element by its words, else what is wrong, with how many say the same there at the row's end; then what it
  /// fails, how sure, what a baseline file says of it, what changed since the last check, and the setting, in one quiet
  /// line. The card under the list says all of it.
  @MainActor func row(_ names: AuditNames) -> MVRow {
    let row = MVRow()
    row.title = quoted ?? said
    let since = verdict.map { $0 == "new" ? MVWord("New") : MVWord("Still failing") }
    let parts = [fails(names), sure.word, baseline?.word, since, variant.map(settingWords)]
    row.detail = parts.compactMap { $0 }.joined(separator: " · ")
    row.ends = count > 1 ? "×\(count)" : nil
    // two criteria's names and how sure: cut in its middle, the line under lost the end of one and the start of the
    // other
    row.wraps = true
    // under the pointer, what the row does not show: its id, as an agent names it. Its words wrap whole
    row.help = MVFormat("Finding %@", [id])
    row.symbol = sure.symbol
    // a failure that is certain is red; one likely, or a person's to check, is amber: each with a symbol of its own
    row.tint = sure == .certain && isFailed ? MVRed() : MVMarkAmber()
    row.key = choice
    return row
  }

  /// One the last check found and this one did not.
  @MainActor func goneRow(_ names: AuditNames) -> MVRow {
    let row = MVRow()
    row.title = quoted ?? fails(names)
    let gone = verdict == "fixed" ? MVWord("Fixed") : MVWord("Gone: its element is not on the screen")
    let parts = [quoted == nil ? nil : fails(names), gone, MVFindingWords(message)]
    row.detail = parts.compactMap { $0 }.joined(separator: " · ")
    row.wraps = true
    row.help = row.detail
    row.symbol = "minus.circle"
    row.tint = MVQuietColor()
    row.key = "was:\(id)"
    return row
  }
}

/// Where a check of the screen stands, and what it found once done.
struct Audit {
  enum State: String { case waiting, reading, recording, held, moving, done, failed }

  /// Nil for one this window has no word for.
  let state: State?
  let standard: String?
  let issues, was: [AuditFinding]
  let untested: [String]
  let names: AuditNames
  /// It has findings to save, or a count of none.
  let isWhole: Bool
  let baselineFile: String?
  /// Why the screen was not checked.
  let why: String
  private let told: Told

  init(_ told: Told) {
    self.told = told
    state = told.words("state").flatMap(State.init)
    standard = told.words("standard")
    issues = told.list("issues").map { AuditFinding(Told($0)) }
    was = told.list("was").map { AuditFinding(Told($0)) }
    untested = told.each("untested")
    names = AuditNames(told["names"])
    isWhole = told.words("summary") != nil
    baselineFile = told.words("baselineFile")
    why = told.words("why") ?? ""
  }

  /// What the head counts: what failed, which a person looks for first, and what is theirs to check.
  var counted: (failed: String, rest: String)? {
    guard told.all["counts"] is NSDictionary else { return nil }
    let counts = told["counts"]
    let said = MVFormat("%@ failed, %@ to check by hand", [counts.tally("failed"), counts.tally("person")])
    let comma = said.range(of: ",")?.lowerBound ?? said.endIndex
    return (String(said[..<comma]), String(said[comma...]))
  }

  /// What the pane says of where a check stands; once done, how much was tested, that it is no conformance result,
  /// and what a baseline file says of it; `last`: the last check that ended, whose findings stay under a screen that
  /// has changed ever since.
  func says(over last: Audit?) -> String {
    switch state {
    case .moving:
      let at = last?.told.number("at") ?? 0
      let since = MVFormat("Checked at %@. The screen has kept changing since", [MVClockOf(at)])
      return "\(last?.says(over: nil) ?? "")\n\(since)"
    case .done: return tested
    case .waiting: return MVWord("Waiting for the screen to settle")
    case .reading: return MVWord("Auditing the screen shown")
    case .recording: return MVWord("Not read while recording")
    case .held: return MVWord("Waits for the picture, and for a measure to end")
    case .failed, nil: return ""
    }
  }

  private var tested: String {
    let counts = told["counts"], fresh = counts.all["fresh"] == nil ? nil : counts.tally("fresh")
    let isCut = told.flag("truncated") == true
    let lines = [
      MVFormat(
        "%@ of %@ criteria tested. Not a conformance result.", [counts.tally("tested"), counts.tally("criteria")]),
      // what is new since the app's baseline file, and what the file asks to be looked at; or why it could not be read
      fresh.map { MVFormat("%@ new since the baseline", [$0]) },
      told.words("baselineNote").map { MVCapitalized(MVFindingWords($0)) },
      told.words("baselineWhy").map { MVCapitalized(MVSentence($0)) },
      isCut ? MVWord("More were found than listed: the audit stopped at its limit") : nil
    ]
    return lines.compactMap { $0 }.joined(separator: "\n")
  }
}
