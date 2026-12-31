// The Help menu's search: AppKit looks through the menus itself, and asks here for the topics of the project's own
// pages.
import AppKit

/// A topic, by the words that find it, each told by its beginning, and what opens its page.
private struct HelpTopic {
  let words: [String], title: String, page: Selector
}

final class HelpSearch: NSObject, NSUserInterfaceItemSearching {
  @MainActor fileprivate static let shared = HelpSearch()

  private let topics = [
    HelpTopic(
      words: ["mock", "stub", "fake", "sahte"], title: "Answer a Request Yourself (Mock)",
      page: #selector(MVAppItems.openRulesHelp(_:)))
  ]

  func searchForItems(withSearch typed: String, resultLimit: Int, matchedItemHandler: @escaping ([Any]) -> Void) {
    let start = typed.trimmingCharacters(in: .whitespaces).lowercased()
    // a letter or two begin nearly any word
    let found = start.count < 3 ? [] : topics.indices.filter { topics[$0].words.contains { $0.hasPrefix(start) } }
    matchedItemHandler(Array(found.prefix(resultLimit)))
  }

  func localizedTitles(forItem item: Any) -> [String] {
    (item as? Int).map { [MVWord(topics[$0].title)] } ?? []
  }

  func performAction(forItem item: Any) {
    guard let page = (item as? Int).map({ topics[$0].page }) else { return }
    // a result is chosen in the menu, on the main thread
    MainActor.assumeIsolated { _ = NSApp.sendAction(page, to: MVAppItems.shared, from: nil) }
  }
}

@_cdecl("MVHelpSearch") @MainActor func helpSearch() -> NSUserInterfaceItemSearching { HelpSearch.shared }
