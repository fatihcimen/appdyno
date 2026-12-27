import Foundation

/// The settle's fixed times. The host's settle of a simulator shares them and how it decides, both held by
/// `runner-rules.json`, but for its windows once a reaction has begun, as its reads cost far less.
public enum SettleTimes {
    /// The quiet window after a tap on something that cannot react.
    public static let inertQuietMs = 80
    /// How long an actionable tap that changed nothing watches for a system alert on its way.
    public static let alertWatchMs = 800
    /// How long an alert or sheet takes to come up (UIKit's presentation is about 0.3–0.4 s).
    public static let alertAppearMs = 450
    /// The longest a page on its way out (`pageLeaving`) holds a settle: a push is over well before.
    public static let pageLeavesMs = 1200
    /// How long a control's copies stand at a new place before they are asked of again.
    public static let copiesStillMs = 300
    /// Until when after a tap a web view it brought up, with next to nothing in it, is watched for its page: an
    /// encyclopedia's article joined the tree 5 to 7 s after the tap (iOS 27.2).
    public static let webPageMs = 10000
}

/// Something on the screen that passes by itself, as an alert on its way in: it holds a settle from when it is first
/// seen for `limitMs` at most, and again once it was gone.
public struct Passing {
    private let limitMs: Int
    private var since: Int?

    public init(limitMs: Int, since: Int? = nil) {
        self.limitMs = limitMs
        self.since = since
    }

    public mutating func holds(_ seen: Bool, at now: Int) -> Bool {
        let first = since ?? now
        since = seen ? first : nil
        return seen && now - first < limitMs
    }
}

/// What a settle asks of its caller: a read of the screen, whether two reads show one layout, whether a read shows
/// the screen busy, and whether the caller has stopped waiting.
public struct SettleProbe<S> {
    public let read: () -> S
    public let same: (S, S) -> Bool
    public let busy: (S) -> Bool
    public let cancelled: () -> Bool
}

public struct SettleOutcome<S> {
    public let settled: Bool
    public let reads: Int
    public let last: S
    public let elapsedMs: Int
}

/// After an action: read every `pollMs` and call the screen settled once its layout has been still for
/// `quietMs` (every read the same as the layout at the last change, nothing busy), at most `maxMs` after the action.
/// The first read is compared with the layout the caller saw before. iOS gives no event stream: the reads decide alone.
public final class Settler {
    let clock: () -> Int
    let sleep: (Int) -> Void
    public var pollMs = 80

    public init(clock: @escaping () -> Int, sleep: @escaping (Int) -> Void) {
        self.clock = clock
        self.sleep = sleep
    }

    public func run<S>(actionAt: Int, quietMs: Int, maxMs: Int, before: S?, probe: SettleProbe<S>) -> SettleOutcome<S> {
        let deadline = actionAt + maxMs
        var reads = 0
        // the layout at the last change, not the last read: a motion under the tolerance per read adds up to a move
        var anchor = before
        var changedAt = actionAt
        while true {
            let readStart = clock()
            let next = probe.read()
            reads += 1
            let now = clock()
            let held = anchor != nil
            // a read shows the layout as it was when it began: stillness is proven up to its start only
            if let prev = anchor, probe.same(next, prev), !probe.busy(next) {
                // still
            } else {
                changedAt = readStart
                anchor = next
            }
            let settled = held && !probe.busy(next) && readStart - changedAt >= quietMs
            if settled { return SettleOutcome(settled: true, reads: reads, last: next, elapsedMs: now - actionAt) }
            if probe.cancelled() || now >= deadline {
                return SettleOutcome(settled: false, reads: reads, last: next, elapsedMs: now - actionAt)
            }
            sleep(max(1, min(pollMs, deadline - now)))
        }
    }
}

public struct WaitOutcome<S> {
    public let sig: String
    public let changed: Bool
    public let reads: Int
    public let elapsedMs: Int
    /// The read to answer with; nil when the screen stayed the one `since` named.
    public let last: S?
}

public extension Settler {
    /// Reads every `pollMs` until the screen differs from `since` and `minMs` has passed, at most `timeoutMs`;
    /// without `since`, the first read is the answer. `stop` says why the caller no longer waits.
    func waitForChange<S>(_ request: WaitRequest, stop: () -> AgentError?, read: () throws -> S,
                          sig: (S) -> String) throws -> WaitOutcome<S> {
        let (since, timeoutMs, minMs) = (request.since, request.timeoutMs, request.minMs)
        let start = clock()
        var reads = 0
        while true {
            if let error = stop() { throw error }
            let next = try read()
            reads += 1
            let nextSig = sig(next)
            let elapsed = clock() - start
            // a timeout shorter than minMs still tells of the change it saw
            guard let since, nextSig == since || elapsed < min(minMs, timeoutMs) else {
                return WaitOutcome(sig: nextSig, changed: true, reads: reads, elapsedMs: elapsed, last: next)
            }
            if elapsed >= timeoutMs {
                return WaitOutcome(sig: since, changed: false, reads: reads, elapsedMs: elapsed, last: nil)
            }
            sleep(max(1, min(pollMs, timeoutMs - elapsed)))
        }
    }
}

/// A question asked again on a clock until it is answered.
public struct Asking {
    let clock: () -> Int
    let sleep: (Int) -> Void

    public init(clock: @escaping () -> Int, sleep: @escaping (Int) -> Void) {
        self.clock = clock
        self.sleep = sleep
    }

    /// Asks every `everyMs` until `ask` answers, for at most `withinMs` from the first ask and no longer once `stop`
    /// says so: the first answer, or nil.
    public func first<T>(withinMs: Int, everyMs: Int, stop: () -> Bool, ask: () -> T?) -> T? {
        let end = clock() + withinMs
        while true {
            if let answer = ask() { return answer }
            let now = clock()
            if stop() || now >= end { return nil }
            sleep(max(1, min(everyMs, end - now)))
        }
    }
}
