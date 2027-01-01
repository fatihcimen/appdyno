// The two builds a person chose to compare: each by its file, as the parent read it, and the one the device has now,
// which is the old one until a file of another is given.
import AppKit

/// Which of the two.
enum TestsSide: String, CaseIterable {
  case old, new
  var other: Self { self == .old ? .new : .old }
}

/// A build's file, as the parent read it for the device chosen.
struct TestsBuildFile {
  let build: TestsBuild, app: String?, name: String?
  /// Why this device takes none of it, with what to do.
  let why: String?

  init(_ told: Told) {
    (build, app) = (TestsBuild(told), told.words("app"))
    name = told.words("name") ?? app
    why = told.words("why").map { whySaid($0, told.words("fix")) }
  }
}

@MainActor final class TestsChosen {
  private let subject: TestsSubject
  /// The file of each, by its path; none for an old one the device has.
  private(set) var files: [TestsSide: String] = [:]
  private var read: [TestsSide: TestsBuildFile] = [:]
  /// The one on the device, once the parent said so: a device without the app has none.
  private(set) var now: TestsBuild?
  private var isNowRead = false
  /// The side chosen last: what does not go with the other is said there.
  private var last = TestsSide.new
  /// What was asked about last, and the app it was asked for: the same is not asked twice.
  private var asked: [String] = [], app = ""

  init(_ subject: TestsSubject) { self.subject = subject }

  // MARK: what is chosen

  func choose(_ file: String?, for side: TestsSide) {
    (files[side], read[side], last) = (file, nil, side)
  }

  /// A new build that is on the device now is the old one of what is compared next.
  func forgetNew() { if files[.old] == nil { choose(nil, for: .new) } }

  /// The app a file is of, where one is chosen and read.
  private var ofFile: String? { read[last]?.app ?? read[last.other]?.app }

  /// Another app was chosen, and a file of this one's is no build of it; one that only came in front changes nothing.
  private func follow() {
    if subject.app == app { return }
    if !subject.isAppChosen, let ofFile { subject.choose(ofFile) }
    app = subject.app
    for side in TestsSide.allCases {
      if let its = read[side]?.app, !app.isEmpty, its != app { choose(nil, for: side) }
    }
  }

  // MARK: what the parent reads of them

  /// Asked for what stands now, once: `stamp` is another as the device may have another build.
  func ask(_ stamp: String) {
    follow()
    guard subject.runs, !subject.isMeasured(), let serial = subject.serial else {
      asked = []
      return
    }
    let now = [serial, app, files[.old] ?? "", files[.new] ?? "", stamp]
    if now == asked || (app.isEmpty && files.isEmpty) { return }
    if now[0] != asked.first || app != asked.dropFirst().first { (self.now, isNowRead) = (nil, false) }
    asked = now
    var ask: [AnyHashable: Any] = ["device": serial]
    if !app.isEmpty { ask["app"] = app }
    if let old = files[.old] { ask["old"] = old }
    if let new = files[.new] { ask["new"] = new }
    MVAskClients("builds", ask)
  }

  /// What is on the device is read again as the page comes back.
  func forget() { asked = [] }

  /// Each of the two as the parent read it, where it is still the one chosen. The app both files are of is the one
  /// worked on from now, and that of one file where its person has chosen none. Whether that is another.
  func heard(_ told: Told) -> Bool {
    guard told.words("of") == subject.serial else { return false }
    for side in TestsSide.allCases {
      let its = told[side.rawValue]
      if let file = files[side], its.words("file") == file { read[side] = TestsBuildFile(its) }
    }
    if (told.words("app") ?? "") == subject.app { (now, isNowRead) = (TestsBuild.under("now", of: told), true) }
    let apps = TestsSide.allCases.compactMap { read[$0]?.app }
    guard let its = apps.first, its != subject.app, apps.count == 2 ? its == apps[1] : !subject.isAppChosen
    else { return false }
    subject.choose(its)
    app = its
    return true
  }

  // MARK: how each stands

  /// Why one of them cannot be compared, in words; nothing where it can, or where it is not known yet.
  func why(_ side: TestsSide) -> String? {
    if let why = read[side]?.why { return why }
    if side == .old, files[.old] == nil {
      let isGone = isNowRead && now == nil && !subject.app.isEmpty
      return isGone ? MVWord("The app is not on this device. Choose the file of its old build.") : nil
    }
    if side == last, let file = files[side], file == files[side.other] {
      return MVWord("Both files are the same one. Choose the two builds to compare.")
    }
    guard let its = read[side], let app = its.app else { return nil }
    let pair = read[side.other], isPair = pair?.app == app
    if side == last, !isPair, let pair, let other = pair.app {
      return MVFormat("This is a build of %@, and the other one is of %@.", [its.name ?? app, pair.name ?? other])
    }
    if isPair || subject.app.isEmpty || app == subject.app { return nil }
    return MVFormat("This is a build of %@, and the app to compare is %@.", [its.name ?? app, subject.appName])
  }

  func build(_ side: TestsSide) -> TestsBuild? { files[side] == nil && side == .old ? now : read[side]?.build }

  /// It was given, and the parent has not said yet what it is.
  func isReading(_ side: TestsSide) -> Bool { subject.isShown && files[side] != nil && read[side] == nil }

  /// What is still missing before the two can be compared, in a word; nothing where all is there.
  var lacks: String? {
    if !subject.isShown { return "Needs a running device" }
    if files[.new] == nil { return "Choose the new build first" }
    if subject.app.isEmpty { return "Needs an app" }
    return nil
  }
  /// Both were read, and nothing is said against either.
  var isReady: Bool {
    lacks == nil && TestsSide.allCases.allSatisfy { side in
      why(side) == nil && (files[side] == nil ? now != nil : read[side] != nil)
    }
  }
  /// As the parent takes them: with no old one, it is the build on the device.
  var asks: [String: String] { Dictionary(uniqueKeysWithValues: files.map { ($0.rawValue, $1) }) }
}
