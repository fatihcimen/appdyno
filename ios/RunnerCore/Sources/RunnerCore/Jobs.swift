import Foundation

/// The longest XCTest waits for an app's main thread to take one look or one key before it gives up: a hosted Mac's
/// home screen app, its keyboard's focus held up, kept a text's settle that long in one look, with 17 s of 48 left.
public let busyAppWaitS = 30.0

/// One request's work: run on the main thread in arrival order, stopped by its deadline or a cancel. Unchecked: its
/// params are never changed once made, and `cancelled` is behind its lock.
public final class Job: @unchecked Sendable {
    public let id: Int
    public let method: String
    public let params: Wire
    public let deadline: Date
    private let lock = NSLock()
    private var _cancelled = false

    public init(id: Int, method: String, params: Wire) throws {
        self.id = id
        self.method = method
        self.params = params
        deadline = Date().addingTimeInterval(try requiredNumber(params, "_deadlineMs") / 1000)
    }

    public var cancelled: Bool {
        get { lock.lock(); defer { lock.unlock() }; return _cancelled }
        set { lock.lock(); _cancelled = newValue; lock.unlock() }
    }

    /// True once the caller no longer waits (cancelled, or past its deadline).
    public var over: Bool { cancelled || Date() >= deadline }

    /// When work a request can do without (a text's retype, its settle) no longer begins: a look begun before it that
    /// an app holds for all of `busyAppWaitS` still ends by the deadline, and the request answers with what it has.
    public var extrasEnd: Date { deadline.addingTimeInterval(-busyAppWaitS) }

    /// Whether such work of `seconds` at most, begun `now`, ends by `extrasEnd`.
    public func extrasFit(_ seconds: Double = 0, now: Date = Date()) -> Bool {
        now.addingTimeInterval(seconds) <= extrasEnd
    }

    /// What the caller was told once it no longer waits, thrown for work that must not begin after that: it may ask
    /// again.
    public func stillWaited(before what: String) throws {
        if cancelled { throw AgentError("CANCELLED", "cancelled before \(what)") }
        if over { throw AgentError("TIMEOUT", "the deadline passed before \(what)") }
    }
}

/// The requests one connection has in flight, kept on the server's one queue. A host's ids start at 1 on each
/// connection, so an id names a job only on its own: one table for the process let a host's cancel stop another's job,
/// and the end of either take both off it.
public final class JobTable {
    private var jobs: [Int: Job] = [:]

    public init() {}

    public func add(_ job: Job) { jobs[job.id] = job }

    public func cancel(_ id: Int) { jobs[id]?.cancelled = true }

    public func remove(_ job: Job) {
        if jobs[job.id] === job { jobs[job.id] = nil }
    }

    /// The connection ended: no one waits for any of them, queued or running.
    public func cancelAll() {
        for job in jobs.values { job.cancelled = true }
    }
}
