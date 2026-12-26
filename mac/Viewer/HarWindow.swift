// A HAR file opened with no device chosen: the Network window's own pane, told that it is of a file alone. The pane
// sends what it asks by this window's name and the parent answers by it, as a device's window does by the device's.
import AppKit

@objc @implementation extension MVHarWindow {
  class var stage: String { "har" }

  @nonobjc private static var standing: MVHarWindow?
  class var shown: MVHarWindow? { standing }

  let pane: MVNetworkPane

  override init() {
    pane = MVNetworkPane()
    super.init()
  }

  class func open(_ file: String) {
    let window = standing ?? made()
    window.pane.openHar(file)
    window.pane.openWindow(true)
  }

  class func heard(_ message: [AnyHashable: Any]) -> Bool {
    guard message["stage"] as? String == stage else { return false }
    standing?.pane.show(message)
    return true
  }

  @nonobjc private static func made() -> MVHarWindow {
    let window = MVHarWindow()
    window.pane.fileAlone = stage
    window.pane.onClosed = { [weak window] in
      standing = nil
      // let go of once the window has closed: it is closing now, and holds the pane while it does
      let pane = window?.pane
      DispatchQueue.main.async { pane?.leaveHome() }
    }
    standing = window
    return window
  }
}
