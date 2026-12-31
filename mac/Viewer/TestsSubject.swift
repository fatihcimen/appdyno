// What the pages of Tests work on, chosen once for all of them: one device, one app and a folder of flows.
import AppKit

/// The pages of Tests, by the names a test asks for them by.
enum TestsPageName: String {
  case front, run, slower

  var title: String {
    switch self {
    case .front: "Tests"
    case .run: "Run My Tests"
    case .slower: "Did the App Get Slower?"
    }
  }
  /// The first page's row that leads to it.
  var row: String { self == .slower ? "testsSlower" : "testsRun" }
}

private let folderKept = "testsFolder", appsKept = "testsApps"

/// How the reading of a device's apps goes.
enum TestsReading { case notRead, reading, read, unread }

@MainActor final class TestsSubject {
  var devices: [[AnyHashable: Any]] = []
  var device: [AnyHashable: Any]? {
    didSet { follow() }
  }
  /// The app worked on, by its id; empty: the one in front when something begins.
  private(set) var app = MVFrontAppId() ?? ""
  /// The device's apps as they were read last, and how that goes.
  private(set) var offered = OfferedApps()
  private(set) var reading = TestsReading.notRead
  /// The device the app is chosen on, and whether a person chose it there: apps that come late change nothing of that.
  private var appOn: String?, isAppChosen = false
  /// The app worked on last on each device, kept for the next launch.
  private var lasts = MVPlaceIsBehind() ? [:] : MVDefaults().dictionary(forKey: appsKept) as? [String: String] ?? [:]
  /// Kept for the next launch; a window kept behind others for a test reads and leaves nothing kept.
  var folder = MVPlaceIsBehind() ? "" : MVDefaults().string(forKey: folderKept) ?? "" {
    didSet {
      if folder == oldValue { return }
      if !MVPlaceIsBehind() { MVDefaults().set(folder, forKey: folderKept) }
      // the count was the other folder's
      told.flows = nil
    }
  }
  /// What two builds are measured by: a launch, a scroll or a flow's file.
  var measure = "launch"
  /// What the parent read of what was done before.
  var told = TestsTold([:])

  /// What it works on is another: every page says it anew, and what was done before is asked for again.
  var onChange: (() -> Void)?
  /// The app's id as it is typed: what waits for one says so, and nothing is asked till it is whole.
  var onType: (() -> Void)?
  var onDevice: (([AnyHashable: Any]) -> Void)?
  var onOpen: ((TestsPageName) -> Void)?
  var onRecord: (() -> Void)?

  /// Its serial where it runs, and the id it is listed by where it does not.
  var serial: String? { device?["serial"] as? String ?? device?["id"] as? String }
  var name: String? { device.map { MVDeviceRow($0).title } }
  /// One that runs, in no window of its own: a goal is followed and a test recorded where the hub shows the device.
  var isShown: Bool { runs && !isElsewhere }
  var runs: Bool { runs(device) }
  private var isElsewhere: Bool { isElsewhere(device) }

  /// What is still to choose or to start, which app is taken where none is chosen, or one a person may not have meant;
  /// nothing where all is well, as the card over it says what is chosen.
  var asks: String? {
    guard let name else { return MVWord("Choose the device and the app to work on.") }
    if !runs { return MVFormat("%@ is not running. Start it from the sidebar.", [name]) }
    if isElsewhere { return MVFormat("%@ is open in a window of its own. Close that window to record here.", [name]) }
    if app.isEmpty { return MVWord("With no app chosen, the one in front is used.") }
    guard let front = offered.front, front != app else { return nil }
    return MVFormat("%@ is chosen, though %@ was last seen in front.", [appName, offered.name(of: front)])
  }

  // MARK: the app

  /// What a person knows it by, or its id where the device has no name for it.
  var appName: String { offered.name(of: app) }

  /// The app a person picked or typed, by its name or its id. With no device chosen it is for the one chosen next.
  func choose(_ typed: String) {
    (app, isAppChosen) = (offered.id(of: typed), true)
    if device == nil { appOn = nil }
  }

  /// It is what is worked on from now: no app that comes in front meanwhile takes its place, and it is chosen by itself
  /// on this device the next time none is in front.
  func keepApp() {
    if !app.isEmpty { isAppChosen = true }
    guard let key = deviceKey, !app.isEmpty, lasts[key] != app else { return }
    lasts[key] = app
    if !MVPlaceIsBehind() { MVDefaults().set(lasts, forKey: appsKept) }
  }

  /// A device by what stays its own: an emulator has another id once it runs.
  private var deviceKey: String? {
    guard let device, let id = device["id"] as? String else { return nil }
    return device["kind"] as? String == "emulator" ? device["name"] as? String ?? id : id
  }

  /// Another device has apps of its own: what was chosen on the last one is none of its.
  private func follow() {
    if !runs { (offered, reading) = (OfferedApps(), .notRead) }
    guard let key = deviceKey, key != appOn else { return }
    if appOn != nil { (app, isAppChosen, offered, reading) = ("", false, OfferedApps(), .notRead) }
    appOn = key
  }

  /// Whether the device chosen is measured now, which it has to be alone for: its apps are read once that is over.
  var isMeasured: () -> Bool = { false }
  private(set) var owesApps = false

  func askApps() {
    owesApps = runs && isMeasured()
    guard runs, !owesApps, let serial else { return }
    if reading != .read { reading = .reading }
    MVAskClients("apps", ["device": serial])
  }

  /// The device's apps came. Where the person has chosen none, the one in front is taken, or the last one used on this
  /// device where it still has it, and the field says which. Whether what is worked on is another now.
  func heardApps(_ told: Told) -> Bool {
    guard runs, let serial, told.words("of") == serial else { return false }
    if told.flag("unread") == true {
      reading = reading == .read ? .read : .unread
      return false
    }
    offered = OfferedApps(
      front: told.words("front"), own: OfferedApp.all(told.all["own"]), listed: OfferedApp.all(told.all["listed"]))
    reading = told.flag("more") == true ? .reading : .read
    let last = deviceKey.flatMap { lasts[$0] }.flatMap { id in offered.has(id) ? id : nil }, was = app
    if !isAppChosen { app = offered.front ?? last ?? "" }
    return was != app
  }

  /// What the list of apps says where it has none to show yet, or not all of them.
  var appsSaid: String? {
    if !runs { return MVWord("Start the device to see its apps.") }
    if owesApps, reading != .read { return MVWord("The apps are read once the measure ends.") }
    return switch reading {
    case .notRead, .reading: MVWord("Reading the apps") + "…"
    case .unread: MVWord("The device did not answer. Try again.")
    case .read: nil
    }
  }

  /// What a measure is of, for its own page: which device to choose first, or both by name.
  var measured: String {
    guard let name, runs else { return MVWord("Choose a running device in Tests.") }
    if isElsewhere, let asks { return asks }
    if app.isEmpty { return MVFormat("Measures the app in front on %@, before and after a change.", [name]) }
    return MVFormat("Measures %@ on %@, before and after a change.", [appName, name])
  }

  /// The device's name, for a result that names its device by the serial.
  func name(of serial: String) -> String? { listed(serial).map { MVDeviceRow($0).title } }

  private func listed(_ serial: String) -> [AnyHashable: Any]? {
    devices.first { $0["serial"] as? String == serial || $0["id"] as? String == serial }
  }

  private func runs(_ one: [AnyHashable: Any]?) -> Bool { one?["state"] as? String == "running" }
  private func isElsewhere(_ one: [AnyHashable: Any]?) -> Bool { (one?["mirrored"] as? NSNumber)?.boolValue == true }

  /// Where a step of a test that ran on a device is shown: there, or on the one chosen where that one is gone or off;
  /// none where the hub can show neither.
  func device(ofTestOn serial: String) -> [AnyHashable: Any]? {
    [listed(serial), device].compactMap { $0 }.first { runs($0) && !isElsewhere($0) }
  }

  /// Where a test recorded here is saved: the folder chosen, or with none one on the Desktop, which is then the chosen
  /// one. The parent makes it as it begins to record.
  func folderToRecord() -> String {
    if folder.isEmpty {
      folder = NSHomeDirectory() + "/Desktop/Appdyno Tests"
      onChange?()
    }
    return (folder as NSString).expandingTildeInPath
  }

  /// What was done before, asked of the parent: it reads files alone, no device.
  func ask() {
    var asked: [AnyHashable: Any] = ["by": measure]
    if !app.isEmpty { asked["app"] = app }
    if let serial { asked["device"] = serial }
    if !folder.isEmpty { asked["folder"] = folder }
    MVAskClients("results", asked)
  }
}
