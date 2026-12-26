// What the parent answers the Data pane, read once into a type of its own: a line of progress, a part read, a file
// opened, a table's rows, what an act came to, or why not. A key that is missing or of another kind is as one never
// told.
import AppKit

/// Whose data a part is.
struct DataOwner {
  let app: String?
  /// The app as a person knows it: its id where the device gives no name.
  let name: String
  let groups: [String]

  init(_ told: Told) {
    app = told.words("app")
    name = told.words("appName") ?? app ?? ""
    groups = told.list("groups").compactMap { $0 as? String }
  }

  var says: String { MVFormat("The data of %@", [name]) }
}

/// A part of an app's data, as read.
struct DataPart {
  let part: MVDataPart
  let owner: DataOwner
  let told: Told

  /// What the head says of it: whose data it is, and how many values it hides, or files it does not list.
  var says: String {
    let hidden = told.count("hidden"), more = told.count("more")
    if hidden > 0 {
      let one = "The data of %@: %@ value hidden as a secret", many = "The data of %@: %@ values hidden as secrets"
      return MVFormat(hidden == 1 ? one : many, [owner.name, String(hidden)])
    }
    if more > 0 {
      let one = "The data of %@: %@ more file not listed", many = "The data of %@: %@ more files not listed"
      return MVFormat(more == 1 ? one : many, [owner.name, String(more)])
    }
    return owner.says
  }
}

/// A file opened: a picture by where its copy is, or the words that show of it.
struct DataOpened {
  let path: String
  let picture: String?
  let text: String

  init?(_ told: Told) {
    if told.all["opened"] == nil { return nil }
    path = told.words("opened") ?? ""
    picture = told.words("picture")
    var text = "\(path)  ·  \(told.words("size") ?? "")\n\n"
    for table in told.list("tables").map({ DataTableNamed(Told($0)) }) { text += "\(table.name)  ·  \(table.says)\n" }
    if let none = told.words("none") { text += MVSentence(none) }
    text += told.all["text"] as? String ?? ""
    if told.flag("cut") == true { text += "\n\n\(MVWord("Only the start of the file is shown"))" }
    self.text = text
  }
}

/// A table's rows or a query's, with how many: all, or the first the parent reads.
struct DataFound {
  let table: DataTable
  let says: String
  /// The table's row, by its key; none for a query's rows.
  let key: String?
  var isQuery: Bool { key == nil }

  init?(_ told: Told) {
    if told.all["table"] == nil { return nil }
    key = told["table"].words("name").map { "t:\(told["table"].words("path") ?? "")\n\($0)" }
    let rows = told.list("rows"), count = MVCount(UInt(rows.count))
    table = DataTable(columns: told.list("columns").map { $0 as? String ?? "" }, rows: rows)
    says = told.flag("more") == true
      ? MVFormat("The first %@ rows", [count]) : MVFormat(rows.count == 1 ? "%@ row" : "%@ rows", [count])
  }
}

enum DataAnswer {
  case line(String), closed(DataOwner), read(DataPart), opened(DataOpened), found(DataFound), container(String)
  /// What an act came to, or why nothing was read: the parent's words of it, whole as the head's band takes them.
  case act(String, isRefused: Bool)

  init?(_ told: Told) {
    let part = told.words("part"), owner = DataOwner(told)
    if let line = told.all["line"] as? String {
      self = .line(line)
    } else if part == "closed" {
      self = .closed(owner)
    } else if let part = MVDataPart.allCases.first(where: { $0.name == part }) {
      self = .read(DataPart(part: part, owner: owner, told: told))
    } else if let opened = DataOpened(told) {
      self = .opened(opened)
    } else if let found = DataFound(told) {
      self = .found(found)
    } else if let container = told.words("reveal") {
      self = .container(container)
    } else if let text = told.all["text"] as? String {
      self = .act(text, isRefused: told.flag("ok") == false)
    } else {
      return nil
    }
  }
}
