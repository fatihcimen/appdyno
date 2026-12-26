import SwiftUI

/// The language this launch runs in, as an app is told it, and words looked up as an app's localized strings, which a
/// pseudo-language rewrites: one line in a frame of a fixed width that cuts longer words with an ellipsis, and one that
/// wraps and so shows all it holds.
struct LocaleScreen: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(verbatim: "language: \(Locale.preferredLanguages.first ?? "")").accessibilityIdentifier("result")
            Text("This line wraps, and so shows all it holds in any language")
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("locale_whole")
            Text("Your changes are saved")
                .lineLimit(1)
                .frame(width: 240, alignment: .leading)
                .accessibilityIdentifier("locale_cut")
        }
        .padding()
    }
}
