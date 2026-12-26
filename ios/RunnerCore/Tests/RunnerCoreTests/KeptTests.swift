@testable import RunnerCore
import XCTest

final class KeptTests: XCTestCase {
    /// A page of three sections, a box and its words in each, only the last one's on the screen, read level by level.
    private let parents = [-1, 0, 0, 0, 1, 2, 3]
    private let shown = [true, false, false, true, false, false, true]

    func testKeepsWhatShowsBeforeWhatDoesNot() {
        XCTAssertEqual(kept(parents: parents, shown: shown, limit: 5), [0, 1, 2, 3, 6])
    }

    func testKeepsAllWithinTheLimit() {
        XCTAssertEqual(kept(parents: parents, shown: shown, limit: 7), Array(0 ..< 7))
    }

    func testKeepsWhatAShownNodeStandsIn() {
        // a box of no height that holds a dialog
        XCTAssertEqual(kept(parents: [-1, 0, 0, 2, 3], shown: [true, false, false, false, true], limit: 4),
                       [0, 2, 3, 4])
    }

    func testStopsAtTheLimitWhereMoreShows() {
        XCTAssertEqual(kept(parents: [-1, 0, 0, 0], shown: [true, true, true, true], limit: 2), [0, 1])
    }
}
