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

private let folderKept = "testsFolder"

@MainActor final class TestsSubject {
  var devices: [[AnyHashable: Any]] = []
  var device: [AnyHashable: Any]?
  var app = MVFrontAppId() ?? ""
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
  /// The same is to be measured again, on the device.
  var onMeasure: (() -> Void)?

  /// Its serial where it runs, and the id it is listed by where it does not.
  var serial: String? { device?["serial"] as? String ?? device?["id"] as? String }
  var name: String? { device.map { MVDeviceRow($0).title } }
  /// One that runs, in no window of its own: a goal is followed and a test recorded where the hub shows the device.
  var isShown: Bool { runs && !isElsewhere }
  private var runs: Bool { device?["state"] as? String == "running" }
  private var isElsewhere: Bool { (device?["mirrored"] as? NSNumber)?.boolValue == true }

  /// What is still to choose or to start, or an app a person may not have meant; nothing where all is well, as the card
  /// over it says what is chosen.
  var asks: String? {
    guard let name else { return MVWord("Choose the device and the app to work on.") }
    if !runs { return MVFormat("%@ is not running. Start it from the sidebar.", [name]) }
    if isElsewhere { return MVFormat("%@ is open in a window of its own. Close that window to record here.", [name]) }
    if app.isEmpty { return MVWord("Choose the app too, or type its id.") }
    guard let front = MVFrontAppId(), front != app else { return nil }
    return MVFormat("%@ is chosen, though %@ was last seen in front.", [app, front])
  }

  /// What a measure is of, for its own page: what to choose first, or both by name.
  var measured: String {
    guard let name, !app.isEmpty else { return MVWord("Choose the device and the app in Tests first.") }
    return MVFormat("Measures %@ on %@, before and after a change.", [app, name])
  }

  /// The device's name, for a result that names its device by the serial.
  func name(of serial: String) -> String? {
    devices.first { $0["serial"] as? String == serial || $0["id"] as? String == serial }.map { MVDeviceRow($0).title }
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
