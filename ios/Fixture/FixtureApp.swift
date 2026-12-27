import os
import SwiftUI

private let linkLog = Logger(subsystem: "dev.appdyno.fixture", category: "link")

/// A known cost by name, from `APPDYNO_FIXTURE_<NAME>_MS`, from the launch argument `-cost_<name> <ms>`, or kept by
/// `appdyno-fixture://cost/<name>/<ms>` (0 clears it): a phone's flow launches the app with no environment, so a cost
/// has to outlive a stop.
func fixtureCost(_ name: String) -> Double? {
    let env = ProcessInfo.processInfo.environment["APPDYNO_FIXTURE_\(name.uppercased())_MS"]
    if let ms = env.flatMap(Double.init) { return ms }
    let kept = UserDefaults.standard.double(forKey: "cost_\(name)")
    return kept > 0 ? kept : nil
}

/// `APPDYNO_MARK <id> begin` and `end` in the app's log around a sleep of `ms`, off the main thread: a span of a known
/// length on the device's own clock, for `appdyno measure --marks log`.
func markAround(_ id: String, ms: UInt32) {
    DispatchQueue.global(qos: .userInitiated).async {
        linkLog.log("APPDYNO_MARK \(id, privacy: .public) begin")
        usleep(ms * 1000)
        linkLog.log("APPDYNO_MARK \(id, privacy: .public) end")
    }
}

/// The iOS fixture: the same screens as the Android one, where the platform has them.
/// `appdyno-fixture://open/<screen>` opens a screen directly; `appdyno-fixture://log/<text>` writes `<text>` to the
/// app's log, a line a phone's log reader can be checked against with the app left running;
/// `appdyno-fixture://mark/<id>/<ms>` marks a span of `ms` there; `appdyno-fixture://pref/<key>/<value>` sets a
/// preference as an app does, left for the system to write down. `APPDYNO_FIXTURE_SCREEN`
/// names the screen a start shows first, as an app whose first screen is its carousel.
@main
struct FixtureApp: App {
    @UIApplicationDelegateAdaptor(PushDelegate.self) private var pushes
    @State private var path = ProcessInfo.processInfo.environment["APPDYNO_FIXTURE_SCREEN"].map { [$0] } ?? []
    @State private var lastLink = ""

    /// A slow start of a known length: a launch reading must rise by it. Its first line says it started, which a log
    /// followed from the launch has, and one followed from later has not.
    init() {
        linkLog.log("appdyno-fixture started")
        NSLog("ZZ started")
        if let ms = fixtureCost("startup") { usleep(UInt32(ms) * 1000) }
        if let ms = fixtureCost("cpu") { DispatchQueue.global(qos: .userInitiated).async { knownCpuCost(ms) } }
    }

    var body: some Scene {
        WindowGroup {
            NavigationStack(path: $path) {
                Home(path: $path, lastLink: lastLink)
                    .navigationDestination(for: String.self) { screen($0) }
            }
            .onOpenURL { url in
                NSLog("ZZ link %@ over %@", url.absoluteString, path.joined(separator: ","))
                lastLink = url.absoluteString
                if url.host == "open", let key = url.pathComponents.last { path = [key] }
                // public: a phone's log shows an NSLog line, or a string not marked so, as `<private>`
                if url.host == "log" { linkLog.log("appdyno-fixture log \(url.lastPathComponent, privacy: .public)") }
                if url.host == "mark", url.pathComponents.count == 3, let ms = UInt32(url.lastPathComponent) {
                    markAround(url.pathComponents[1], ms: ms)
                }
                if url.host == "cost", url.pathComponents.count == 3, let ms = Double(url.lastPathComponent) {
                    UserDefaults.standard.set(ms, forKey: "cost_\(url.pathComponents[1])")
                    UserDefaults.standard.synchronize()
                }
                // left to the system to write down, as an app's own preference is
                if url.host == "pref", url.pathComponents.count == 3 {
                    UserDefaults.standard.set(url.lastPathComponent, forKey: url.pathComponents[1])
                }
            }
        }
    }

    @ViewBuilder func screen(_ key: String) -> some View {
        if let make = Self.screens[key] {
            make(key)
        } else {
            Text("Unknown screen: \(key)")
        }
    }

    /// A marquee's key is its mode as well.
    private static let marquee: (String) -> AnyView = { AnyView(MarqueeScreen(mode: $0)) }
    /// A slow web page's key says whether it shows at once.
    private static let slowWeb: (String) -> AnyView = { AnyView(SlowWebScreen(open: $0 == "web_slow_open")) }

    private static let screens: [String: (String) -> AnyView] = [
        "form": { _ in AnyView(FormScreen()) },
        "focus_drop": { _ in AnyView(FocusDropScreen()) },
        "list": { _ in AnyView(ListScreen()) },
        "search": { _ in AnyView(SearchScreen()) },
        "list_heavy": { _ in AnyView(CostListScreen(drawMs: 40)) },
        "list_stall": { _ in AnyView(CostListScreen(stallMs: 1000)) },
        "dialog": { _ in AnyView(DialogScreen()) },
        "sheet": { _ in AnyView(SheetScreen()) },
        "sheet_later": { _ in AnyView(SheetScreen(laterMs: fixtureCost("sheet_later") ?? 1500)) },
        "covered_sheet": { _ in AnyView(CoveredScreen()) },
        "covered_uikit": { _ in AnyView(CoveredScreen(uikit: true)) },
        "covered_coach": { _ in AnyView(CoachScreen()) },
        "moves_on": { _ in AnyView(MovesOnScreen()) },
        "keychain": { _ in AnyView(KeychainScreen()) },
        "crash": { _ in AnyView(CrashScreen()) },
        "biometric": { _ in AnyView(BiometricScreen()) },
        "ticker": { _ in AnyView(TickerScreen()) },
        "copies_banner": { _ in AnyView(CopiesUnderBannerScreen()) },
        "copies_carousel": { _ in AnyView(CopiesCarouselScreen()) },
        "delayed": { _ in AnyView(DelayedScreen()) },
        "permission": { _ in AnyView(PermissionScreen()) },
        "late": { _ in AnyView(LateScreen()) },
        "gestures": { _ in AnyView(GesturesScreen()) },
        "memory": { _ in AnyView(MemoryScreen()) },
        "cpu": { _ in AnyView(CpuScreen()) },
        "stall": { _ in AnyView(StallScreen()) },
        "frames": { _ in AnyView(FramesScreen()) },
        "noise": { _ in AnyView(NoiseScreen()) },
        "leak": { _ in AnyView(LeakScreen()) },
        "network": { _ in AnyView(NetworkScreen()) },
        // by its link alone: the crash seeded there is for a fault sweep's own flow
        "faults": { _ in AnyView(FaultsScreen()) },
        "code": { _ in AnyView(CodeScreen()) },
        "slide": { _ in AnyView(SlideScreen()) },
        "a11y": { _ in AnyView(A11yScreen()) },
        "web": { _ in AnyView(WebScreen()) },
        "web_slow": slowWeb, "web_slow_open": slowWeb,
        "canvas": { _ in AnyView(CanvasScreen()) },
        "marquee": marquee, "marquee_jumps": marquee, "marquee_back": marquee, "marquee_cut": marquee,
        "locale": { _ in AnyView(LocaleScreen()) },
        "turkish": { _ in AnyView(TurkishScreen()) },
        "push": { _ in AnyView(PushScreen()) },
        "uikit": { _ in AnyView(UIKitScreen()) },
        "lifecycle": { _ in AnyView(LifecycleScreen()) },
        "fold": { _ in AnyView(FoldScreen()) },
        "photos": { _ in AnyView(PhotosScreen()) },
        "data": { _ in AnyView(DataScreen()) }
    ]
}
