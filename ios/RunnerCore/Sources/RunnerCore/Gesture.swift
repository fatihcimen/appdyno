import CoreGraphics
import Foundation

/// The interface's turn that synthesized touches take (UIInterfaceOrientation: portrait 1, upside down 2, landscape
/// right 3, left 4), of a device turned so (UIDeviceOrientation's raw value). Nil lying flat, face up or down, or
/// unknown: the device then does not say how its screen stands, and an app in landscape is no portrait.
public func interfaceTurn(device: Int) -> Int? {
    switch device {
    case 1: return 1
    case 2: return 2
    case 3: return 4 // the device turned left shows the interface turned right
    case 4: return 3
    default: return nil
    }
}

/// The interface's turn a touch goes with: the device's own, else, lying flat, portrait where the app's last read
/// stood taller than wide (`app`: its width and height), as a portrait app on a phone on a desk does. Nil where
/// neither tells: a wide app on a phone lying flat may stand turned either way, and an iPad (`pad`) keeps any of four
/// turns lying flat, with a tall window beside another on a screen in landscape.
public func touchTurn(device: Int, app: (w: Double, h: Double)?, pad: Bool) -> Int? {
    if let turn = interfaceTurn(device: device) { return turn }
    guard !pad, let app, app.h > app.w else { return nil }
    return 1
}

/// Another display than the phone's first, with the app in front on it: the inner one of an iPhone Duo held open. A
/// touch that names no display goes to the first, dark while the phone is open. The inner one lies turned in a phone
/// held upright, so the app's own turn counts there (`turn`, UIInterfaceOrientation), not the device's.
public struct InnerDisplay: Equatable, Sendable {
    public let id: UInt
    private let turn: Int
    /// The app's, as it stands.
    public let size: CGSize

    /// Nil for the first display, and where the app's turn is not known.
    public init?(id: UInt, turn: Int, size: CGSize) {
        guard id > 1, (1 ... 4).contains(turn) else { return nil }
        (self.id, self.turn) = (id, turn)
        // the home screen app's window stands upright whatever its turn
        self.size = turn > 2 && size.height > size.width ? CGSize(width: size.height, height: size.width) : size
    }

    /// Where a point of the app is on the display upright, as an event for that display takes it.
    public func point(_ p: CGPoint) -> CGPoint {
        switch turn {
        case 2: return CGPoint(x: size.width - p.x, y: size.height - p.y)
        case 3: return CGPoint(x: size.height - p.y, y: p.x)
        case 4: return CGPoint(x: p.y, y: size.width - p.x)
        default: return p
        }
    }

    /// Where a frame told on the display upright, as all of the home screen app's are, is drawn in the app's space.
    public func drawn(_ told: CGRect) -> CGRect {
        let turned = CGSize(width: told.height, height: told.width)
        switch turn {
        case 2: return told.offsetBy(dx: size.width - told.maxX - told.minX, dy: size.height - told.maxY - told.minY)
        case 3: return CGRect(origin: CGPoint(x: told.minY, y: size.height - told.maxX), size: turned)
        case 4: return CGRect(origin: CGPoint(x: size.width - told.maxY, y: told.minX), size: turned)
        default: return told
        }
    }

    /// Whether a home screen icon's or widget's frame was told on the display. On an iPhone Duo held open half of them
    /// came in their page's own space, 441 points off, and XCTest had no hit point for those either. With its name
    /// under it an icon is drawn taller than wide, but for a wide widget: one told as it is drawn is not on the
    /// display.
    public func placesIcon(_ told: CGRect) -> Bool {
        let turned = told.width - told.height
        guard turn > 2, abs(turned) >= 0.5 else { return true }
        let wide = max(told.width, told.height) > 1.5 * min(told.width, told.height)
        return wide ? turned < 0 : turned > 4
    }

    /// The elements of a home screen read (`frames` as told, each after its parent) that were not told on the display:
    /// an icon `placesIcon` has no place for with all it holds, and what a widget holds in the widget's own space.
    public func misplaced(_ frames: [CGRect], parents: [Int], isIcon: [Bool]) -> Set<Int> {
        var out: Set<Int> = []
        // the icon each stands in
        var icons: [Int: Int] = [:]
        for (index, frame) in frames.enumerated() {
            if let icon = icons[parents[index]] {
                icons[index] = icon
                if out.contains(icon) || !frames[icon].insetBy(dx: -1, dy: -1).contains(frame) { out.insert(index) }
            } else if isIcon[index], !frame.isEmpty {
                icons[index] = index
                if !placesIcon(frame) { out.insert(index) }
            }
        }
        return out
    }
}

/// The frame an app has: its own element's (`root`), but its first window's where that is the same turned, as on an
/// iPhone Duo's inner display, where the element says the display's.
public func standing(_ root: CGRect, window: CGRect?) -> CGRect {
    guard let window, window.width == root.height, window.height == root.width else { return root }
    return window
}

/// Whether a touch's screen stands upright: by `touchTurn`, and the app's last read (`app`) is not wide, as a game's is
/// on a phone held upright. On a turned screen the synthesizer's touches went as on an upright one, a swipe down along
/// the screen, where XCUI asks the app the way.
public func standsUpright(device: Int, app: (w: Double, h: Double)?, pad: Bool) -> Bool {
    touchTurn(device: device, app: app, pad: pad) == 1 && !(app.map { $0.w > $0.h } ?? false)
}

/**
 * A frame of the home screen app's in the space of an app in landscape, where every other frame and touch is: the home
 * screen app keeps its windows upright (`window`, one's frame) and draws its alert turned in them. `device`,
 * UIDeviceOrientation's raw value, tells the way: turned left (3, its top at the left) or right (4); any other, or a
 * window that turned with the app, leaves the frame as it is.
 */
public func turnedFrame(_ frame: CGRect, window: CGRect, device: Int) -> CGRect {
    guard window.height > window.width else { return frame }
    switch device {
    case 3: return CGRect(x: frame.minY, y: window.width - frame.maxX, width: frame.height, height: frame.width)
    case 4: return CGRect(x: window.height - frame.maxY, y: frame.minX, width: frame.height, height: frame.width)
    default: return frame
    }
}

/**
 * Whether the home screen app's frames turn to the screen's (`turnedFrame`): its `window` stands upright on a device
 * turned to landscape (`device`) under an app in landscape. The read's `root` turned says so; upright it says nothing,
 * as XCTest had the home screen app upright under an iPad's app in landscape, and the app's shape in the `last` read
 * does: an iPhone's first prompt after its home screen came read turned. Neither known, the device's turn is taken.
 */
public func turnsHomeScreen(window: CGRect, device: Int, root: CGRect, last: CGRect?) -> Bool {
    guard device == 3 || device == 4, window.height > window.width else { return false }
    return root.width > root.height || (last.map { $0.width > $0.height } ?? true)
}

/// A point of a finger's path; `t` in the host's milliseconds, or in seconds from the down once on a timeline.
public struct GesturePoint {
    public let x: Double, y: Double, t: Double
}

/// One finger's touch on a timeline of seconds: down at its first point, along its path, up at `liftAt`.
public struct FingerTouch {
    public let path: [GesturePoint], liftAt: Double

    public init(path: [GesturePoint], liftAt: Double) {
        (self.path, self.liftAt) = (path, liftAt)
    }
}

/// A tap's touch, in seconds, which every other lasts at least.
private let tapS = 0.05

/// A finger that stays where it went down for `ms`.
public func pressTouch(x: Double, y: Double, ms: Double) -> FingerTouch {
    FingerTouch(path: [GesturePoint(x: x, y: y, t: 0)], liftAt: max(tapS, ms / 1000))
}

/// Two taps at one point, near enough in time to be one double tap.
public func doubleTapTouches(x: Double, y: Double) -> [FingerTouch] {
    [0, 0.15].map { FingerTouch(path: [GesturePoint(x: x, y: y, t: $0)], liftAt: $0 + tapS) }
}

/// A swipe's finger as XCUI's drag moves it: down for a tap's length, then on a straight line in `ms`, and up as it
/// arrives, so that a list goes as far as by XCUI's.
public func dragTouch(from: (x: Double, y: Double), to: (x: Double, y: Double), ms: Double) -> FingerTouch {
    let arrives = tapS + max(0.02, ms / 1000)
    return FingerTouch(path: [GesturePoint(x: from.x, y: from.y, t: 0), GesturePoint(x: from.x, y: from.y, t: tapS),
                              GesturePoint(x: to.x, y: to.y, t: arrives)], liftAt: arrives)
}

/// A touch sent once: by the synthesizer, which has a time limit, on an `upright` screen (`standsUpright`), and by
/// XCUI, which has none, only on another or where the synthesizer refused. One it gave no word of throws its TIMEOUT.
public func touchOnce(upright: Bool, synthesized: () throws -> Bool, byXCUI: () -> Void) throws {
    if upright, try synthesized() { return }
    byXCUI()
}

/// One finger's straight path as XCUI's drag takes it (`oneFingerDrag`).
public struct FingerDrag {
    public let from: GesturePoint, to: GesturePoint
    /// Seconds pressed at the start, a tap's at least; points a second on the way; seconds held at the end.
    public let press: Double, velocity: Double, hold: Double
}

/**
 * One finger's path as XCUI's drag, which takes the way the screen stands from the app, where no turn is known for
 * the synthesizer (`touchTurn` nil: an iPad lying flat, a wide app on a phone lying flat): pressed at its first point
 * for as long as it rests there, then on a straight line to its last at its mean speed, held there for as long as it
 * rests. Nil for several fingers, which XCUI has no gesture of, for a finger that stays where it went down, and for
 * one that leaves the line or goes back along it, which a drag would cut. Nil too where the app (`app`, its width and
 * height) stands wide or is not known: on an iPad simulator lying flat in landscape a seek's strokes so dragged ran
 * past their row in 7 of 15 seeks, and in portrait in none of 6.
 */
public func oneFingerDrag(_ fingers: [[GesturePoint]], app: (w: Double, h: Double)?) -> FingerDrag? {
    guard let app, app.h > app.w, fingers.count == 1, let path = fingers.first, let from = path.first,
          let to = path.last else { return nil }
    let (runX, runY) = (to.x - from.x, to.y - from.y)
    let distance = hypot(runX, runY)
    guard distance > 0 else { return nil }
    // how far along the line each point is, and how far off it: a point off by more than one is no straight drag
    var along = 0.0
    for sample in path {
        let (offX, offY) = (sample.x - from.x, sample.y - from.y)
        let at = (offX * runX + offY * runY) / distance
        guard abs(offX * runY - offY * runX) / distance <= 1, at >= along - 1, at <= distance + 1 else { return nil }
        along = max(along, at)
    }
    // the last point still where it went down, and the first where it ends: before and after are rests
    let left = path.last { $0.x == from.x && $0.y == from.y } ?? from
    let arrived = path.first { $0.x == to.x && $0.y == to.y } ?? to
    return FingerDrag(from: from, to: to, press: max(0.05, (left.t - from.t) / 1000),
                      velocity: distance / max(0.02, (arrived.t - left.t) / 1000), hold: (to.t - arrived.t) / 1000)
}

/**
 * A gesture's fingers on one timeline, as the protocol has them: down together at their first sample and
 * up together after the last sample of any. Offsets only rise: two samples at one time go a millisecond
 * apart, as what the event synthesizer does with equal offsets was not tried.
 */
public func gestureTimeline(_ fingers: [[GesturePoint]]) throws -> (fingers: [[GesturePoint]], liftAt: Double) {
    guard fingers.allSatisfy({ !$0.isEmpty }), let start = fingers.compactMap({ $0.first?.t }).min() else {
        throw AgentError("INVALID_ARGUMENT", "a gesture needs a finger, each with a sample")
    }
    var last = 0.0
    let timed = try fingers.map { f -> [GesturePoint] in
        var out: [GesturePoint] = []
        for (index, sample) in f.enumerated() {
            if index > 0, sample.t < f[index - 1].t {
                throw AgentError("INVALID_ARGUMENT", "a finger's samples go back in time")
            }
            let t = index == 0 ? 0 : max((sample.t - start) / 1000, out[index - 1].t + 0.001)
            out.append(GesturePoint(x: sample.x, y: sample.y, t: t))
        }
        last = max(last, out[out.count - 1].t)
        return out
    }
    // as long as a tap's touch at least; the last sample keeps a moment of its own
    return (timed, max(0.05, last + 0.01))
}

/**
 * When a touch lifts, in seconds from its start: once, and for a runner's first on a simulator once more 0.45 s later.
 * XCTest makes each touch on a virtual screen of its own and takes it away about 100 ms after the last lift. On a
 * hosted Mac it went before the lift was handled, twice, each time a runner's first touch, and the system cancelled
 * the touch. A second lift does nothing to the app, and the screen stays the longer for it.
 */
public func touchLifts(at: Double, first: Bool) -> [Double] {
    first ? [at, at + 0.45] : [at]
}
