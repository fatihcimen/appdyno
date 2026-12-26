// What `pool status` says, read once from what the parent tells: the pool's devices and who holds them, who waits for
// one, what this Mac can copy, and what room it has.
import AppKit

/// The kinds of device a pool has, by the name `pool status` gives a platform, in the order they stand.
enum PoolKind: String, CaseIterable {
  case ios, android

  /// What the pane calls them, in English.
  var title: String { self == .android ? "Emulators" : "Simulators" }
  var symbol: String { self == .android ? "candybarphone" : "iphone" }
}

/// A run that holds a device, or waits for one: its tool, since when, and its process.
struct PoolHolder {
  let tool: String, since: String, pid: String

  init(_ told: Told) {
    (tool, since, pid) = (told.words("tool") ?? "", told.words("since") ?? "", told.words("pid") ?? "")
  }

  /// A process's id is for whoever looks for it in Activity Monitor: under the pointer, not in the words.
  var tip: String { MVFormat("Process ID %@", [pid]) }
}

struct PoolDevice {
  let name: String
  /// One of a platform this window has no name for stands with the simulators, and counts for no kind.
  let kind: PoolKind?
  let runs: Bool
  let heldBy: PoolHolder?

  init(_ told: Any) {
    let device = Told(told)
    name = device.words("name") ?? ""
    kind = device.words("platform").flatMap(PoolKind.init)
    runs = device.words("state") == "running"
    heldBy = device.all["heldBy"] is NSDictionary ? PoolHolder(device["heldBy"]) : nil
  }

  /// How it stands, and who holds it.
  var stands: String {
    let held = heldBy.map { MVFormat("In use by %@ since %@", [$0.tool, $0.since]) } ?? MVWord("Free")
    return MVWord(runs ? "Running" : "Shut down") + " · " + held
  }
}

/// A device of this Mac a kind's first can be copied from.
struct PoolBase {
  let id: String, name: String, kind: PoolKind?

  init(_ told: Any) {
    let base = Told(told)
    (id, name) = (base.words("id") ?? "", base.words("name") ?? "")
    kind = base.words("platform").flatMap(PoolKind.init)
  }
}

struct PoolTold {
  let isRead: Bool
  let devices: [PoolDevice], waiting: [(what: String, by: PoolHolder)], bases: [PoolBase]
  /// What room this Mac has, said whole; none where it was not told.
  let host: String?

  init(_ told: [AnyHashable: Any]) {
    let pool = Told(told), list = { (key: String) in pool.list(key).filter { $0 is NSDictionary } }
    isRead = !told.isEmpty
    (devices, bases) = (list("devices").map(PoolDevice.init), list("bases").map(PoolBase.init))
    waiting = list("waiting").map { (Told($0).words("for") ?? "", PoolHolder(Told($0))) }
    host = pool.all["host"] is NSDictionary ? Self.room(pool["host"]) : nil
  }

  private static func room(_ host: Told) -> String {
    // numbers this Mac gave, with its own decimal mark
    let free = String.localizedStringWithFormat("%.1f GB", (host.number("freeMb") ?? 0) / 1024)
    let load = String.localizedStringWithFormat("%.1f", host.number("load") ?? 0)
    let most = host.words("mostUp") ?? "", cores = host.words("cores") ?? ""
    return MVFormat("This Mac: %@ free, load %@, at most %@ devices up for its %@ cores", [free, load, most, cores])
  }

  func running(_ kind: PoolKind) -> Int { devices.reduce(0) { $0 + ($1.kind == kind && $1.runs ? 1 : 0) } }
}
