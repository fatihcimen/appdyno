import SwiftUI

/// A spinner for 1.5 s (and the known cost `delayed` more), then the content: a settle waits for the spinner to go.
struct DelayedScreen: View {
    @State private var loaded = false

    var body: some View {
        VStack(spacing: 12) {
            if loaded { Text("Loaded").accessibilityIdentifier("loaded") } else { ProgressView() }
            Spacer()
        }
        .padding()
        .task {
            try? await Task.sleep(for: .milliseconds(1_500 + (fixtureCost("delayed") ?? 0)))
            loaded = true
        }
    }
}
