// What a device takes of pushes, read once from what the parent tells: each type as `push` names it, how it goes and
// what it takes, or why it cannot go; and the names of all these as a person reads them.
import AppKit

/// The fields a type may take, by the op's names, in the order they stand.
enum PushField: String, CaseIterable {
  case title, body, image, data

  /// The words before it, and those in it till a person types.
  var title: String {
    switch self {
    case .title: "Title"
    case .body: "Body"
    case .image: "Image"
    case .data: "Data"
    }
  }
  var hint: String {
    switch self {
    case .title: "Order 42"
    case .body: "It has shipped"
    case .image: "A link, or a file on this Mac"
    case .data: "key=value, a line each"
    }
  }
}

/// A type of push this device was told of.
struct PushType {
  /// Its name by the op, and whether the device is an Android one, where a Live Activity's type is a Live Update the
  /// app draws.
  let name: String, isAndroid: Bool
  /// How it goes, in the op's own words; none where it cannot, and why, in a person's.
  let route: String?, why: String?
  let fields: [PushField]
  /// The payload to start from, and the kinds of token its route goes by, the first first.
  let template: String?, tokens: [String]

  init?(_ told: Any, isAndroid: Bool) {
    let type = Told(told)
    guard let name = type.all["type"] as? String else { return nil }
    (self.name, self.isAndroid) = (name, isAndroid)
    (route, why, template) = (type.words("route"), type.words("why"), type.words("template"))
    fields = type.list("fields").compactMap { ($0 as? String).flatMap(PushField.init) }
    tokens = type.list("tokens").compactMap { $0 as? String }
  }

  private var isUpdate: Bool { isAndroid && name == "live_activity" }

  /// As a person reads it: `live_activity` is Live Activity.
  var title: String {
    // VoIP as it is written, not as a word is capitalized
    if name == "voip" { return "VoIP" }
    // Android has no Live Activity: the same push is a data message the app makes its Live Update from
    if isUpdate { return MVWord("Live Update") }
    return MVWord(name.replacingOccurrences(of: "_", with: " ").capitalized)
  }

  /// What it does, in English: the op says how it goes on this device, in its own words, under the pointer.
  var does: String {
    switch name {
    case _ where isUpdate: "A data message the app makes its own Live Update from"
    case "alert": "A notification a person sees, with a title and a body"
    case "background": "No notification: the data goes to the app's own code"
    case "rich": "A notification with an image"
    case "live_activity": "Starts, updates or ends a Live Activity"
    case "tapped": "As if a notification was tapped: the app opens with its data"
    case "voip": "A call coming in, for an app that rings"
    case "widgets": "Asks the app's widgets to load again"
    default: ""
    }
  }

  /// The op's template as a person edits it: one key a line.
  var payload: String? {
    guard let template else { return nil }
    let options: JSONSerialization.WritingOptions = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
    let parsed = try? JSONSerialization.jsonObject(with: Data(template.utf8))
    let pretty = parsed.flatMap { try? JSONSerialization.data(withJSONObject: $0, options: options) }
    return pretty.flatMap { String(data: $0, encoding: .utf8) } ?? template
  }
}

/// The types that cannot go, by why: all of an app with no Firebase Messaging share one line.
func refusals(of types: [PushType]) -> String {
  let refused = types.filter { $0.route == nil && $0.why != nil }
  let whys = NSOrderedSet(array: refused.compactMap(\.why)).compactMap { $0 as? String }
  return whys.map { why in
    refused.filter { $0.why == why }.map(\.title).joined(separator: ", ") + ": " + MVSentence(why)
  }.joined(separator: "\n")
}

/// `key=value` a line, as the op takes them: keys to strings.
func pushData(of text: String) -> [String: String] {
  text.components(separatedBy: .newlines).reduce(into: [:]) { data, line in
    let parts = line.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
    let key = parts.first?.trimmingCharacters(in: .whitespaces) ?? ""
    if !key.isEmpty { data[key] = parts.dropFirst().first ?? "" }
  }
}
