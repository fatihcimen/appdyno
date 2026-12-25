import Foundation
import os

/// The one way a request reaches the main actor, where XCUI must be asked: the network's queue hands its work here, and
/// the test method drains it on the main thread.
public final class MainPump: Sendable {
    public typealias Work = @MainActor @Sendable () -> Void
    private let state = OSAllocatedUnfairLock(initialState: (jobs: [Work](), stopped: false))

    /// What wakes the main run loop, which rests until one of its sources has something: signalled from any thread, as
    /// Core Foundation lets it be.
    nonisolated(unsafe) private let came: CFRunLoopSource

    public init() {
        var nothing = CFRunLoopSourceContext()
        nothing.perform = { _ in }
        came = CFRunLoopSourceCreate(nil, 0, &nothing)
    }

    /// A request came (one answered off the main thread, like ping): the runner is in use.
    public func touch() { submit {} }

    public func submit(_ work: @escaping Work) {
        state.withLock { $0.jobs.append(work) }
        wake()
    }

    public func stop() {
        state.withLock { $0.stopped = true }
        wake()
    }

    /// A signal stays with its source until a run loop takes it: one that comes just before the loop rests is not lost.
    private func wake() {
        CFRunLoopSourceSignal(came)
        CFRunLoopWakeUp(CFRunLoopGetMain())
    }

    /// Runs queued work until `stop()`, or until nothing came for `idleExit` seconds (a runner whose host
    /// is gone stops instead of lingering); between jobs the main run loop rests, and does what XCTest asks of it.
    @MainActor public func run(idleExit: TimeInterval) {
        CFRunLoopAddSource(CFRunLoopGetMain(), came, .defaultMode)
        defer { CFRunLoopRemoveSource(CFRunLoopGetMain(), came, .defaultMode) }
        var lastWork = Date()
        while true {
            let (next, done) = state.withLock { locked -> (Work?, Bool) in
                let next = locked.jobs.isEmpty ? nil : locked.jobs.removeFirst()
                return (next, locked.stopped && locked.jobs.isEmpty)
            }
            // a pool of each job's own: the test method's is drained when it returns, which is when the runner ends,
            // and each screenshot's picture stayed until then, 14 MB of one on an iPhone 17 Pro simulator
            if let next { lastWork = Date(); autoreleasepool { next() }; continue }
            if done { return }
            let left = idleExit - Date().timeIntervalSince(lastWork)
            if left <= 0 {
                NSLog("appdyno runner: no request for %.0f s, stopping", idleExit)
                return
            }
            CFRunLoopRunInMode(.defaultMode, min(left, 1), true)
        }
    }
}
