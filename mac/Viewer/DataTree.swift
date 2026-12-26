// The Data pane's parts as the parent tells them, read once into types of their own, and their rows as its outline
// lists them: the app's files as the tree they stand in, each preferences file over its keys, each database over its
// tables; what the parent does not read, and a part with nothing in it, said.
import AppKit

extension MVDataPart: CaseIterable {
  public static let allCases: [MVDataPart] = [.files, .prefs, .sql]
  /// The name the parent reads it by.
  var name: String {
    switch self {
    case .files: "files"
    case .prefs: "prefs"
    case .sql: "sql"
    }
  }
}

/// A row by what it holds, as its key says it: the outline keeps what is open and chosen by the key.
enum DataRow {
  case file(String), key(String, file: String), database(String), table(String, database: String)

  init?(_ key: String?) {
    guard let scalars = key?.unicodeScalars, let colon = scalars.firstIndex(of: ":") else { return nil }
    let rest = scalars[scalars.index(after: colon)...], what = String(rest)
    // a key may hold a line break of its own: only the first parts it from its file
    let parts = rest.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: false).map { String($0) }
    let first = parts.first ?? "", last = parts.last ?? ""
    switch String(scalars[..<colon]) {
    case "f": self = .file(what)
    case "p": self = .key(last, file: first)
    case "d": self = .database(what)
    case "t": self = .table(last, database: first)
    default: return nil
    }
  }
}

/// A file or a folder of the app's data, as the parent lists it. Its path stays the system's own string: as a Swift one
/// it was compared letter by letter, 9 ms for 2,000 files, and two spellings of one accent, which are two folders on
/// Android, were one.
private struct DataEntry {
  let path: NSString
  let size: String
  /// How many files a folder holds; nil for a file.
  let files: Int?

  init?(_ told: Told) {
    guard let path = told.words("path") else { return nil }
    self.path = path as NSString
    size = told.words("size") ?? ""
    files = told.flag("folder") == true ? told.count("files") : nil
  }

  var folder: NSString { path.deletingLastPathComponent as NSString }

  /// A folder by what its files come to, a folder of nothing said to be empty: it said 0 B, 0 files.
  private var says: String {
    guard let files else { return size }
    if files == 0 { return MVWord("Empty") }
    return MVFormat(files == 1 ? "%@, %@ file" : "%@, %@ files", [size, String(files)])
  }

  @MainActor var row: MVOutlineRow {
    let key = "f:".appending(path as String), symbol = files == nil ? "doc" : "folder"
    let row = MVOutlineRow(keyed: key, title: path.lastPathComponent, detail: says, symbol: symbol)
    row.help = path as String
    return row
  }
}

/// The files of the app's data, in the order the parent lists them.
struct DataFiles {
  /// Its container is on this Mac, for Finder to show.
  let reveals: Bool
  private let entries: [DataEntry]
  private let folders: Set<NSString>
  /// The app has more files than these.
  private let isCut: Bool

  init(_ told: Told) {
    isCut = told.count("more") > 0
    reveals = told.flag("reveal") == true
    entries = told.list("entries").compactMap { DataEntry(Told($0)) }
    folders = Set(entries.filter { $0.files != nil }.map(\.path))
  }

  func isFolder(_ path: String) -> Bool { folders.contains(path as NSString) }
  /// Whether the app has such a file, or may: past the most the parent lists there are others.
  func mayHave(_ path: String) -> Bool { isCut || entries.contains { $0.path.isEqual(to: path) } }

  /// Each under the folder it stands in, as the parent lists them, wherever that folder came in the list; one of a
  /// folder it does not list at the top.
  @MainActor var rows: [MVOutlineRow] {
    var under: [NSString: [MVOutlineRow]] = [:], opened: [(path: NSString, row: MVOutlineRow)] = []
    for entry in entries {
      let folder = entry.folder, row = entry.row
      under[folder != entry.path && folders.contains(folder) ? folder : "", default: []].append(row)
      if entry.files != nil { opened.append((entry.path, row)) }
    }
    for (path, row) in opened { row.children = under[path] ?? [] }
    return under[""] ?? []
  }
}

/// The app's preferences: each file over its keys, then what the parent does not read.
struct DataPrefs {
  struct Key {
    let name, type, value: String
    /// Whether that is its value as the app has it, not hidden and not cut.
    let isWhole: Bool

    init(_ told: Told) {
      isWhole = told.flag("partial") != true
      name = told.words("key") ?? ""
      type = told.words("type") ?? ""
      value = told.words("value") ?? ""
    }

    /// What Set starts from: hidden or cut, it is not the key's own value, and Set would write the dots over it.
    var field: String { isWhole ? value : "" }
    var says: String { "\(name)  ·  \(type)\n\n\(value)" }
  }

  struct File {
    let name: String
    let keys: [Key]

    init?(_ told: Told) {
      guard let name = told.words("name") else { return nil }
      self.name = name
      keys = told.list("prefs").map { Key(Told($0)) }
    }
  }

  private let files: [File]
  private let unread: [String]

  init(_ told: Told) {
    files = told.list("files").compactMap { File(Told($0)) }
    unread = told.list("unread").compactMap { $0 as? String }
  }

  func key(_ name: String, in file: String) -> Key? {
    files.last { $0.name == file }?.keys.last { $0.name == name }
  }

  @MainActor var rows: [MVOutlineRow] {
    var rows = files.map { file in
      let detail = file.keys.isEmpty ? MVWord("Empty") : nil
      let row = MVOutlineRow(keyed: "pf:\(file.name)", title: file.name, detail: detail, symbol: "doc.text")
      if file.keys.isEmpty { return row }
      row.children = file.keys.map { key in
        MVOutlineRow(
          keyed: "p:\(file.name)\n\(key.name)", title: key.name, detail: "\(key.type)  ·  \(key.value)", symbol: "key")
      }
      return row
    }
    if rows.isEmpty { rows = [note("No preferences file", key: "pn:", symbol: "key")] }
    if unread.isEmpty { return rows }
    let notRead = note("Not read", key: "pu:", symbol: "lock")
    notRead.children = unread.map { MVOutlineRow(keyed: "pu:\($0)", title: $0, detail: nil, symbol: "lock") }
    return rows + [notRead]
  }
}

/// A table of a database, with how many rows it has as a person counts them: one is a row.
struct DataTableNamed {
  let name, says: String

  init(_ told: Told) {
    name = told.words("name") ?? ""
    says = MVFormat(told.count("rows") == 1 ? "%@ row" : "%@ rows", [told.words("rows") ?? "0"])
  }
}

/// The app's databases, each over its tables.
struct DataDatabases {
  private struct Database {
    let path: String
    let isSystem: Bool
    let tables: [DataTableNamed]

    init?(_ told: Told) {
      guard let path = told.words("path") else { return nil }
      self.path = path
      isSystem = told.flag("system") == true
      tables = told.list("tables").map { DataTableNamed(Told($0)) }
    }
  }

  private let databases: [Database]

  init(_ told: Told) { databases = told.list("databases").compactMap { Database(Told($0)) } }

  /// The one a query goes to where none is chosen: the only one there is.
  var only: String? { databases.count == 1 ? databases.first?.path : nil }

  @MainActor var rows: [MVOutlineRow] {
    if databases.isEmpty { return [note("No SQLite database", key: "dn:", symbol: "tablecells")] }
    return databases.map { one in
      // its file's name: a simulator's path, Library/Caches/<the app's id>/Cache.db, was cut off at the Inspector's
      // width
      let file = (one.path as NSString).lastPathComponent
      let title = one.isSystem ? MVFormat("%@, kept by the system", [file]) : file
      let row = MVOutlineRow(keyed: "d:\(one.path)", title: title, detail: nil, symbol: "cylinder")
      row.help = one.path
      row.children = one.tables.map { table in
        MVOutlineRow(
          keyed: "t:\(one.path)\n\(table.name)", title: table.name, detail: table.says, symbol: "tablecells")
      }
      return row
    }
  }
}

/// A row that is no part of the app's data, but what is to say of it.
@MainActor private func note(_ words: String, key: String, symbol: String) -> MVOutlineRow {
  MVOutlineRow(keyed: key, title: MVWord(words), detail: nil, symbol: symbol)
}

/// What was read of each part: none till the parent tells it.
struct DataTold {
  private(set) var files: DataFiles?
  private(set) var prefs: DataPrefs?
  private(set) var databases: DataDatabases?

  mutating func take(_ part: MVDataPart, _ told: Told) {
    switch part {
    case .files: files = DataFiles(told)
    case .prefs: prefs = DataPrefs(told)
    case .sql: databases = DataDatabases(told)
    }
  }

  /// What was read of the other parts goes.
  mutating func keep(only part: MVDataPart) {
    if part != .files { files = nil }
    if part != .prefs { prefs = nil }
    if part != .sql { databases = nil }
  }

  func has(_ part: MVDataPart) -> Bool {
    switch part {
    case .files: files != nil
    case .prefs: prefs != nil
    case .sql: databases != nil
    }
  }

  @MainActor func rows(_ part: MVDataPart) -> [MVOutlineRow] {
    switch part {
    case .files: files?.rows ?? []
    case .prefs: prefs?.rows ?? []
    case .sql: databases?.rows ?? []
    }
  }
}
