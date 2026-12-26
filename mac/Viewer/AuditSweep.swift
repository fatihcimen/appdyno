// A check with settings as the parent tells it, and what it says of it in a person's words: each setting by its menu's
// name, a value as the Device pane reads it, and what was not restored, plainly.
import AppKit

/// What a check with settings sets, as `check_screen` takes them, in the order its menu offers them.
enum AuditSetting: String, CaseIterable {
  case text, dark, contrast, bold, landscape

  var title: String {
    switch self {
    case .text: "Largest Text"
    case .dark: "The Other Appearance"
    case .contrast: "Increase Contrast"
    case .bold: "Bold Text"
    case .landscape: "Landscape"
    }
  }
}

/// A setting a check with settings set, `text 2.0`, by the name its menu gives it; one it does not name, as it came.
func settingWords(_ setting: String) -> String {
  let name = setting.components(separatedBy: " ").first ?? ""
  return AuditSetting(rawValue: name).map { MVWord($0.title) } ?? setting
}

/// What a setting reads, as the Device pane names it: a scale as a percent, a size by its menu's name, on and off.
private func readWords(_ value: String) -> String {
  let opens = "default (now "
  let now = value.hasPrefix(opens) && value.hasSuffix(")") ? String(value.dropFirst(opens.count).dropLast()) : value
  if (now as NSString).doubleValue > 0 { return MVScalePercent(now) }
  switch now.lowercased() {
  case "on", "yes", "dark": return MVWord("On")
  case "off", "no", "light": return MVWord("Off")
  case "default": return MVWord("Default")
  default: return MVChoicesOf("text_size", false).first { $0.first == now }?.last.map(MVWord) ?? now
  }
}

/// Why a setting was not set, or what one not restored reads, in a person's words: the names an agent reads, as
/// `bold_text is on already` or `text_size (was default): it reads 2.0`, are the Device pane's titles here.
func sweepSaid(_ raw: String) -> String {
  if raw == "the screen is landscape already" { return MVWord("Landscape already") }
  if raw.wholeMatch(of: #/\w+ is on already/#) != nil { return MVWord("On already") }
  if let found = raw.wholeMatch(of: #/text is at (.+) already/#) {
    return String(format: MVWord("At %@ already"), readWords(String(found.1)))
  }
  if let found = raw.wholeMatch(of: #/(\w+) \(was (.+)\): it reads (.+)/#) {
    let was = readWords(String(found.2)), reads = readWords(String(found.3))
    return String(format: MVWord("%1$@: was %2$@, reads %3$@"), MVConditionTitle(String(found.1)), was, reads)
  }
  if let found = raw.wholeMatch(of: #/(\w+) \(was (.+)\): (.+)/#) {
    let was = readWords(String(found.2)), why = MVSentence(String(found.3))
    return String(format: MVWord("%1$@: was %2$@; %3$@"), MVConditionTitle(String(found.1)), was, why)
  }
  return MVSentence(raw)
}

/// A step of a check with settings as it comes, `Text 2.0: restored`: the setting by its menu's name, as the rows after
/// it say it, and what the op names by an agent's word in a person's: `text` and its value are the agent's.
func stepSaid(_ line: String) -> String {
  guard let colon = line.range(of: ": ") else { return MVFindingWords(line) }
  let setting = (line[..<colon.lowerBound].components(separatedBy: " ").first ?? "").lowercased()
  let name = settingWords(setting), rest = String(line[colon.upperBound...])
  if name == setting { return MVFindingWords(line) }
  let unset = "not set, ", stays = "could not restore "
  if rest.hasPrefix(unset) {
    return MVFormat("%@: not set, %@", [name, sweepSaid(String(rest.dropFirst(unset.count)))])
  }
  if rest.hasPrefix(stays) {
    return MVFormat("%@: could not restore %@", [name, sweepSaid(String(rest.dropFirst(stays.count)))])
  }
  return MVFormat("%@: \(rest)", [name])
}

/// What an act came to, in the op's own words, with what a person can do after them.
struct AuditSaid {
  let isDone, isRefused: Bool
  let text: String
  let hint: String?

  init(_ told: Told) {
    isDone = told.flag("ok") == true
    isRefused = told.flag("ok") == false
    text = told.words("text") ?? ""
    hint = told.words("hint")
  }

  /// As a sentence begins, and what to do after it.
  var whole: String { [MVCapitalized(MVSentence(text)), hint.map(MVSentence)].compactMap { $0 }.joined(separator: " ") }

  /// What Restore Settings came to: what went back by its menu's name, as Restore All says it, where the op names each
  /// as an agent reads it, `restored text_size: 1.0`; the op's own words for the rest, a line each.
  var restored: String {
    let lines = text.components(separatedBy: "\n"), first = lines.first ?? "", opens = "restored "
    guard isDone, first.lowercased().hasPrefix(opens) else { return whole }
    let names = first.dropFirst(opens.count).components(separatedBy: "; ")
      .map { MVConditionTitle($0.components(separatedBy: ":").first ?? "") }
    let rest = lines.dropFirst().map { MVCapitalized(MVSentence($0)) }
    return ([MVFormat("Restored: %@", [names.joined(separator: ", ")])] + rest).joined(separator: "\n")
  }
}

/// Where a check with settings stands, and what each setting came to.
struct AuditSweep {
  enum State: String { case running, done, stopped }

  /// One setting, by its menu's name, and what it came to.
  struct Ran {
    let setting, says: String

    init(_ told: Told) {
      setting = settingWords(told.words("setting") ?? "")
      let outcome = switch told.words("outcome") {
      case "checked": MVWord("Checked")
      case "not-set": MVWord("Not set")
      case "screen-changed": MVWord("The screen changed")
      case "failed": MVWord("Failed")
      case let other: other ?? ""
      }
      says = [outcome, told.words("why").map(sweepSaid)].compactMap { $0 }.joined(separator: " · ")
    }
  }

  let state: State?
  let ran: [Ran]
  /// Each setting it could not restore, with what it reads now.
  let left: [String]
  let issues: [AuditFinding]
  /// The criteria's names it was judged by, where it gave them.
  let names: AuditNames?
  let isCut: Bool
  /// A person's Stop ended it before every setting was tried.
  let isShort: Bool
  let said: AuditSaid

  init(_ told: Told) {
    state = told.words("sweep").flatMap(State.init)
    ran = told.list("ran").map { Ran(Told($0)) }
    left = told.each("notRestored")
    issues = told.list("issues").map { AuditFinding(Told($0)) }
    names = told.all["names"] is NSDictionary ? AuditNames(told["names"]) : nil
    isCut = told.flag("truncated") == true
    isShort = told.flag("stopped") == true
    said = AuditSaid(told)
  }

  /// What each setting came to, then what was not restored, plainly, each with what it reads now; `putBack`: what
  /// Restore Settings came to since.
  @MainActor func rows(_ putBack: AuditSaid?) -> [MVRow] {
    var rows = ran.map { wordsRow($0.setting, $0.says, "slider.horizontal.3") }
    for one in left {
      let row = wordsRow(MVWord("Not restored"), sweepSaid(one), "exclamationmark.triangle")
      row.tint = MVMarkAmber()
      rows.append(row)
    }
    // a Stop says so, what was checked before it standing: the op's own words of a call stopped are an agent's
    if state == .stopped {
      rows.append(wordsRow(MVWord("Stopped"), MVWord("Nothing was checked with settings"), "stop.circle"))
    } else if isShort {
      rows.append(wordsRow(MVWord("Stopped"), MVWord("The rest were not tried"), "stop.circle"))
    }
    if said.isRefused, state != .stopped {
      rows.append(wordsRow(said.whole, "", "xmark.circle"))
    } else if left.isEmpty {
      rows.append(wordsRow(MVWord("All restored"), "", "arrow.uturn.backward"))
    } else if putBack == nil {
      let how = MVWord("Restore Settings restores each setting the check changed")
      rows.append(wordsRow(MVWord("Not all restored"), how, nil))
    }
    if let putBack {
      rows.append(wordsRow(putBack.restored, "", putBack.isDone ? "arrow.uturn.backward" : "xmark.circle"))
    }
    return rows
  }
}

/// A row of words alone, with a symbol where it has one.
@MainActor func wordsRow(_ title: String, _ detail: String = "", _ symbol: String? = nil) -> MVRow {
  let row = MVRow()
  row.title = title
  row.detail = detail
  row.symbol = symbol
  return row
}

/// What the parent answers the pane, beside the check of the screen itself.
enum AuditAnswer {
  /// A check with settings: a step as it comes, or where it stands; and what Restore Settings came to.
  case step(String), swept(AuditSweep), putBack(AuditSaid)
  /// The folder the last Export wrote.
  case exported(String)
  /// What writing the baseline file would change, or why it cannot be told; and what the write came to.
  case preview(AuditPreview, AuditSaid), wrote(AuditSaid)

  init(_ told: Told) {
    if let line = told.words("line") {
      self = .step(line)
    } else if told.all["restore"] != nil {
      self = .putBack(AuditSaid(told))
    } else if let folder = told.words("exported") {
      self = .exported(folder)
    } else if told.all["baselinePreview"] != nil {
      self = .preview(AuditPreview(told["baselinePreview"]), AuditSaid(told["baselinePreview"]))
    } else if told.all["baselineWrite"] != nil {
      self = .wrote(AuditSaid(told))
    } else {
      self = .swept(AuditSweep(told))
    }
  }
}

/// What a write would put in and take out of the baseline file.
struct AuditPreview {
  let file: String
  /// Findings of the check shown, by their ids.
  let added: [String]
  let removed: [AuditFinding]

  init(_ told: Told) {
    file = told.words("file") ?? ""
    added = told.each("added")
    removed = told.list("removed").compactMap { $0 as? NSDictionary }.map { AuditFinding(Told($0)) }
  }
}
