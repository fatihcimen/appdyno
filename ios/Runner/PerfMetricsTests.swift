import XCTest

/// XCTest's own metrics under `measure()`, apart from the runner's test (one set of metrics per test method).
/// The app is named by APPDYNO_METRICS_APP; xcodebuild passes TEST_RUNNER_-prefixed variables.
final class PerfMetricsTests: XCTestCase {
    @MainActor private func target() throws -> XCUIApplication {
        guard let id = ProcessInfo.processInfo.environment["APPDYNO_METRICS_APP"], !id.isEmpty else {
            throw AgentError("INVALID_ARGUMENT", "APPDYNO_METRICS_APP is required")
        }
        // its scrolls are XCUI's, which would answer an alert over the app
        guard Device.leavesAlerts else {
            throw AgentError("UNSUPPORTED", "this XCTest answers a system alert by itself")
        }
        return XCUIApplication(bundleIdentifier: id)
    }

    /// Scrolls what is on the app's screen, so the caller brings it there first.
    @MainActor func testHitches() throws {
        let app = try target()
        guard #available(iOS 26, *) else { throw XCTSkip("XCTHitchMetric needs iOS 26") }
        app.activate()
        let options = XCTMeasureOptions()
        options.invocationOptions = [.manuallyStop]
        measure(metrics: [XCTHitchMetric(application: app)], options: options) {
            app.swipeUp(velocity: .fast)
            app.swipeUp(velocity: .fast)
            stopMeasuring()
            app.swipeDown(velocity: .fast)
            app.swipeDown(velocity: .fast)
        }
    }

    @MainActor func testLaunch() throws {
        let app = try target()
        let host = ProcessInfo.processInfo.environment
        // what the host holds the app with, as every launch it makes carries it: its language, a probe's library
        app.launchArguments = (host["APPDYNO_METRICS_ARGS"] ?? "").split(separator: "\n").map(String.init)
        let pairs = (host["APPDYNO_METRICS_ENV"] ?? "").split(separator: "\n").map {
            $0.split(separator: "=", maxSplits: 1).map(String.init)
        }
        app.launchEnvironment = Dictionary(pairs.map { ($0[0], $0.count > 1 ? $0[1] : "") }) { $1 }
        measure(metrics: [XCTApplicationLaunchMetric()]) { app.launch() }
    }
}
