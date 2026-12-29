@testable import RunnerCore
import XCTest

/// A form on an iPhone Duo held open, whose fields go up by 24 points 0.4 s after text went in.
final class FollowedTests: XCTestCase {
    private func field(_ label: String?, y: Int, type: String = "TextField", text: String? = nil,
                       flags: Int = Flag.visible | Flag.enabled | Flag.editable) -> Node {
        Node(parent: -1, window: 0, type: type, text: text, label: label, left: 17, top: y - 17, right: 851,
             bottom: y + 17, flags: flags)
    }

    func testPointGoesWithTheElementWhoseMiddleItIs() {
        let was = [field("Your name", y: 89), field("Phone", y: 135)]
        // the text it holds has no say: it is typed meanwhile
        let now = [field("Your name", y: 65, text: "Ada"), field("Phone", y: 111, text: "5")]
        let went = followed(434, 135, was: was, now: now)
        XCTAssertEqual(went?.x, 434)
        XCTAssertEqual(went?.y, 111)
    }

    func testPointStaysWhereNothingTellsWhereItWent() {
        let was = [field("Your name", y: 89), field("Phone", y: 135)]
        // unmoved, gone, hidden, and two alike now
        XCTAssertNil(followed(434, 135, was: was, now: was))
        XCTAssertNil(followed(434, 135, was: was, now: [field("Your name", y: 65)]))
        XCTAssertNil(followed(434, 135, was: was, now: [field("Phone", y: 111, flags: 0)]))
        XCTAssertNil(followed(434, 135, was: was, now: [field("Phone", y: 111), field("Phone", y: 300)]))
        // no element's middle, one of two alike, one with no name
        XCTAssertNil(followed(434, 150, was: was, now: [field("Phone", y: 111)]))
        XCTAssertNil(followed(434, 135, was: was + [field("Phone", y: 300)], now: [field("Phone", y: 111)]))
        XCTAssertNil(followed(434, 135, was: [field(nil, y: 135)], now: [field(nil, y: 111)]))
    }

    func testOfElementsAtOnePlaceTheFirstThatIsToldGoesFirst() {
        // a row and its words: the row has no name of its own
        let was = [field(nil, y: 135, type: "Cell"), field("Phone", y: 135, type: "StaticText")]
        let now = [field(nil, y: 111, type: "Cell"), field("Phone", y: 111, type: "StaticText")]
        XCTAssertEqual(followed(434, 135, was: was, now: now)?.y, 111)
    }
}
