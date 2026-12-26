// File › Open Recent. AppKit keeps such a list for a document app, and this is none: it is kept in the app's domain,
// which a device's window reads too, though each is a process of its own, and read again each time its menu opens.
import AppKit

@objc @implementation extension MVRecentFiles {
  @nonobjc private static let kept = MVRecentFiles(store: MVAppDefaults())
  @nonobjc private static let key = "recentFiles", most = 10

  class var shared: MVRecentFiles { kept }

  class func opened(_ file: String) {
    if !MVPlaceIsBehind() && !MVDefaultsAreATest() { shared.note(file) }
  }

  class func name(of file: String) -> String {
    let path = file as NSString
    let own = path.lastPathComponent
    return own == "index.html" ? MVFormat("Report of %@", [MVRunProject(path.deletingLastPathComponent)]) : own
  }

  @nonobjc private static func short(_ path: String) -> String { (path as NSString).abbreviatingWithTildeInPath }

  @nonobjc private let store: UserDefaults
  weak var opener: (any MVFileOpener)?

  init(store: UserDefaults) {
    self.store = store
    super.init()
  }

  func note(_ file: String) {
    store.set(Array(([file] + files.filter { $0 != file }).prefix(Self.most)), forKey: Self.key)
  }

  var files: [String] {
    let all = store.stringArray(forKey: Self.key) ?? []
    let here = all.filter { FileManager.default.fileExists(atPath: $0) }
    if here.count < all.count { store.set(here, forKey: Self.key) }
    return here
  }

  func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    let files = files
    let names = files.map { Self.name(of: $0) }
    for (file, name) in zip(files, names) {
      // two of one name are told apart by where they are
      let twice = names.filter { $0 == name }.count > 1
      let title = twice ? "\(name) (\(Self.short((file as NSString).deletingLastPathComponent)))" : name
      let item = menu.addItem(withTitle: title, action: #selector(openRecent(_:)), keyEquivalent: "")
      item.target = self
      item.representedObject = file
    }
    if !files.isEmpty { menu.addItem(.separator()) }
    menu.addItem(withTitle: MVWord("Clear Menu"), action: #selector(clearRecent(_:)), keyEquivalent: "").target = self
  }

  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    guard let file = item.representedObject as? String else { return !files.isEmpty }
    // a window still connecting opens nothing yet
    guard let opener else { return false }
    let opens = opener.opensFlows || MVHarKinds().contains((file as NSString).pathExtension.lowercased())
    item.toolTip = opens ? Self.short(file) : MVWord("Choose a running device first.")
    return opens
  }

  func openRecent(_ item: NSMenuItem) {
    if let file = item.representedObject as? String { opener?.openFile(file) }
  }

  func clearRecent(_: Any?) {
    store.removeObject(forKey: Self.key)
  }
}
