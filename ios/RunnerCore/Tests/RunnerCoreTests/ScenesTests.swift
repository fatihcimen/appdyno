@testable import RunnerCore
import XCTest

/// The share sheet, which another process draws in the app's own: frames as XCTest gave them on iOS 27.2.
final class ScenesTests: XCTestCase {
    /// The app, its sheet, the box the other process's scene is in, the scene, its navigation bar, a row and its words.
    private let parents = [-1, 0, 1, 2, 3, 3, 5]
    private func sheet(at box: CGRect) -> [CGRect] {
        [
            CGRect(x: 0, y: 0, width: 402, height: 874), box, box,
            CGRect(x: 0, y: 0, width: box.width, height: box.height),
            CGRect(x: 0, y: 0, width: box.width, height: 129),
            CGRect(x: 20, y: 250, width: 82, height: 135),
            CGRect(x: 20, y: 338, width: 82, height: 15)
        ]
    }

    /// `frames` in their place, where none is a web view.
    private func inPlace(_ frames: [CGRect], parents: [Int]) -> [CGRect] {
        RunnerCore.inPlace(frames, parents: parents, isWebView: parents.map { _ in false })
    }

    func testPutsWhatAnotherProcessDrawsWhereItsSceneStands() {
        XCTAssertEqual(inPlace(sheet(at: CGRect(x: 9, y: 480, width: 384, height: 385)), parents: parents).map(box), [
            [0, 0, 402, 874], [9, 480, 393, 865], [9, 480, 393, 865], [9, 480, 393, 865],
            [9, 480, 393, 609], [29, 730, 111, 865], [29, 818, 111, 833]
        ])
        // drawn up to its full height
        XCTAssertEqual(
            inPlace(sheet(at: CGRect(x: 0, y: 63, width: 402, height: 811)), parents: parents).suffix(2).map(box),
            [[20, 313, 102, 448], [20, 401, 102, 416]]
        )
    }

    func testPutsAnElementReadByItselfWhereTheReadHadIt() {
        var elsewhere = ToldElsewhere()
        let told = sheet(at: CGRect(x: 9, y: 480, width: 384, height: 385))
        let read = elsewhere.drawn(told, parents: parents, isWebView: parents.map { _ in false })
        XCTAssertEqual(elsewhere.drawn(told[5]), read[5])
        XCTAssertEqual(elsewhere.inScene(told[5]), read[5])
        // the box is the app's own, told where it is
        XCTAssertEqual(elsewhere.drawn(told[2]), told[2])
        XCTAssertNil(elsewhere.inScene(told[2]))
    }

    func testLeavesAWebPageWhereItIsTold() {
        // as XCTest gave the page of a web view under a navigation bar on iOS 27.2: the box its page is in is told from
        // the web view's own corner, and all that box holds where it is drawn
        let view = CGRect(x: 0, y: 116, width: 402, height: 724)
        let told = [
            CGRect(x: 0, y: 0, width: 402, height: 874), view, view, view, CGRect(x: 0, y: 0, width: 402, height: 724),
            view, CGRect(x: 3, y: 158, width: 18, height: 9)
        ]
        var elsewhere = ToldElsewhere()
        let read = elsewhere.drawn(told, parents: [-1, 0, 1, 2, 3, 4, 5],
                                   isWebView: [false, true, true, false, false, false, false])
        XCTAssertEqual(read.suffix(2), told.suffix(2))
        XCTAssertEqual(elsewhere.drawn(told[6]), told[6])
    }

    func testLeavesAScreenOfOneSpace() {
        // a photo picker's scene is as large as the screen, or larger, and begins where it does
        let whole = sheet(at: CGRect(x: 0, y: 0, width: 402, height: 874))
        XCTAssertEqual(inPlace(whole, parents: parents), whole)
        // what begins at the corner of the screen and is not all its holder holds, or not as large, is there
        let box = sheet(at: CGRect(x: 9, y: 480, width: 384, height: 385))
        XCTAssertEqual(inPlace(box, parents: [-1, 0, 1, 2, 2, 3, 5]), box)
        var smaller = box
        smaller[3] = CGRect(x: 0, y: 0, width: 300, height: 385)
        XCTAssertEqual(inPlace(smaller, parents: parents), smaller)
        // nothing is drawn there yet
        let none = sheet(at: CGRect(x: 9, y: 480, width: 0, height: 0))
        XCTAssertEqual(inPlace(none, parents: parents), none)
    }
}
