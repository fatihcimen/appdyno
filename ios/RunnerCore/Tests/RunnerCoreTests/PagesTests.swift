@testable import RunnerCore
import XCTest

/// A long article of 83,633 pt in an app, its frames as XCTest gave them once a finger had scrolled it by 930.
final class PagesTests: XCTestCase {
    /// The app, two web views, what lies beside the page, the page's three boxes, its document and what that holds.
    private let parents = [-1, 0, 1, 2, 2, 4, 5, 6, 7, 8, 8, 8, 8, 10]
    private let isWebView = [false, true, true, false, true] + [Bool](repeating: false, count: 9)
    private func frames(_ page: [CGRect]) -> [CGRect] {
        let view = CGRect(x: 0, y: 0, width: 402, height: 874)
        return [view, view, view, CGRect(x: 0, y: 748, width: 402, height: 126), view, view, view] + page
    }

    private var scrolled: [CGRect] {
        frames([
            CGRect(x: 0, y: -814, width: 402, height: 874),
            CGRect(x: 0, y: -814, width: 402, height: 83716.640625),
            CGRect(x: 16, y: -595.781982421875, width: 370, height: 88.08798217773438),
            CGRect(x: 16, y: -507.6940002441406, width: 306, height: 34.034027099609375),
            CGRect(x: 338, y: -520.70703125, width: 48, height: 49.04901123046875),
            CGRect(x: 16, y: 31987.76953125, width: 66, height: 21.0234375),
            CGRect(x: 144, y: -500.6869812011719, width: 166, height: 19.01898193359375)
        ])
    }

    func testPutsAScrolledPageWhereItIsDrawn() {
        let read = asDrawn(scrolled, parents: parents, isWebView: isWebView)
        XCTAssertEqual(read.frames.suffix(7).map(box), [
            [0, -814, 402, 60], [0, -814, 402, 82819], [16, -596, 386, -508], [16, -508, 322, -474],
            [338, -521, 386, -472], [16, 31955, 82, 31976], [144, -501, 310, -482]
        ])
        XCTAssertEqual(read.frames.prefix(7), scrolled.prefix(7))
        XCTAssertEqual(read.pages, [StretchedPage(top: -814)])
    }

    func testLeavesAPageNotYetScrolled() {
        let still = frames([
            CGRect(x: 0, y: 116, width: 402, height: 874), CGRect(x: 0, y: 116, width: 402, height: 83633),
            CGRect(x: 16, y: 334, width: 370, height: 88), CGRect(x: 16, y: 422, width: 306, height: 34),
            CGRect(x: 338, y: 409, width: 48, height: 49), CGRect(x: 16, y: 32885, width: 66, height: 21),
            CGRect(x: 144, y: 429, width: 166, height: 19)
        ])
        let read = asDrawn(still, parents: parents, isWebView: isWebView)
        XCTAssertEqual(read.frames, still)
        XCTAssertEqual(read.pages, [])
    }

    func testLeavesAPageOfOtherFractions() {
        // a wide page shown small: no thousandth, only a zoom
        let zoomed = frames([
            CGRect(x: 0, y: -814, width: 402, height: 874), CGRect(x: 0, y: -814, width: 402, height: 34289.53),
            CGRect(x: 6.56, y: -724.62, width: 151.7, height: 36.08),
            CGRect(x: 6.56, y: -688.54, width: 125.46, height: 13.94),
            CGRect(x: 138.58, y: -693.87, width: 19.68, height: 20.09),
            CGRect(x: 6.56, y: 12621.29, width: 27.06, height: 8.61),
            CGRect(x: 59.04, y: -685.67, width: 68.06, height: 7.79)
        ])
        XCTAssertEqual(asDrawn(zoomed, parents: parents, isWebView: isWebView).frames, zoomed)
    }

    func testLeavesAScreenWithNoPage() {
        let list = [CGRect(x: 0, y: 0, width: 402, height: 874), CGRect(x: 0, y: 40.04, width: 402, height: 44.044)]
        let read = asDrawn(list, parents: [-1, 0], isWebView: [false, false])
        XCTAssertEqual(read.frames, list)
    }

    func testPutsAnElementReadByItselfWhereItIsDrawn() {
        // a field 71,000 pt down the page, read once the page has moved a little on
        let page = StretchedPage(top: -71477)
        let told = CGRect(x: 16, y: 424.549, width: 200, height: 40.04)
        XCTAssertEqual(box(page.drawn(told)), [16, 353, 216, 393])
        // the app's own field over the page stands as it is told
        let bar = CGRect(x: 16, y: 84, width: 200, height: 44)
        XCTAssertEqual(page.drawn(bar), bar)
        let thirds = CGRect(x: 16, y: 84.333, width: 200, height: 44.333)
        XCTAssertEqual(page.drawn(thirds), thirds)
    }
}
