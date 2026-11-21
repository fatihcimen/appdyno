import SQLite3
import SwiftUI

/// The App Group a simulator's build of the fixture is in: a phone's has no profile with the capability.
private let groupSuite = "group.dev.appdyno.fixture"

/// Held open while the app runs: SQLite folds its write-ahead log into the file as the last connection closes.
@MainActor private var database: OpaquePointer?

/** An app's data to read and write: the greeting shown as the app reads it, which `transfer_files prefs` sets. */
struct DataScreen: View {
    @State private var greeting = ""

    var body: some View {
        VStack(spacing: 12) {
            Text("greeting: \(greeting)").accessibilityIdentifier("result")
            Spacer()
        }
        .padding()
        .onAppear { greeting = writeFixtureData() }
    }
}

/**
 * Preferences of each kind, a token-like one among them; a shared one in the App Group's suite; a file; and a row of a
 * database each time, which stays in its write-ahead log while the app runs. The greeting as the app reads it.
 */
@MainActor func writeFixtureData() -> String {
    let defaults = UserDefaults.standard
    if defaults.object(forKey: "greeting") == nil {
        defaults.set("hello", forKey: "greeting")
        defaults.set(0.5, forKey: "ratio")
        defaults.set(true, forKey: "onboarded")
        defaults.set("fixture-not-a-secret", forKey: "auth_token")
        defaults.set(Date(timeIntervalSince1970: 1_700_000_000), forKey: "installed_at")
        defaults.set(["a", "b"], forKey: "tags")
    }
    defaults.set(defaults.integer(forKey: "launches") + 1, forKey: "launches")
    UserDefaults(suiteName: groupSuite)?.set("from the app", forKey: "shared")
    let files = FileManager.default
    let notes = files.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("notes.json")
    if !files.fileExists(atPath: notes.path) { try? Data(#"{"notes":["milk","bread"]}"#.utf8).write(to: notes) }
    if database == nil {
        let support = files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? files.createDirectory(at: support, withIntermediateDirectories: true)
        sqlite3_open(support.appendingPathComponent("fixture.sqlite").path, &database)
        sqlite3_exec(database, "PRAGMA journal_mode=WAL", nil, nil, nil)
        sqlite3_exec(
            database, "CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT, session_token TEXT)",
            nil, nil, nil
        )
    }
    sqlite3_exec(
        database, "INSERT INTO notes (title, session_token) VALUES ('opened', 'fixture-not-a-secret')", nil, nil, nil
    )
    return defaults.string(forKey: "greeting") ?? ""
}
