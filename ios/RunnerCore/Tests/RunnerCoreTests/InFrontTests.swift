@testable import RunnerCore
import XCTest

/// Which app is in front by what iOS says of its apps, as phones and simulators gave it.
final class InFrontTests: XCTestCase {
    private let home = "com.apple.springboard"

    func testIsTheFirstAppOfTheListButTheHomeScreen() {
        XCTAssertEqual(appInFront(["dev.appdyno.fixture"], home: home), .listed(0))
        // an alert brings the home screen app along
        XCTAssertEqual(appInFront([home, "dev.appdyno.fixture"], home: home), .listed(1))
        XCTAssertEqual(appInFront([nil, "dev.appdyno.fixture"], home: home), .listed(1))
    }

    func testIsTheHomeScreenWhereTheListHasNoOther() {
        XCTAssertEqual(appInFront([], home: home), .home)
        XCTAssertEqual(appInFront([home], home: home), .home)
    }

    /// An iPhone Duo on iOS 27.3 listed its Siri app alone, over the home screen and over the fixture.
    func testIsNotToldByAListThatNamesSiri() {
        XCTAssertEqual(appInFront(["com.apple.campo"], home: home), .untold)
        XCTAssertEqual(appInFront([home, "com.apple.campo"], home: home), .untold)
    }

    /// The apps that ran on that Duo, and whether XCTest took each for in front.
    func testIsThenTheRunningAppThatIsNoPartOfTheSystem() {
        let system: [(id: String?, inFront: Bool)] = [
            ("com.apple.InputUI", true), ("com.apple.campo", true), (home, true), ("com.apple.camera", false),
            (nil, true)
        ]
        XCTAssertNil(appInFront(ofRunning: system, home: home))
        XCTAssertNil(appInFront(ofRunning: system + [("dev.appdyno.fixture", false)], home: home))
        XCTAssertEqual(appInFront(ofRunning: system + [("dev.appdyno.fixture", true)], home: home), 5)
    }
}
