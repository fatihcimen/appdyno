import SwiftUI

/// A screen seeded for a fault sweep, opened by its link alone (`appdyno-fixture://open/faults`) and by no other
/// screen, as a crash here must stay off every other flow's way. Load asks the server typed for its list, then its
/// promo, each giving up after five seconds. The list is checked, its status and its JSON, and a failure of it says so
/// on the screen; the promo is not, and any failure of it ends the app, as one that trusts its server does.
struct FaultsScreen: View {
    @State private var base = ""
    @State private var list = ""
    @State private var promo = ""

    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 5
        return URLSession(configuration: configuration)
    }()

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("Server", text: $base)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("faults_base")
            Button("Load") { Task { await load() } }.accessibilityIdentifier("faults_load")
            Text(list).accessibilityIdentifier("faults_list")
            Text(promo).accessibilityIdentifier("faults_promo")
            Spacer()
        }
        .padding()
    }

    private func load() async {
        let at = base.hasSuffix("/") ? String(base.dropLast()) : base
        list = "Loading"
        let items = await json(at, "list")?["items"] as? [String]
        list = items.map { "Items: \($0.joined(separator: ", "))" } ?? "Couldn't load the list. Try again"
        guard let url = URL(string: "\(at)/promo"),
              let got = try? await Self.session.data(from: url),
              let object = try? JSONSerialization.jsonObject(with: got.0) as? [String: Any],
              let text = object["promo"] as? String
        else { fixtureCrash("the promo did not load") }
        promo = "Promo: \(text)"
    }

    /// A JSON object the server answered at `path` with a status of 2xx; none for any other answer, or none at all.
    private func json(_ at: String, _ path: String) async -> [String: Any]? {
        guard let url = URL(string: "\(at)/\(path)"),
              let got = try? await Self.session.data(from: url),
              let status = (got.1 as? HTTPURLResponse)?.statusCode,
              (200..<300).contains(status)
        else { return nil }
        return try? JSONSerialization.jsonObject(with: got.0) as? [String: Any]
    }
}
