import RunnerCore
import XCTest

/// The main thread between two requests: at rest while none comes, and at work the moment one does.
final class PumpTests: XCTestCase {
    /// How often the main run loop went to wait while the pump ran.
    @MainActor private func waits(while run: () -> Void) -> Int {
        var count = 0
        let seen = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, 0) { _, _ in
            count += 1
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), seen, .defaultMode)
        defer { CFRunLoopRemoveObserver(CFRunLoopGetMain(), seen, .defaultMode) }
        run()
        return count
    }

    @MainActor func testItRestsWhileNoRequestComes() {
        let pump = MainPump()
        let woken = waits {
            Thread.detachNewThread { Thread.sleep(forTimeInterval: 0.5); pump.stop() }
            pump.run(idleExit: 60)
        }
        // turned every 10 ms, it woke some 45 times in this half second, and took 1.1 % of a core for nothing
        XCTAssertLessThan(woken, 10)
    }

    @MainActor func testARequestStartsAsItComes() {
        let pump = MainPump()
        nonisolated(unsafe) var late: [Double] = []
        Thread.detachNewThread {
            for _ in 0 ..< 20 {
                Thread.sleep(forTimeInterval: 0.023)
                let sent = Date()
                pump.submit { late.append(Date().timeIntervalSince(sent)) }
            }
            pump.stop()
        }
        pump.run(idleExit: 60)
        XCTAssertEqual(late.count, 20)
        // the middle one, as a busy Mac may hold any one of them up
        XCTAssertLessThan(late.sorted()[late.count / 2], 0.002)
    }

    @MainActor func testWhatIsQueuedRunsInOrderBeforeItStops() {
        let pump = MainPump()
        nonisolated(unsafe) var ran: [Int] = []
        for turn in 0 ..< 5 { pump.submit { ran.append(turn) } }
        pump.stop()
        pump.run(idleExit: 60)
        XCTAssertEqual(ran, [0, 1, 2, 3, 4])
    }

    @MainActor func testItStopsOnceNothingCameForLongEnough() {
        let pump = MainPump()
        let began = Date()
        pump.run(idleExit: 0.3)
        let took = Date().timeIntervalSince(began)
        XCTAssertGreaterThanOrEqual(took, 0.3)
        XCTAssertLessThan(took, 1)
    }
}
