import CoreGraphics
@testable import RunnerCore
import XCTest

final class InnerDisplayTests: XCTestCase {
    private let lying = CGSize(width: 951, height: 669)
    private let upright = CGSize(width: 669, height: 951)

    /// An iPhone Duo opened and held upright: its app stands turned left on a display that stands upright, and XCTest's
    /// own tap at 40,129 of it went to 129,911 there.
    func testPointGoesWhereTheDisplayHasItUpright() throws {
        let at = CGPoint(x: 40, y: 129)
        func point(_ turn: Int, _ size: CGSize) throws -> CGPoint {
            try XCTUnwrap(InnerDisplay(id: 2, turn: turn, size: size)).point(at)
        }
        XCTAssertEqual(try point(4, lying), CGPoint(x: 129, y: 911))
        XCTAssertEqual(try point(3, lying), CGPoint(x: 540, y: 40))
        XCTAssertEqual(try point(1, upright), at)
        XCTAssertEqual(try point(2, upright), CGPoint(x: 629, y: 822))
    }

    /// The home screen app keeps its frames upright under an app that lies: its dock's Safari was told at 316,48 and
    /// drawn at 903,316, and a touch there goes back to where it was told.
    func testHomeScreensFramesGoWhereTheyAreDrawn() throws {
        let told = CGRect(x: 286, y: 18, width: 60, height: 60)
        for (turn, size, drawn) in [
            (4, lying, CGRect(x: 873, y: 286, width: 60, height: 60)),
            (3, lying, CGRect(x: 18, y: 323, width: 60, height: 60)),
            (2, upright, CGRect(x: 323, y: 873, width: 60, height: 60)),
            (1, upright, told)
        ] {
            let inner = try XCTUnwrap(InnerDisplay(id: 2, turn: turn, size: size))
            XCTAssertEqual(inner.drawn(told), drawn)
            XCTAssertEqual(inner.point(CGPoint(x: drawn.midX, y: drawn.midY)), CGPoint(x: told.midX, y: told.midY))
        }
    }

    /// Half of a page's icons came in the page's own space, 441 points off, where XCTest had no hit point for them
    /// either: an icon with its name under it is taller than wide, so one told that way was not told on the display.
    func testIconsToldInTheirPagesOwnSpaceHaveNoPlace() throws {
        let faceTime = CGRect(x: 22, y: 250, width: 74, height: 86.7)
        for turn in [3, 4] {
            let inner = try XCTUnwrap(InnerDisplay(id: 2, turn: turn, size: lying))
            // the clock, one with no name in the dock, a square widget and a wide one
            XCTAssertTrue(inner.placesIcon(CGRect(x: 346, y: 243, width: 86.7, height: 64)))
            XCTAssertTrue(inner.placesIcon(CGRect(x: 284, y: 16, width: 64, height: 64)))
            XCTAssertTrue(inner.placesIcon(CGRect(x: 52, y: 326, width: 185, height: 162)))
            XCTAssertTrue(inner.placesIcon(CGRect(x: 52, y: 544, width: 185, height: 338)))
            XCTAssertFalse(inner.placesIcon(faceTime))
            XCTAssertFalse(inner.placesIcon(CGRect(x: 198, y: 52, width: 162, height: 185)))
            XCTAssertFalse(inner.placesIcon(CGRect(x: 52, y: 52, width: 338, height: 185)))
            // a name about as wide as the icon and its name are high tells neither
            XCTAssertFalse(inner.placesIcon(CGRect(x: 193, y: 250, width: 88, height: 86.7)))
        }
        // both spaces stand alike on a display held upright
        XCTAssertTrue(try XCTUnwrap(InnerDisplay(id: 2, turn: 1, size: upright)).placesIcon(faceTime))
    }

    func testWhatAnIconHoldsIsPlacedInsideItAlone() throws {
        let inner = try XCTUnwrap(InnerDisplay(id: 2, turn: 4, size: lying))
        // a list of icons with an icon of no size around each: the clock and its name, a FaceTime out of place with its
        // name, a widget with a text of its own space in it, and one with none
        let frames = [
            CGRect(x: 0, y: 0, width: 669, height: 951), .zero,
            CGRect(x: 346, y: 243, width: 86.7, height: 64), CGRect(x: 412, y: 250, width: 20, height: 50),
            CGRect(x: 22, y: 250, width: 74, height: 86.7), CGRect(x: 30, y: 316, width: 50, height: 20),
            CGRect(x: 52, y: 326, width: 185, height: 162), CGRect(x: 17, y: 17, width: 41, height: 51),
            CGRect(x: 60, y: 340, width: 41, height: 51)
        ]
        let parents = [-1, 0, 1, 2, 1, 4, 1, 6, 6]
        let isIcon = [false, true, true, false, true, false, true, false, false]
        XCTAssertEqual(inner.misplaced(frames, parents: parents, isIcon: isIcon), [4, 5, 7])
    }

    /// The home screen app's window stands upright whatever its turn, and an app's stands as the app does.
    func testSizeIsTheDisplaysAsItStands() {
        XCTAssertEqual(InnerDisplay(id: 2, turn: 4, size: upright)?.size, lying)
        XCTAssertEqual(InnerDisplay(id: 2, turn: 4, size: lying)?.size, lying)
        XCTAssertEqual(InnerDisplay(id: 2, turn: 1, size: upright)?.size, upright)
    }

    /// The first display takes events as it always did, and one whose turn nothing tells is none to send to.
    func testOnlyAnotherDisplayWhoseTurnIsKnownIsOne() {
        XCTAssertNil(InnerDisplay(id: 1, turn: 1, size: upright))
        XCTAssertNil(InnerDisplay(id: 0, turn: 4, size: lying))
        XCTAssertNil(InnerDisplay(id: 2, turn: 0, size: lying))
        XCTAssertNotNil(InnerDisplay(id: 2, turn: 4, size: lying))
    }

    /// The app's own element says the display's frame upright while its windows lie on it.
    func testAppStandsAsItsWindowDoes() {
        let root = CGRect(x: 0, y: 0, width: 669, height: 951)
        let window = CGRect(x: 0, y: 0, width: 951, height: 669)
        XCTAssertEqual(standing(root, window: window), window)
        XCTAssertEqual(standing(root, window: root), root)
        XCTAssertEqual(standing(root, window: nil), root)
        // a window of another size, as a keyboard's or a sheet's, tells nothing of the app's
        XCTAssertEqual(standing(root, window: CGRect(x: 0, y: 600, width: 669, height: 351)), root)
    }
}
