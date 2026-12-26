import XCTest

/// Three cases of a runner that is not appdyno, for `appdyno measure` to wrap with `xcodebuild test`
/// (device-tests/measure-wrap.test.ts): the fixture's list scrolled, a second the app marks in its own log, and a
/// crash. The fixture is installed beforehand and opened by its id: this project builds no app.
final class WrappedCases: XCTestCase {
    @MainActor private func open(_ screen: String) -> XCUIApplication {
        let app = XCUIApplication(bundleIdentifier: "dev.appdyno.fixture")
        app.launchEnvironment["APPDYNO_FIXTURE_SCREEN"] = screen
        app.launch()
        return app
    }

    /// Swiped up five times, as `measure_performance` scroll's round swipes it.
    @MainActor func test1Scroll() {
        let list = open("list").collectionViews["list"]
        XCTAssertTrue(list.waitForExistence(timeout: 10))
        for _ in 0 ..< 5 { list.swipeUp() }
    }

    @MainActor func test2Second() throws {
        open("list").open(try XCTUnwrap(URL(string: "appdyno-fixture://mark/fixture.second/1000")))
        // the app's own second, and the end it logs after it
        sleep(2)
    }

    @MainActor func test3Crash() {
        let app = open("crash")
        app.buttons["crash"].tap()
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 10))
    }
}
