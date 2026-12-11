import SwiftUI
import WebKit

/// One request through a session of its own, as most apps make it: what is typed, else APPDYNO_FIXTURE_FETCH_URL.
/// APPDYNO_FIXTURE_NO_PROXY: past a proxy a phone's Wi-Fi may name, as a known download must reach its server.
/// Each button makes it another way an app does, for what reads or changes a request to be held to:
/// Post sends a JSON body and a credential in a header; Upload a body by a stream, longer than what a reader keeps;
/// Config goes by a session whose configuration adds headers and gives up after two seconds; Pin by a session whose
/// delegate refuses every server's certificate, as an app that pins refuses all but its own; Others makes what no
/// protocol of the URL loading system carries: a web view, a background session's configuration, and a WebSocket task
/// to the address typed. Socket opens a WebSocket there, sends a text and three bytes, and counts what comes back;
/// Events reads a stream of server-sent events as they come; Burst makes two requests on one tap, one of them twice, as
/// a screen that fetches the same thing again does, and logs a line as it sends each. A failure's code says which kind
/// it was.
struct NetworkScreen: View {
    @State private var url = ProcessInfo.processInfo.environment["APPDYNO_FIXTURE_FETCH_URL"] ?? ""
    @State private var result = ""
    @State private var answer = ""
    @State private var code = ""

    private enum Way: String, CaseIterable {
        case fetch, post, upload, config, pin, others, socket, events, burst
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            TextField("URL", text: $url)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("url_input")
            ForEach(rows, id: \.self) { row in
                HStack(spacing: 16) {
                    ForEach(row, id: \.self) { way in
                        Button(way.rawValue.capitalized) { send(way) }.accessibilityIdentifier(way.rawValue)
                    }
                }
            }
            Text(result).accessibilityIdentifier("fetch_result")
            Text(answer).accessibilityIdentifier("fetch_body")
            Text(code).accessibilityIdentifier("fetch_code")
            Spacer()
        }
        .padding()
    }

    /// The buttons in rows of four: more in one are cut on a narrow screen.
    private var rows: [[Way]] {
        stride(from: 0, to: Way.allCases.count, by: 4).map { Array(Way.allCases.dropFirst($0).prefix(4)) }
    }

    private func session(_ way: Way) -> URLSession {
        let configuration = URLSessionConfiguration.default
        if ProcessInfo.processInfo.environment["APPDYNO_FIXTURE_NO_PROXY"] != nil {
            configuration.connectionProxyDictionary = [:]
        }
        if way == .config {
            configuration.httpAdditionalHeaders = [
                "X-Fixture-Config": "on",
                "Authorization": "Bearer config-bearer-0123456789"
            ]
            configuration.timeoutIntervalForRequest = 2
        }
        let delegate = way == .pin ? RefusesTrust() : nil
        return URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
    }

    private func request(_ way: Way, to address: URL) -> URLRequest {
        var request = URLRequest(url: address)
        switch way {
        case .post:
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue("Bearer fixture-bearer-0123456789", forHTTPHeaderField: "Authorization")
            request.httpBody = Data(#"{"user":"fixture","password":"fixture-pass-77"}"#.utf8)
        case .upload:
            let body = Data(repeating: 0x61, count: 100_000)
            request.httpMethod = "POST"
            request.setValue("text/plain", forHTTPHeaderField: "Content-Type")
            request.setValue(String(body.count), forHTTPHeaderField: "Content-Length")
            request.httpBodyStream = InputStream(data: body)
        case .events:
            request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        case .fetch, .config, .pin, .others, .socket, .burst:
            break
        }
        return request
    }

    private func send(_ way: Way) {
        guard let address = URL(string: url) else { result = "failed: not a URL"; return }
        result = ""
        answer = ""
        code = ""
        switch way {
        case .others: others(address)
        case .socket: socket(address)
        case .events: events(request(way, to: address))
        case .burst: burst(address)
        case .fetch, .post, .upload, .config, .pin: fetch(way, address)
        }
    }

    private func fetch(_ way: Way, _ address: URL) {
        let started = Date()
        session(way).dataTask(with: request(way, to: address)) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let took = Int(Date().timeIntervalSince(started) * 1000)
            let text = error.map { "failed: \($0.localizedDescription) in \(took) ms" }
                ?? "fetched \(status) \(data?.count ?? 0) in \(took) ms"
            // the start of what came, where it says it is text: a body of bytes says nothing here
            let type = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Type") ?? ""
            let isText = type.contains("text") || type.contains("json")
            let words = isText ? data.flatMap { String(data: $0.prefix(160), encoding: .utf8) } ?? "" : ""
            let failure = (error as NSError?).map { "error \($0.code)" } ?? ""
            DispatchQueue.main.async {
                result = text
                answer = words
                code = failure
            }
        }.resume()
    }
}

extension NetworkScreen {
    /// A web view that loads nothing, a background configuration no session is made of, and a WebSocket task that
    /// asks the address for an upgrade and shows the first message it is sent.
    fileprivate func others(_ address: URL) {
        _ = WKWebView(frame: .zero)
        _ = URLSessionConfiguration.background(withIdentifier: "dev.appdyno.fixture.background")
        var socket = URLComponents(url: address, resolvingAgainstBaseURL: false)
        socket?.scheme = "ws"
        result = "made 3"
        guard let url = socket?.url else { return }
        let task = URLSession.shared.webSocketTask(with: url)
        task.receive { got in
            let words: String
            switch got {
            case .success(.string(let text)): words = "socket said \(text)"
            case .success: words = "socket said bytes"
            case .failure(let error): words = "socket failed: \(error.localizedDescription)"
            }
            DispatchQueue.main.async { answer = words }
        }
        task.resume()
    }
}

extension NetworkScreen {
    /// GET of the address twice and a POST of it once, at once, each logged as it goes.
    fileprivate func burst(_ address: URL) {
        let sends = [request(.fetch, to: address), request(.fetch, to: address), request(.post, to: address)]
        let urls = session(.burst)
        for one in sends {
            NSLog("appdyno-fixture burst: sending %@ %@", one.httpMethod ?? "GET", address.path)
            urls.dataTask(with: one).resume()
        }
        result = "burst sent \(sends.count)"
    }

    /// A WebSocket to the address typed, as ws or wss: a text and three bytes sent, and what comes back counted.
    fileprivate func socket(_ address: URL) {
        var parts = URLComponents(url: address, resolvingAgainstBaseURL: false)
        parts?.scheme = address.scheme == "https" ? "wss" : "ws"
        guard let url = parts?.url else { return }
        let task = session(.socket).webSocketTask(with: url)
        task.resume()
        task.send(.string("hello")) { _ in }
        task.send(.data(Data([1, 2, 3]))) { _ in }
        result = "socket open"
        receive(task, got: 0)
    }

    /// Each message as it comes, and the socket's end with its code.
    private func receive(_ task: URLSessionWebSocketTask, got: Int) {
        task.receive { message in
            DispatchQueue.main.async {
                switch message {
                case .success(.string(let text)): result = "socket got \(got + 1): \(text)"
                case .success: result = "socket got \(got + 1): bytes"
                case .failure(let error):
                    result = "socket ended after \(got): \(error.localizedDescription)"
                    code = "error \((error as NSError).code)"
                    return
                }
                receive(task, got: got + 1)
            }
        }
    }

    /// A stream of server-sent events, each `data:` line counted as it comes, until the server ends it.
    fileprivate func events(_ request: URLRequest) {
        Task {
            var count = 0
            do {
                let (bytes, _) = try await session(.events).bytes(for: request)
                result = "events open"
                for try await line in bytes.lines where line.hasPrefix("data:") {
                    count += 1
                    result = "events \(count): \(line.dropFirst(5).trimmingCharacters(in: .whitespaces))"
                }
                result = "events ended after \(count)"
            } catch {
                result = "events failed after \(count): \(error.localizedDescription)"
                code = "error \((error as NSError).code)"
            }
        }
    }
}

/// A session's delegate that trusts no server: with it a request to any HTTPS address is cancelled.
private final class RefusesTrust: NSObject, URLSessionDelegate {
    func urlSession(
        _: URLSession,
        didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        let trust = challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust
        completionHandler(trust ? .cancelAuthenticationChallenge : .performDefaultHandling, nil)
    }
}
