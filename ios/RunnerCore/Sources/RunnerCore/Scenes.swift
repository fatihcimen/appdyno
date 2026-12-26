import CoreGraphics

/// `frames`, level by level with their `parents`, on the screen where another process draws a part of it, as iOS's
/// share sheet: XCTest gives what that process shows from the corner of its own scene. iOS 27.2 told a sheet at 9,480
/// so, and a touch on one of its rows went to the page above it, which closed the sheet. The box the scene is in tells
/// where it stands: as large as the scene, which is all it holds. A photo or a document picker's scene begins where the
/// screen does, and is told in its place.
func inPlace(_ frames: [CGRect], parents: [Int]) -> [CGRect] {
    var held = [Int](repeating: 0, count: frames.count)
    for parent in parents where parent >= 0 { held[parent] += 1 }
    // how far what each holds stands from where it is told
    var off = [CGPoint](repeating: .zero, count: frames.count)
    return frames.indices.map { index in
        let told = frames[index], parent = parents[index]
        if parent >= 0 {
            let box = frames[parent]
            let anew = held[parent] == 1 && told.width > 0 && told.height > 0
                && told.origin == .zero && box.origin != .zero
                && abs(told.width - box.width) <= 1 && abs(told.height - box.height) <= 1
            off[index] = off[parent]
            if anew { off[index].x += box.minX; off[index].y += box.minY }
        }
        return told.offsetBy(dx: off[index].x, dy: off[index].y)
    }
}

/// What of a read XCTest told elsewhere than it is drawn: a scrolled web page, and what another process draws.
public struct ToldElsewhere {
    private var pages: [StretchedPage] = []
    private var scenes: [(told: CGRect, placed: CGRect)] = []

    public init() {}

    /// `told`, level by level with their `parents`, where each is drawn on the screen: those told elsewhere are kept.
    public mutating func drawn(_ told: [CGRect], parents: [Int], isWebView: [Bool]) -> [CGRect] {
        let placed = inPlace(told, parents: parents)
        scenes += zip(told, placed).filter { $0 != $1 }.map { (told: $0, placed: $1) }
        let read = asDrawn(placed, parents: parents, isWebView: isWebView)
        pages += read.pages
        return read.frames
    }

    /// Where another process draws what XCTest tells at `frame`, by an element read by itself; nil where none does.
    public func inScene(_ frame: CGRect) -> CGRect? { scenes.first { $0.told == frame }?.placed }

    /// The frame of an element read by itself, as the read has it.
    public func drawn(_ frame: CGRect) -> CGRect {
        inScene(frame) ?? pages.reduce(frame) { now, page in now == frame ? page.drawn(now) : now }
    }
}
