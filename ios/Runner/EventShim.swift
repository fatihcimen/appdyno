import Foundation
import ObjectiveC
import os
import UIKit
import XCTest

/// A tap sent straight to XCTest's event synthesizer (private API): one finger down and up at a screen
/// point, without XCUI's per-tap lookups and interruption checks. Used only when every class and
/// selector is there at run time (APPDYNO_FAST_TAP=0 turns it off); otherwise the public coordinate tap.
@MainActor enum EventShim {
    private typealias InitRecord = @convention(c) (AnyObject, Selector, NSString, Int) -> AnyObject
    private typealias InitRecordOn = @convention(c) (AnyObject, Selector, NSString, UInt, Int) -> AnyObject
    private typealias InitPath = @convention(c) (AnyObject, Selector, CGPoint, Double) -> AnyObject
    private typealias Lift = @convention(c) (AnyObject, Selector, Double) -> Void
    private typealias MoveTo = @convention(c) (AnyObject, Selector, CGPoint, Double) -> Void
    private typealias AddPath = @convention(c) (AnyObject, Selector, AnyObject) -> Void
    private typealias Getter = @convention(c) (AnyObject, Selector) -> AnyObject?
    private typealias Synthesize = @convention(c) (AnyObject, Selector, AnyObject, AnyObject) -> Void
    private typealias InitText = @convention(c) (AnyObject, Selector) -> AnyObject
    private typealias TypeText = @convention(c) (AnyObject, Selector, NSString, Double, UInt64, Bool) -> Void

    private static let recordClass: AnyClass? = NSClassFromString("XCSynthesizedEventRecord")
    private static let pathClass: AnyClass? = NSClassFromString("XCPointerEventPath")
    private static let selInitRecord = NSSelectorFromString("initWithName:interfaceOrientation:")
    private static let selInitRecordOn = NSSelectorFromString("initWithName:displayID:interfaceOrientation:")
    private static let selInitPath = NSSelectorFromString("initForTouchAtPoint:offset:")
    private static let selLift = NSSelectorFromString("liftUpAtOffset:")
    private static let selMove = NSSelectorFromString("moveToPoint:atOffset:")
    private static let selAdd = NSSelectorFromString("addPointerEventPath:")
    private static let selSynth = NSSelectorFromString("eventSynthesizer")
    private static let selSynthesize = NSSelectorFromString("synthesizeEvent:completion:")
    private static let selInitText = NSSelectorFromString("initForTextInput")
    private static let selTypeText = NSSelectorFromString("typeText:atOffset:typingSpeed:shouldRedact:")

    /// The display the app in front stood on in the last read, where it is not the first: every event is sent to it.
    static var inner: InnerDisplay?

    /// Whether this XCTest takes an event for a display.
    static let takesDisplay: Bool = {
        guard let record = recordClass, let method = class_getInstanceMethod(record, selInitRecordOn),
              let types = method_getTypeEncoding(method) else { return false }
        return String(cString: types) == "@40@0:8@16Q24q32"
    }()

    /// An event's record. Its points go upright on the inner display (`place`), and so does its turn.
    private static func newRecord(_ type: AnyClass, _ name: NSString, _ orientation: Int) -> AnyObject {
        let raw = type.alloc() as AnyObject
        guard let inner else { return imp(raw, selInitRecord, InitRecord.self)(raw, selInitRecord, name, orientation) }
        return imp(raw, selInitRecordOn, InitRecordOn.self)(raw, selInitRecordOn, name, inner.id, 1)
    }

    private static func place(_ x: Double, _ y: Double) -> CGPoint {
        let p = CGPoint(x: x, y: y)
        return inner?.point(p) ?? p
    }

    /// Keys typed through the synthesizer reach whatever has the keyboard, with no element reporting focus.
    static let textAvailable: Bool = {
        guard let record = recordClass, let path = pathClass,
              class_getInstanceMethod(record, selInitRecord) != nil, class_getInstanceMethod(record, selAdd) != nil,
              class_getInstanceMethod(path, selInitText) != nil, class_getInstanceMethod(path, selTypeText) != nil,
              XCUIDevice.shared.responds(to: selSynth),
              let synth = XCUIDevice.shared.perform(selSynth)?.takeUnretainedValue(),
              synth.responds(to: selSynthesize)
        else { return false }
        return true
    }()

    /// Everything a gesture along its samples needs exists. No public call can do one, so APPDYNO_FAST_TAP=0
    /// does not turn this off.
    static let gestureAvailable: Bool = {
        guard let record = recordClass, let path = pathClass,
              class_getInstanceMethod(record, selInitRecord) != nil, class_getInstanceMethod(record, selAdd) != nil,
              class_getInstanceMethod(path, selInitPath) != nil, class_getInstanceMethod(path, selMove) != nil,
              class_getInstanceMethod(path, selLift) != nil,
              XCUIDevice.shared.responds(to: selSynth),
              let synth = XCUIDevice.shared.perform(selSynth)?.takeUnretainedValue(),
              synth.responds(to: selSynthesize)
        else { return false }
        return true
    }()

    /// Everything the fast tap needs exists (checked once).
    static let available: Bool = {
        // on unless APPDYNO_FAST_TAP=0: about half the time of XCUI's tap on a phone (313 vs 603 ms)
        guard ProcessInfo.processInfo.environment["APPDYNO_FAST_TAP"] != "0",
              let record = recordClass, let path = pathClass,
              class_getInstanceMethod(record, selInitRecord) != nil, class_getInstanceMethod(record, selAdd) != nil,
              class_getInstanceMethod(path, selInitPath) != nil, class_getInstanceMethod(path, selLift) != nil,
              XCUIDevice.shared.responds(to: selSynth),
              let synth = XCUIDevice.shared.perform(selSynth)?.takeUnretainedValue(),
              synth.responds(to: selSynthesize)
        else { return false }
        return true
    }()

    private static func imp<T>(_ obj: AnyObject, _ sel: Selector, _: T.Type) -> T {
        unsafeBitCast(class_getMethodImplementation(object_getClass(obj), sel), to: T.self)
    }

    private static func lift(_ path: AnyObject, at seconds: Double) {
        imp(path, selLift, Lift.self)(path, selLift, seconds)
    }

    #if targetEnvironment(simulator)
        /// Whether a touch went out yet (`wake`).
        private static var awake = false
    #endif

    /**
     * Sends a harmless touch before a runner's first on a simulator, in about 0.25 s. XCTest makes each touch on a
     * virtual screen of its own, which the system is still taking in as the finger goes down: 1 to 3 ms passed
     * between the two on a Mac. On a hosted one a runner's first came before the screen was in, twice. The system
     * then made the screen a second time, the finger was lifted on that one alone, and the touch was cancelled as the
     * first went. This one takes that place. It is far off the screen, so that no app has it: a scrolled list, a
     * keyboard and an alert stay as they are. A runner that could not send it goes on: the touch it was for says why.
     */
    private static func wake() {
        #if targetEnvironment(simulator)
            guard !awake, let recordType = recordClass, let pathType = pathClass else { return }
            awake = true
            let record = newRecord(recordType, "wake", 1)
            let rawPath = pathType.alloc() as AnyObject
            let off = CGPoint(x: -200, y: -200)
            let path = imp(rawPath, selInitPath, InitPath.self)(rawPath, selInitPath, off, 0)
            lift(path, at: 0.03)
            imp(record, selAdd, AddPath.self)(record, selAdd, path)
            _ = try? synthesize(record, within: 2, "a runner's first touch")
        #endif
    }

    /// Taps at `p` (screen points); false when the synthesizer refused it, TIMEOUT when it did not answer.
    static func tap(_ p: CGPoint, orientation: Int) throws -> Bool {
        guard available, let recordType = recordClass, let pathType = pathClass else { return false }
        wake()
        let record = newRecord(recordType, "tap", orientation)
        let rawPath = pathType.alloc() as AnyObject
        let path = imp(rawPath, selInitPath, InitPath.self)(rawPath, selInitPath, place(p.x, p.y), 0)
        lift(path, at: 0.05)
        imp(record, selAdd, AddPath.self)(record, selAdd, path)
        return try synthesize(record, within: 5, "a tap")
    }

    /// One path per touch, all in one record; false or TIMEOUT as for a tap.
    static func gesture(_ touches: [FingerTouch], orientation: Int) throws -> Bool {
        guard gestureAvailable, let recordType = recordClass, let pathType = pathClass else { return false }
        wake()
        let record = newRecord(recordType, "gesture", orientation)
        for touch in touches {
            guard let down = touch.path.first else { return false }
            let rawPath = pathType.alloc() as AnyObject
            let initPath = imp(rawPath, selInitPath, InitPath.self)
            let path = initPath(rawPath, selInitPath, place(down.x, down.y), down.t)
            for sample in touch.path.dropFirst() {
                imp(path, selMove, MoveTo.self)(path, selMove, place(sample.x, sample.y), sample.t)
            }
            lift(path, at: touch.liftAt)
            imp(record, selAdd, AddPath.self)(record, selAdd, path)
        }
        return try synthesize(record, within: 5 + (touches.map(\.liftAt).max() ?? 0), "a gesture")
    }

    /// Types `text` as key events, `perSecond` of them a second (the synthesizer spaces them itself); false or
    /// TIMEOUT as for a tap.
    static func type(_ text: String, orientation: Int, perSecond: UInt64 = 60) throws -> Bool {
        guard textAvailable, let recordType = recordClass, let pathType = pathClass else { return false }
        let record = newRecord(recordType, "type", orientation)
        let rawPath = pathType.alloc() as AnyObject
        let path = imp(rawPath, selInitText, InitText.self)(rawPath, selInitText)
        imp(path, selTypeText, TypeText.self)(path, selTypeText, text as NSString, 0, perSecond, true)
        imp(record, selAdd, AddPath.self)(record, selAdd, path)
        return try synthesize(record, within: 5 + Double(text.count) / Double(max(1, perSecond)), "typing")
    }

    private static func synthesize(_ record: AnyObject, within seconds: Double, _ what: String) throws -> Bool {
        guard let synth = XCUIDevice.shared.perform(selSynth)?.takeUnretainedValue() else { return false }
        let result = OSAllocatedUnfairLock<Bool?>(initialState: nil)
        // Sendable, as it may come on another thread
        let completion: @Sendable @convention(block) (Bool, NSError?) -> Void = { success, _ in
            result.withLock { $0 = success }
        }
        imp(synth, selSynthesize, Synthesize.self)(synth, selSynthesize, record, completion as AnyObject)
        let end = Date().addingTimeInterval(seconds)
        // the completion may come on this (main) thread: turn the run loop, never block it
        while result.withLock({ $0 }) == nil, Date() < end {
            RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.005))
        }
        return try synthesized(result.withLock { $0 }, what)
    }
}
