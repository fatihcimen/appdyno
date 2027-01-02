// What was done before, as the parent read it from files: the newest results in a person's words, how many flows the
// folder has, and how far a comparison of two builds is.
import AppKit

/// How something stands, by a shape and a colour: never by its colour alone.
enum TestsMark {
  case good, watch, bad, quiet

  var symbol: String {
    switch self {
    case .good: "checkmark.circle.fill"
    case .watch: "exclamationmark.triangle.fill"
    case .bad: "xmark.octagon.fill"
    case .quiet: "circle"
    }
  }
  @MainActor var color: NSColor {
    switch self {
    case .good: MVGreen()
    case .watch: MVMarkAmber()
    case .bad: MVRed()
    case .quiet: MVQuietColor()
    }
  }
}

/// How many flows, as a person counts them.
func flowsSaid(_ count: Int) -> String { count == 1 ? MVWord("1 flow") : MVFormat("%@ flows", [String(count)]) }

/// What two builds are measured by, with the words that name it and what became of it.
enum TestsMeasure: String {
  case launch, scroll, flow

  init(of measure: String) { self = Self(rawValue: measure) ?? .flow }

  /// What it says of a build slower or faster by so much; a scroll has no speed, and a flow goes by its name.
  func got(slower: Bool, by percent: Int?, name: String) -> String {
    switch self {
    case .scroll: return MVWord(slower ? "Scrolling got less smooth" : "Scrolling got smoother")
    case .launch:
      guard let percent else { return MVWord(slower ? "Launch got slower" : "Launch got faster") }
      return MVFormat(slower ? "Launch got %@% slower" : "Launch got %@% faster", [String(percent)])
    case .flow:
      guard let percent else { return MVFormat(slower ? "%@ got slower" : "%@ got faster", [name]) }
      return MVFormat(slower ? "%@ got %@% slower" : "%@ got %@% faster", [name, String(percent)])
    }
  }

  func same(_ name: String) -> String {
    switch self {
    case .launch: MVWord("Launch did not get slower")
    case .scroll: MVWord("Scrolling is as smooth as before")
    case .flow: MVFormat("%@ did not get slower", [name])
    }
  }

  /// What is measured, by its name: a flow's file by the flow's.
  func named(_ name: String) -> String {
    switch self {
    case .launch: MVWord("Launch Time")
    case .scroll: MVWord("Scrolling")
    case .flow: name
    }
  }

  /// What begins a comparison by it.
  var begins: String {
    switch self {
    case .launch: "Measure Launch Time"
    case .scroll: "Measure Scrolling"
    case .flow: "Measure the Flow"
    }
  }

  /// A number with what it is a number of.
  func value(_ value: Double, _ unit: String) -> String {
    // a share of frames moves by less than one in a hundred
    let count = MVFigure(value, self == .scroll && value != value.rounded() ? 1 : 0)
    if self == .scroll { return MVFormat("%@% jank", [count]) }
    return unit == "ms" && value >= 10_000 ? MVFormat("%@ s", [MVFigure(value / 1000, 1)]) : MVFormat("%@ ms", [count])
  }
}

/// How a result came out, and of what it is: a flow, an app or a bug in one.
private struct Outcome {
  let mark: TestsMark, verdict: String
  var what: String?

  init(_ mark: TestsMark, _ verdict: String, _ what: String?) {
    (self.mark, self.verdict, self.what) = (mark, verdict, what)
  }

  init?(_ row: Told) {
    switch row.words("kind") {
    case "run": self.init(run: row)
    case "bug": self.init(bug: row)
    case "measure": self.init(measure: row)
    default: return nil
    }
  }

  private init(run row: Told) {
    let said = row.words("said") ?? "", again = said == "Some passed only on a retry"
    let mark: TestsMark =
      switch row.words("verdict") {
      case "PASS": said == "All passed" ? .good : .watch
      case "FAIL": again ? .watch : .bad
      default: .watch
      }
    guard let name = row.words("name") else {
      let all = row.count("all"), passed = row.count("passed")
      let count = MVFormat("%@ of %@ flows passed", [String(passed), String(all)])
      self.init(mark, MVWord(said), passed == all ? flowsSaid(all) : count)
      return
    }
    let one = again ? "Passed only on a retry" : ["All passed": "Passed", "Some failed": "Failed"][said] ?? said
    self.init(mark, MVWord(one), name)
  }

  private init(bug row: Told) {
    let what = row.words("app").map { MVFormat("Bug in %@", [$0]) } ?? MVWord("Bug")
    if let again = row.flag("again") {
      self.init(again ? .bad : .watch, MVWord(again ? "It happens again" : "It did not happen again"), what)
    } else if row.words("happened") == "crash" {
      self.init(.bad, MVWord("The app crashed"), what)
    } else {
      self.init(.quiet, MVWord("Steps saved, not replayed yet"), what)
    }
  }

  private init(measure row: Told) {
    let measure = TestsMeasure(of: row.words("measure") ?? ""), name = row.words("name") ?? ""
    let percent = row.number("percent").map { Int($0) }, app = row.words("app")
    switch row.words("verdict") {
    case "slower": self.init(.bad, measure.got(slower: true, by: percent, name: name), app)
    case "faster": self.init(.good, measure.got(slower: false, by: percent, name: name), app)
    case "same": self.init(.good, measure.same(name), app)
    case "other": self.init(.bad, MVWord("Something else got worse"), app)
    case "first":
      let value = measure.value(row.number("value") ?? 0, row.words("unit") ?? "")
      self.init(.quiet, measure.named(name) + ": " + value, app)
    default: self.init(.watch, MVFormat("Could not tell: %@", [measure.named(name)]), app)
    }
  }
}

/// One of the newest results, as its row says it.
struct TestsResult: Equatable {
  let mark: TestsMark, verdict: String
  /// What it is of, the builds it is the answer of, and the device it was on; and the same as it is heard.
  let about: [String], heard: [String]
  let at: Double
  /// Its own page; a measure's is the dashboard, written of its app as it is asked for.
  let file: String?, app: String?

  /// `nameOf`: what the hub calls a device now, by its serial.
  @MainActor init?(_ told: Any, _ nameOf: (String) -> String?) {
    let row = Told(told)
    guard let at = row.number("at"), let outcome = Outcome(row) else { return nil }
    self.at = at
    (mark, verdict) = (outcome.mark, outcome.verdict)
    (file, app) = (row.words("file"), row.words("app"))
    let count = row.count("devices"), named = row.words("serial").flatMap(nameOf) ?? row.words("device")
    let device = count > 1 ? MVFormat("%@ devices", [String(count)]) : named, builds = TestsBuilds(row["builds"])
    about = [outcome.what, builds?.short, builds?.runs, device].compactMap { $0 }
    heard = [outcome.what, builds?.old, builds?.new, builds?.runs, device].compactMap { $0 }
  }
}

/// All the parent read last.
@MainActor struct TestsTold {
  let rows: NSArray
  /// How many flows the folder has; nil: not asked yet, or not to be read.
  var flows: Int?
  /// Nothing while a build of it is measured: what stood before is no answer then.
  var compared: TestsCompared?

  init(_ all: [AnyHashable: Any]) {
    let told = Told(all)
    rows = told.list("rows")
    flows = told["flows"].number("count").map { Int($0) }
    compared = TestsCompared(told["compared"])
  }
}
