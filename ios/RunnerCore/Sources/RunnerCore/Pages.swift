import CoreGraphics

/// A web page whose elements XCTest tells lower than they are drawn. Once a finger has scrolled a page, iOS 27.2 gives
/// the top of each element in it, counted from the top of its document, and its height a thousandth more: 84 pt at the
/// end of an article of 84,000, where a tap met another link. Its left and its width are as drawn, and so is the
/// document's top. The page itself says whole points, so its elements tell whether they were stretched.
public struct StretchedPage: Equatable {
    /// Where the page's document begins on the screen.
    public let top: CGFloat
    static let stretch: CGFloat = 1.001
    /// How many elements of a page are looked at to know it for stretched.
    static let looked = 32

    init(top: CGFloat) { self.top = top }

    /// The page whose document begins at `top` and holds `parts`; nil where they are as drawn.
    init?(top: CGFloat, parts: [CGRect]) {
        let tops = parts.map { $0.minY - top }
        // XCTest's own numbers are single floats: up to 0.008 off at 100,000 pt
        guard tops.contains(where: { !isWhole($0, within: 0.02) }),
              tops.allSatisfy({ isWhole($0 / StretchedPage.stretch, within: 0.02) }) else { return nil }
        self.top = top
    }

    /// A frame of the page as it is drawn.
    func shrunk(_ frame: CGRect) -> CGRect {
        CGRect(x: frame.minX, y: top + (frame.minY - top) / StretchedPage.stretch,
               width: frame.width, height: frame.height / StretchedPage.stretch)
    }

    /// The frame of an element read by itself, on the screen: as drawn where its height says it was stretched, else as
    /// it is told. The page may have moved since `top` was read: 1,000 pt of that are one point here.
    public func drawn(_ frame: CGRect) -> CGRect {
        !isWhole(frame.height, within: 0.0005) && isWhole(frame.height / StretchedPage.stretch, within: 0.0005)
            ? shrunk(frame) : frame
    }
}

private func isWhole(_ number: CGFloat, within: CGFloat) -> Bool { abs(number - number.rounded()) <= within }

/// `frames`, level by level with their `parents`, those of a web page's elements as they are drawn, and the pages that
/// were told otherwise. The page is the innermost web view's: boxes of one child each, then its document.
public func asDrawn(_ frames: [CGRect], parents: [Int], isWebView: [Bool])
    -> (frames: [CGRect], pages: [StretchedPage]) {
    guard isWebView.contains(true) else { return (frames, []) }
    var children = [[Int]](repeating: [], count: frames.count)
    var holdsWebView = [Bool](repeating: false, count: frames.count)
    for index in parents.indices.reversed() where parents[index] >= 0 {
        children[parents[index]].append(index)
        if isWebView[index] || holdsWebView[index] { holdsWebView[parents[index]] = true }
    }
    /// What `index` holds, level by level, at most `limit` of it.
    func within(_ index: Int, limit: Int) -> [Int] {
        var found = children[index], head = 0
        while head < found.count, found.count < limit { found += children[found[head]]; head += 1 }
        return Array(found.prefix(limit))
    }
    var drawn = frames, pages: [StretchedPage] = []
    for view in frames.indices where isWebView[view] && !holdsWebView[view] {
        var box = view
        while children[box].count == 1 {
            box = children[box][0]
            let parts = within(box, limit: StretchedPage.looked).map { frames[$0] }
            guard let page = StretchedPage(top: frames[box].minY, parts: parts) else { continue }
            for index in within(box, limit: .max) { drawn[index] = page.shrunk(frames[index]) }
            pages.append(page)
            break
        }
    }
    return (drawn, pages)
}
