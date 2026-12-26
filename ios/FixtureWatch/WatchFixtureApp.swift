import SwiftUI
import UserNotifications

@main
struct WatchFixtureApp: App {
    var body: some Scene {
        WindowGroup { WatchHome() }
    }
}

/// One list: a button that counts, a field, the app's own alert, the system's permission alert and rows to scroll by.
struct WatchHome: View {
    @State private var taps = 0
    @State private var name = ""
    @State private var asking = false
    @State private var answer = ""
    @State private var allowed = ""

    var body: some View {
        List {
            Button("Tap") { taps += 1 }.accessibilityIdentifier("tap")
            Text("Taps: \(taps)").accessibilityIdentifier("taps")
            TextField("Name", text: $name).accessibilityIdentifier("name")
            Text("Hello, \(name)").accessibilityIdentifier("hello")
            Button("Ask") { asking = true }.accessibilityIdentifier("ask")
            Text("Answer: \(answer)").accessibilityIdentifier("answer")
            Button("Notify") { askToNotify() }.accessibilityIdentifier("notify")
            Text("Notifications: \(allowed)").accessibilityIdentifier("notifications")
            ForEach(1...30, id: \.self) { row in
                Text("Row \(row)").accessibilityIdentifier("row_\(row)")
            }
        }
        .alert("Delete the list?", isPresented: $asking) {
            Button("Delete", role: .destructive) { answer = "Delete" }
            Button("Cancel", role: .cancel) { answer = "Cancel" }
        }
    }

    private func askToNotify() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert]) { granted, _ in
            Task { @MainActor in allowed = granted ? "on" : "off" }
        }
    }
}
