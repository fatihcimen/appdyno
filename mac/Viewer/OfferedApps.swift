// The apps a pane that sends offers for its app's field: each read once from what the parent lists, a menu of them
// under a chevron beside the field, and the field between an app's name, which a person knows it by, and its id.
import AppKit

/// An app the device lists.
struct OfferedApp {
  let id: String, name: String?

  /// None where it has no id, and none for a UI test's runner: installed as a person's app is, it is none of theirs.
  init?(_ told: Any) {
    let app = Told(told)
    guard let id = app.all["id"] as? String, !id.hasSuffix(".xctrunner") else { return nil }
    self.id = id
    name = app.words("name")
  }

  /// Its name, where the device gives one.
  var title: String { name ?? id }

  /// Those the parent lists, by their names as a person reads them.
  static func all(_ told: Any?) -> [OfferedApp] {
    (told as? NSArray ?? []).compactMap(OfferedApp.init).sorted {
      $0.title.localizedStandardCompare($1.title) == .orderedAscending
    }
  }
}

/// What a pane offers: the app in front, by its id, the person's own, then all the device lists.
struct OfferedApps {
  var front: String?
  var own: [OfferedApp] = [], listed: [OfferedApp] = []

  func has(_ id: String) -> Bool { (own + listed).contains { $0.id == id } }

  /// The app a field names, by its id: where it shows an app's name, that app's; else what was typed, an id.
  func id(of typed: String) -> String {
    let typed = typed.trimmingCharacters(in: .whitespaces)
    return (own + listed).first { $0.name == typed }?.id ?? typed
  }

  /// What a field shows of an app: its name, where the device gives one, as its id is not what a person knows it by. Of
  /// two apps of one name, as a build and its debug build, the id, which alone tells which it is.
  func name(of id: String) -> String {
    let all = own + listed
    guard let name = all.last(where: { $0.id == id && $0.name != nil })?.name else { return id }
    return all.contains { $0.name == name && $0.id != id } ? id : name
  }

  /// The app in front, the person's own, then the rest, each once, `chosen` checked, a pick sent to `target`.
  @MainActor func menu(chosen: String, target: AnyObject, action: Selector) -> NSMenu {
    let menu = NSMenu(title: ""), inFront = (own + listed).last { $0.id == front }
    menu.autoenablesItems = false
    var seen: Set<String> = []
    for (heading, apps) in [("In Front", inFront.map { [$0] } ?? []), ("Your Apps", own), ("Other Apps", listed)] {
      let new = apps.filter { seen.insert($0.id).inserted }
      if new.isEmpty { continue }
      if menu.numberOfItems > 0 { menu.addItem(.separator()) }
      menu.addItem(withTitle: MVWord(heading), action: nil, keyEquivalent: "").isEnabled = false
      for app in new {
        let item = app.item(action)
        item.target = target
        item.state = app.id == chosen ? .on : .off
        menu.addItem(item)
      }
    }
    return menu
  }
}

extension OfferedApp {
  /// Its name in the menu with its id under it in small type where the two differ; after it before macOS 14.4, whose
  /// menus have one line for each.
  @MainActor fileprivate func item(_ action: Selector) -> NSMenuItem {
    let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
    item.representedObject = id
    item.indentationLevel = 1
    if title == id { return item }
    if #available(macOS 14.4, *) {
      item.subtitle = id
      return item
    }
    let words = NSMutableAttributedString(string: title, attributes: [.font: NSFont.menuFont(ofSize: 0)])
    let quiet: [NSAttributedString.Key: Any] = [
      .foregroundColor: NSColor.secondaryLabelColor, .font: NSFont.menuFont(ofSize: NSFont.smallSystemFontSize)
    ]
    words.append(NSAttributedString(string: "  " + id, attributes: quiet))
    item.attributedTitle = words
    return item
  }
}

/// An app's id typed in `field`, or chosen under a chevron `name` beside it.
@_cdecl("MVAppPlate") @MainActor
func appPlate(_ field: NSTextField, _ name: NSString, _ target: AnyObject, _ list: Selector) -> NSView {
  let image = MVSymbol("chevron.down", MVQuietColor(), 11, .semibold) ?? NSImage()
  let chevron = MVBarButton(image: image, target: target, action: list)
  chevron.isBordered = false
  chevron.identifier = .init(name as String)
  chevron.setAccessibilityLabel(MVWord("Choose an app"))
  // the symbol alone is 13 by 8 points, less than a pointer is sure to land on
  chevron.widthAnchor.constraint(greaterThanOrEqualToConstant: 20).isActive = true
  chevron.heightAnchor.constraint(greaterThanOrEqualToConstant: 20).isActive = true
  return MVFieldPlate(field, chevron)
}

/// A menu under the plate its button stands on, for a click: a menu takes the screen, which a window kept behind never
/// does.
@MainActor func popMenu(_ menu: NSMenu, under plate: NSView) {
  if MVPlaceIsBehind() || menu.numberOfItems == 0 { return }
  menu.popUp(positioning: nil, at: NSPoint(x: 0, y: plate.isFlipped ? plate.bounds.height + 4 : -4), in: plate)
}
