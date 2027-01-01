import XCTest

extension Device {
    /**
     * The same control (type and identifier) found more than once: the copies a tap would not reach (drawn
     * under another view, never shown) are marked not visible, so a tool picks the one on screen. Live: a real
     * app's home walkthrough keeps a second bubble with its close button under the header; other drivers report
     * one. XCUI's hittable check decides, only for such duplicates.
     */
    func hideUnreachableCopies(_ c: inout Capture, still: Bool = false) {
        // a layout with no copy asks nothing, and keeps no place among those that did: the reads of a list
        // scrolling pushed out the screen with copies, which then asked again, 144 to 203 ms on a simulator
        let repeated = repeatedControls(c.nodes)
        if repeated.isEmpty { return }
        let (app, id) = front()
        // the home screen's copies are a widget and its icon, or a keyboard on its way: asking of them went to a
        // widget's process, and on an iPhone took 7 s and then did not answer
        if id == Device.springboardId { return }
        // nor of another app than the one under test, come up by its touch: Safari loading a link took seconds a query,
        // waiting on each web view in turn, and a settle that asked held the action past the host's deadline
        if let targetId, id != targetId { return }
        let soon = Date().addingTimeInterval(Device.copiesAskS)
        var askedOne = false
        for idxs in repeated.prefix(4) {
            // kept by the control and where its copies stand, not by the whole layout nor by what moves over them: a
            // real app's home grid under a turning banner had a new layout at every read and asked again each time,
            // 25 s a read, and a carousel of slides with one id asked of its own slides at every read
            let id = copiesId(c.nodes, idxs), places = idxs.map { c.nodes[$0].box }
            let kept = unreachable.firstIndex { $0.id == id }
            var verdict = kept.map { unreachable.remove(at: $0).verdict }
            let cover = coverKey(c.nodes, (verdict?.hidden ?? []).map { idxs[$0] })
            var unasked = verdict?.stale(places: places, cover: cover, at: c.at, still: still) ?? true
            // a read asks of one group at least; what is not asked by then stays as it was last known, shown where
            // it never was, and is asked at the next read
            if unasked, Date() < soon || !askedOne,
               questions.worthAsking(copies: idxs.count, lookMs: c.lookMs, at: c.at) {
                askedOne = true
                // why XCUI is asked: each look took an iPhone 0.4 to 1.9 s
                NSLog("appdyno runner: the copies of %@ are asked of, %@", id, verdict.map {
                    "which stood at \($0.places) under [\($0.cover)] and stand at \(places) under [\(cover)]"
                } ?? "not known yet")
                if let hidden = outOfReach(app, c, idxs, until: Date().addingTimeInterval(Device.copiesGroupS)) {
                    verdict = CopiesVerdict(places: places, hidden: hidden,
                                            cover: coverKey(c.nodes, hidden.map { idxs[$0] }), at: c.at)
                    unasked = false
                } else { questions.ranOut(copies: idxs.count, lookMs: c.lookMs, at: c.at) }
            }
            // what was left unasked is said, so that no one keeps this read's copies as XCUI's verdict
            if unasked { c.truncated = true }
            guard let verdict else { continue }
            unreachable.append((id, verdict))
            if unreachable.count > 32 { unreachable.removeFirst() }
            for copy in verdict.hidden { c.nodes[idxs[copy]].flags &= ~Flag.visible }
        }
    }

    /// The copies of one control out of reach, in the screen's order, by XCUI's hittable check: nil when time ran out
    /// first, as a verdict asked in part would keep a copy shown, or hidden, for as long as the screen stays.
    private func outOfReach(_ app: XCUIApplication, _ c: Capture, _ idxs: [Int], until end: Date) -> [Int]? {
        guard let root = c.read.first, HitCheck.ready(root, in: app) else {
            return askCopies(app, c.nodes, idxs, until: end)
        }
        var hidden: [Int] = []
        for (copy, index) in idxs.enumerated() {
            if Date() >= end { return nil }
            // a copy XCTest cannot tell of, or looks for elsewhere, stays shown
            if HitCheck.reaches(c.read[index]) == false, elsewhere.inScene(c.read[index].frame) == nil {
                hidden.append(copy)
            }
        }
        return hidden
    }

    /// The same where this XCTest cannot check an element already read: each look reads the whole app again.
    private func askCopies(_ app: XCUIApplication, _ nodes: [Node], _ idxs: [Int], until end: Date) -> [Int]? {
        guard let id = nodes[idxs[0]].id else { return [] }
        let query = app.descendants(matching: .any).matching(identifier: id)
        var hidden: [Int] = []
        for index in 0 ..< min(query.count, 8) {
            if Date() >= end { return nil }
            let element = query.element(boundBy: index)
            // what it reads may have gone by now, as a keyboard's does as it closes: a snapshot throws where
            // a live element's frame ends the runner. A copy XCUI cannot tell of, or looks for elsewhere, stays shown
            guard element.exists, IssueTrap.answer({ element.isHittable }) == false,
                  let snap = try? element.snapshot(), elsewhere.inScene(snap.frame) == nil else { continue }
            let place = box(drawn(snap))
            if let copy = idxs.firstIndex(where: { samePlaces([nodes[$0].box], [place]) }), !hidden.contains(copy) {
                hidden.append(copy)
            }
        }
        return hidden
    }
}

/**
 * XCTest's own check of whether a touch reaches an element, of one that is read already, by private XCTest API. Its
 * public `isHittable` reads the whole app and then makes this check: on an iPhone 13 Pro Max, over two pages of a news
 * app, that took 423 ms an element where the check alone took 11, with the same answer for 52 of 52.
 */
@MainActor enum HitCheck {
    private typealias HitPoint = @convention(c) (AnyObject, Selector,
                                                 AutoreleasingUnsafeMutablePointer<NSError?>?) -> AnyObject?
    private static let selHitPoint = NSSelectorFromString("hitPoint:")
    private static let selApp = NSSelectorFromString("setApplication:")
    private static let selSource = NSSelectorFromString("setDataSource:")
    private static let selHittable = NSSelectorFromString("isHittable")

    /// Whether the elements under `root` can be checked. A private read does not say whose it is: with no app the check
    /// asks nobody and finds each element in reach, and with no process to ask of a view the read has not, it found a
    /// button in reach under another.
    static func ready(_ root: XCUIElementSnapshot, in app: XCUIApplication) -> Bool {
        let root = root as AnyObject
        guard class_getInstanceMethod(object_getClass(root), selHitPoint) != nil, root.responds(to: selApp),
              root.responds(to: selSource), let process = KeyedSnapshot.ask(app, "currentProcess") else { return false }
        _ = root.perform(selApp, with: app)
        _ = root.perform(selSource, with: process)
        return true
    }

    /// Whether a touch reaches it; nil where XCTest cannot tell.
    static func reaches(_ snap: XCUIElementSnapshot) -> Bool? {
        let snap = snap as AnyObject
        guard let method = class_getInstanceMethod(object_getClass(snap), selHitPoint) else { return nil }
        let check = unsafeBitCast(method_getImplementation(method), to: HitPoint.self)
        // an error comes back autoreleased: a plain pointer to it made Swift release it a second time
        var error: NSError?
        guard let found = IssueTrap.answer({ check(snap, selHitPoint, &error) }) as? NSObject,
              found.responds(to: selHittable) else { return nil }
        return found.value(forKey: "hittable") as? Bool
    }
}
