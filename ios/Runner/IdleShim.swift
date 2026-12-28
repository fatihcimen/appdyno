import Foundation
import ObjectiveC
import os
import XCTest

/// The one place the runner uses private XCTest API: XCUI waits for the app to go idle before and after
/// every event and snapshot, and an app with a running animation (a spinner, a ticking timer) never
/// does, so each call waits for a long timeout. The settle decides about quiet itself, so these waits
/// are turned off. Each method is patched only when it exists with the expected type; otherwise the
/// public behaviour stays (slower, still correct).
enum LogShim {
    final class Nothing: NSObject, Sendable {
        @objc func logDebugMessage(_: String) {}
    }

    private static let nothing = Nothing()
    private typealias SetLogger = @convention(c) (AnyObject) -> Void

    /**
     * XCTest hands xcodebuild a line for all it does, and they stay in the result bundle: each key, a secure field's as
     * well, and the value of each field it reads. A person's words have no place in a file, and nothing here reads
     * them.
     */
    static func install() {
        let anywhere = UnsafeMutableRawPointer(bitPattern: -2)
        for name in ["XCSetDebugLogger", "XCTASSetDebugLogger"] {
            guard let set = dlsym(anywhere, name) else { continue }
            unsafeBitCast(set, to: SetLogger.self)(nothing)
        }
    }
}

@MainActor enum IdleShim {
    /// Which patches took effect, e.g. for the hello.
    private(set) static var applied: [String] = []
    private struct Replacement {
        let imp: IMP
        let args: Int
        let ret: String
    }

    /// The replacements, called once at start with a BOOL-like value in every slot (none may crash).
    private static var installed: [Replacement] = []
    private(set) static var selfChecked = false

    static func install() {
        guard applied.isEmpty else { return }
        for cls in ["XCUIApplicationProcess", "XCUIApplicationImpl", "XCUIApplication"] {
            guard let c = NSClassFromString(cls) else { continue }
            skip(c, cls, "shouldSkipPreEventQuiescence")
            skip(c, cls, "shouldSkipPostEventQuiescence")
            noop(c, cls, "waitForQuiescenceIncludingAnimationsIdle:isPreEvent:", types: ["v", "c", "B"], args: 2)
            noop(c, cls, "waitForQuiescenceIncludingAnimationsIdle:usingActivity:isPreEvent:",
                 types: ["v", "c", "B"], args: 3)
            noop(c, cls, "_waitForQuiescenceAsPreEvent:", types: ["v"], args: 1)
        }
        selfCheck()
        NSLog("appdyno runner: idle waits off: %@", applied.joined(separator: ", "))
    }

    private static let selProcess = NSSelectorFromString("currentProcess")
    private static let selAnimationsIdle = NSSelectorFromString("_notifyWhenAnimationsAreIdle:")
    private typealias NotifyIdle = @convention(c) (AnyObject, Selector, AnyObject) -> Void

    /// Milliseconds until `app` reported no UIKit animation running, at most `seconds`: XCTest's own check
    /// before an event, which the patches above turn off with the rest of its waits. Nil when the app's
    /// process or the call is missing (APPDYNO_ANIMATION_WAIT=0 too): the touch then goes out at once.
    static func waitForAnimations(of app: XCUIApplication, within seconds: Double) -> Int? {
        guard ProcessInfo.processInfo.environment["APPDYNO_ANIMATION_WAIT"] != "0", app.responds(to: selProcess),
              let process = app.perform(selProcess)?.takeUnretainedValue(), process.responds(to: selAnimationsIdle)
        else { return nil }
        let start = Date()
        let idle = OSAllocatedUnfairLock(initialState: false)
        // no parameters: safe whatever the reply passes the block; Sendable, as it may come on another thread
        let reply: @Sendable @convention(block) () -> Void = { idle.withLock { $0 = true } }
        let notify = unsafeBitCast(class_getMethodImplementation(object_getClass(process), selAnimationsIdle),
                                   to: NotifyIdle.self)
        notify(process, selAnimationsIdle, reply as AnyObject)
        let end = start.addingTimeInterval(seconds)
        // the reply may come on this (main) thread: turn the run loop, never block it
        while !idle.withLock({ $0 }), Date() < end {
            RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.005))
        }
        if !idle.withLock({ $0 }) {
            NSLog("appdyno runner: animations still running after %.0f s, touching anyway", seconds)
        }
        return Int(Date().timeIntervalSince(start) * 1000)
    }

    private static func method(_ c: AnyClass, _ sel: String) -> (Method, String)? {
        guard let found = class_getInstanceMethod(c, NSSelectorFromString(sel)),
              let enc = method_getTypeEncoding(found) else { return nil }
        return (found, String(cString: enc))
    }

    /// A BOOL getter that answers YES.
    private static func skip(_ c: AnyClass, _ cls: String, _ sel: String) {
        guard let (original, enc) = method(c, sel), enc.hasPrefix("B") || enc.hasPrefix("c") else { return }
        let block: @Sendable @convention(block) (UnsafeRawPointer?) -> Bool = { _ in true }
        method_setImplementation(original, imp_implementationWithBlock(block))
        applied.append("\(cls).\(sel)")
    }

    /// A wait that returns at once (YES when it returns a BOOL).
    private static func noop(_ c: AnyClass, _ cls: String, _ sel: String, types: [String], args: Int) {
        guard let (original, enc) = method(c, sel), let ret = enc.first.map(String.init), types.contains(ret),
              method_getNumberOfArguments(original) == UInt32(args + 2) else { return }
        // plain integers and raw pointers only: a replacement never retains or releases an argument, whatever
        // the real method passes in each slot (a BOOL taken for an object crashed the runner). Each is Sendable, so
        // none is the main actor's: XCTest may call it on any thread
        let imp: IMP
        switch (ret, args) {
        case ("v", 1):
            let b: @Sendable @convention(block) (UnsafeRawPointer?, UInt) -> Void = { _, _ in }
            imp = imp_implementationWithBlock(b)
        case ("v", 2):
            let b: @Sendable @convention(block) (UnsafeRawPointer?, UInt, UInt) -> Void = { _, _, _ in }
            imp = imp_implementationWithBlock(b)
        case ("v", 3):
            let b: @Sendable @convention(block) (UnsafeRawPointer?, UInt, UInt, UInt) -> Void = { _, _, _, _ in }
            imp = imp_implementationWithBlock(b)
        case (_, 2):
            let b: @Sendable @convention(block) (UnsafeRawPointer?, UInt, UInt) -> Bool = { _, _, _ in true }
            imp = imp_implementationWithBlock(b)
        case (_, 3):
            let b: @Sendable @convention(block) (UnsafeRawPointer?, UInt, UInt, UInt) -> Bool = { _, _, _, _ in true }
            imp = imp_implementationWithBlock(b)
        default:
            return
        }
        method_setImplementation(original, imp)
        installed.append(Replacement(imp: imp, args: args, ret: ret))
        applied.append("\(cls).\(sel)")
    }

    /// Every replacement called with 1 (a BOOL YES) in every argument slot: it must neither crash nor retain.
    private static func selfCheck() {
        typealias Receiver = UnsafeRawPointer?
        let receiver = UnsafeRawPointer(bitPattern: 0x10)
        let sel = Selector(("selfCheck"))
        for replacement in installed {
            let imp = replacement.imp
            switch (replacement.ret, replacement.args) {
            case ("v", 1):
                let call = unsafeBitCast(imp, to: (@convention(c) (Receiver, Selector, UInt) -> Void).self)
                call(receiver, sel, 1)
            case ("v", 2):
                let call = unsafeBitCast(imp, to: (@convention(c) (Receiver, Selector, UInt, UInt) -> Void).self)
                call(receiver, sel, 1, 1)
            case ("v", 3):
                let call = unsafeBitCast(imp, to: (@convention(c) (Receiver, Selector, UInt, UInt, UInt) -> Void).self)
                call(receiver, sel, 1, 1, 1)
            case (_, 2):
                let call = unsafeBitCast(imp, to: (@convention(c) (Receiver, Selector, UInt, UInt) -> Bool).self)
                _ = call(receiver, sel, 1, 1)
            case (_, 3):
                let call = unsafeBitCast(imp, to: (@convention(c) (Receiver, Selector, UInt, UInt, UInt) -> Bool).self)
                _ = call(receiver, sel, 1, 1, 1)
            default: break
            }
        }
        selfChecked = true
    }
}

/// A query of the home screen app goes on into each process that draws a part of its screen, by a request to that
/// process. On iOS 27.3 its Siri app draws three, empty ones, over every screen, and answered each look for a system
/// alert that it has no window: 70 to 100 ms a look on an iPhone Duo, 22 s of a runner's first read. They are left out.
@MainActor enum RemoteShim {
    private typealias Pointer = UnsafeMutableRawPointer?
    private typealias Resolve = @convention(c) (AnyObject, Selector, AnyObject, AnyObject?, AnyObject?, Pointer,
                                                Pointer) -> Bool
    private typealias Asking = @convention(block) (AnyObject, AnyObject, AnyObject?, AnyObject?, Pointer, Pointer)
        -> Bool
    private static let sel = NSSelectorFromString("_resolveRemoteElements:inSnapshot:query:runtimeIssues:error:")

    /// Patched only where the method has the expected type; otherwise XCTest asks them all, as before.
    static func install() {
        guard let query = NSClassFromString("XCUIElementQuery"),
              let method = class_getInstanceMethod(query, sel),
              let types = method_getTypeEncoding(method).map({ String(cString: $0) }),
              types.filter({ !$0.isNumber }) == "B@:@@@^@^@"
        else {
            NSLog("appdyno runner: a query of the home screen asks Siri too")
            return
        }
        let own = unsafeBitCast(method_getImplementation(method), to: Resolve.self)
        // a query is asked on the main thread alone, by the runner
        let block: Asking = { query, parts, snapshot, asked, issues, error in
            let kept = (parts as? NSSet)?.filter { !isSiri($0 as AnyObject) }
            return own(query, sel, kept.map { NSSet(array: $0) } ?? parts, snapshot, asked, issues, error)
        }
        method_setImplementation(method, imp_implementationWithBlock(block))
    }

    private static func isSiri(_ part: AnyObject) -> Bool {
        KeyedSnapshot.ask(part, "accessibilityElement").flatMap(KeyedSnapshot.app(of:)).flatMap(Device.bundleId)
            == siriApp
    }
}
