@testable import RunnerCore
import XCTest

final class JobTableTests: XCTestCase {
    private func job(_ id: Int = 1) throws -> Job {
        try Job(id: id, method: "act", params: ["_deadlineMs": 60_000])
    }

    func testACancelReachesTheJobOfItsOwnConnectionAlone() throws {
        let (mine, theirs) = (JobTable(), JobTable())
        let (own, other) = (try job(), try job())
        mine.add(own)
        theirs.add(other)
        theirs.cancel(1)
        XCTAssertTrue(other.cancelled)
        XCTAssertFalse(own.cancelled)
        mine.cancel(2)
        XCTAssertFalse(own.cancelled)
    }

    func testTheEndOfAJobLeavesAnotherOfItsIdWhereItIs() throws {
        let jobs = JobTable()
        let (old, new) = (try job(), try job())
        jobs.add(old)
        jobs.add(new)
        jobs.remove(old)
        jobs.cancel(1)
        XCTAssertTrue(new.cancelled)
    }

    func testTheEndOfAConnectionCancelsEachOfItsJobsAlone() throws {
        let (mine, theirs) = (JobTable(), JobTable())
        let (queued, running, other) = (try job(1), try job(2), try job(1))
        mine.add(queued)
        mine.add(running)
        theirs.add(other)
        mine.cancelAll()
        XCTAssertTrue(queued.cancelled)
        XCTAssertTrue(running.cancelled)
        XCTAssertFalse(other.cancelled)
    }

    func testAJobIsOverOnceCancelledOrPastItsDeadline() throws {
        let running = try job()
        XCTAssertFalse(running.over)
        running.cancelled = true
        XCTAssertTrue(running.over)
        XCTAssertTrue(try Job(id: 2, method: "act", params: ["_deadlineMs": 0]).over)
        XCTAssertThrowsError(try Job(id: 3, method: "act", params: [:]))
    }

    func testWorkThatBeginsOnceItsCallerStoppedWaitingFailsAsTheCallerWasTold() throws {
        XCTAssertNoThrow(try job().stillWaited(before: "typing"))
        let cancelled = try job()
        cancelled.cancelled = true
        XCTAssertThrowsError(try cancelled.stillWaited(before: "typing")) {
            XCTAssertEqual(($0 as? AgentError)?.code, "CANCELLED")
        }
        let late = try Job(id: 2, method: "act", params: ["_deadlineMs": 0])
        XCTAssertThrowsError(try late.stillWaited(before: "typing")) {
            XCTAssertEqual(($0 as? AgentError)?.code, "TIMEOUT")
        }
    }

    func testATextLeavesOutItsRetypeAndSettleWhereXCTestsWaitOnABusyAppWouldOutlastTheDeadline() throws {
        // a hosted Mac's text.set of 48 s, by its seconds: the retype began at 11.6, its clear's delete went at 23 and
        // the next one at 25, and its settle looked at the home screen app at 31, which held that look for all of 30 s
        let job = try Job(id: 1, method: "text.set", params: ["_deadlineMs": 48_000])
        let at = { (second: Double) in job.deadline.addingTimeInterval(second - 48) }
        XCTAssertTrue(job.extrasFit(now: at(11.6)))
        XCTAssertFalse(job.extrasFit(now: at(25)))
        XCTAssertFalse(job.extrasFit(3, now: at(31)))
        // what is begun by 18 s ends by the deadline, as one look at a busy app ends 30 s on
        XCTAssertTrue(job.extrasFit(3, now: at(14.9)))
        XCTAssertFalse(job.extrasFit(3, now: at(15.1)))
        XCTAssertEqual(job.extrasEnd.addingTimeInterval(busyAppWaitS), job.deadline)
    }

    func testAJobShorterThanXCTestsWaitDoesNothingItCanDoWithout() throws {
        XCTAssertFalse(try Job(id: 1, method: "text.set", params: ["_deadlineMs": 20_000]).extrasFit())
    }
}

final class TextCheckTests: XCTestCase {
    func testAFieldHoldsWhatWasTyped() {
        XCTAssertTrue(holdsText("abc", before: "", text: "abc", replace: true))
        XCTAssertTrue(holdsText("xabc", before: "x", text: "abc", replace: false))
        XCTAssertFalse(holdsText("ab", before: "", text: "abc", replace: true))
        XCTAssertFalse(holdsText("xabc", before: "", text: "abc", replace: true))
    }

    func testEnterFollowsNoTextTheFieldReadBackAsOther() {
        XCTAssertFalse(submitsText(asked: true, verified: false))
        // read back as the text, or not readable (a secure field, a field gone): submitted as asked
        XCTAssertTrue(submitsText(asked: true, verified: true))
        XCTAssertTrue(submitsText(asked: true, verified: nil))
        XCTAssertFalse(submitsText(asked: false, verified: true))
    }

    func testAFieldThatFormatsHoldsTheSameLettersAndDigits() {
        XCTAssertTrue(holdsText("(599) 999-9900", before: "", text: "5999999900", replace: true))
        XCTAssertTrue(holdsText("(599) 999", before: "(599)", text: "999", replace: false))
        XCTAssertFalse(holdsText("(599) 999-99", before: "", text: "5999999900", replace: true))
    }

    func testTextReadBackAsOtherIsTypedAgainOnlyWhereNothingCanHaveBeenSent() {
        XCTAssertTrue(retypes(verified: false, known: true, text: "5999999900"))
        // a secure field has no verdict, and a field that held other text before has no known whole
        XCTAssertFalse(retypes(verified: nil, known: true, text: "hunter2"))
        XCTAssertFalse(retypes(verified: false, known: false, text: "abc"))
        XCTAssertFalse(retypes(verified: true, known: true, text: "abc"))
        // its Return may have sent the form already
        XCTAssertFalse(retypes(verified: false, known: true, text: "kapı\n"))
        XCTAssertFalse(retypes(verified: false, known: true, text: "a\r\nb"))
    }
}

/// A field that writes its digits as a phone number, rewriting itself `rewriteS` after each key it takes (a digit, or
/// a delete where `deletes`) and dropping a key that comes meanwhile; it answers a read once its rewrite is done, as an
/// app answers a snapshot on its main thread.
private final class FormattingField {
    static let delete = "\u{8}"
    var now = 0.0
    private var digits: String
    private var busyUntil = 0.0
    private let rewriteS: Double
    private let deletes: Bool
    private(set) var sent: [String] = []

    init(rewriteS: Double, holding digits: String = "", deletes: Bool = true) {
        self.rewriteS = rewriteS
        self.digits = digits
        self.deletes = deletes
    }

    func type(_ keys: String) {
        sent.append(keys)
        for key in keys where now >= busyUntil {
            if key.isNumber {
                digits.append(key)
            } else if String(key) == Self.delete, deletes, !digits.isEmpty {
                digits.removeLast()
            } else {
                continue
            }
            busyUntil = now + rewriteS
        }
    }

    func read() -> String {
        now = max(now, busyUntil)
        return digits.isEmpty ? "" : "(\(digits))"
    }
}

final class RegainFocusTests: XCTestCase {
    private struct Outcome {
        let held: Bool
        let taps: Int
        let now: Double
    }

    /// A field that holds the focus from `heldAt` on, once tapped `tapsToTake` times; the clock moves only by pauses.
    private func regain(heldAt: Double?, tapsToTake: Int = 1, over: Bool = false) -> Outcome {
        var now = 0.0, taps = 0
        let held = (try? regainFocus(waitS: 2, FocusProbe(
            holds: { taps >= tapsToTake && heldAt.map { now >= $0 } == true },
            tap: { taps += 1 }, clock: { now }, pause: { now += $0 }, over: { over }))) ?? false
        return Outcome(held: held, taps: taps, now: now)
    }

    func testAFieldThatHoldsTheFocusIsNotTapped() {
        let held = regain(heldAt: 0, tapsToTake: 0)
        XCTAssertTrue(held.held)
        XCTAssertEqual(held.taps, 0)
    }

    func testAFieldThatLetGoOfItIsTappedOnceAndWaitedFor() {
        let back = regain(heldAt: 0.5)
        XCTAssertTrue(back.held)
        XCTAssertEqual(back.taps, 1)
        XCTAssertGreaterThanOrEqual(back.now, 0.5)
    }

    func testAFieldThatDoesNotTakeItBackIsGivenUpAtTheWait() {
        let lost = regain(heldAt: nil)
        XCTAssertFalse(lost.held)
        XCTAssertEqual(lost.taps, 1)
        XCTAssertGreaterThanOrEqual(lost.now, 2)
        XCTAssertLessThan(lost.now, 2.2)
    }

    func testNothingIsWaitedForOnceTheCallerNoLongerWaits() {
        let gone = regain(heldAt: 1, over: true)
        XCTAssertFalse(gone.held)
        XCTAssertEqual(gone.now, 0)
    }
}

final class SameFieldTests: XCTestCase {
    private func field(_ label: String, _ frame: CGRect, placeholder: String = "") -> FieldMark {
        FieldMark(type: 49, label: label, placeholder: placeholder, frame: frame)
    }

    /// Settings' search field on an iOS 27.2 simulator, found at the bottom as the tap focused it, and once it has
    /// risen with the keyboard and narrowed for its close button.
    private let search = CGRect(x: 28, y: 808, width: 346, height: 28)
    private let risen = CGRect(x: 8, y: 500, width: 326, height: 28)

    func testASearchFieldThatRoseWithTheKeyboardStillHoldsTheFocus() {
        XCTAssertTrue(sameField(was: field("Search", search), now: field("Search", risen)))
    }

    func testAFieldThatOnlyNarrowedForItsCloseButtonStillHoldsTheFocus() {
        let narrowed = CGRect(x: 28, y: 808, width: 286, height: 28)
        XCTAssertTrue(sameField(was: field("", search), now: field("", narrowed)))
    }

    func testTheNextFieldOfAFormIsAnotherField() {
        let below = CGRect(x: 28, y: 850, width: 346, height: 28)
        XCTAssertFalse(sameField(was: field("", search, placeholder: "Name"),
                                 now: field("", below, placeholder: "Surname")))
        // with no words to tell them apart, only the place does
        XCTAssertFalse(sameField(was: field("", search), now: field("", below)))
        XCTAssertFalse(sameField(was: field("Search", search),
                                 now: FieldMark(type: 50, label: "Search", placeholder: "", frame: risen)))
    }

    func testAFieldThatLetGoOfTheFocusHoldsNone() {
        XCTAssertFalse(sameField(was: field("Search", search), now: nil))
    }
}

final class TypeEachTests: XCTestCase {
    private func typeEach(_ text: String, into field: FormattingField, over: @escaping () -> Bool = { false }) {
        try? RunnerCore.typeEach(text, waitS: 1.5, KeysProbe(send: field.type, read: field.read, clock: { field.now },
                                                             pause: { field.now += $0 }, over: over))
    }

    func testAFieldThatRewritesItselfSlowerThanTheKeysComeLosesNoneTypedOneByOne() {
        // the keys at 15 a second, as the runner typed them again: a rewrite of 0.1 s dropped every second one
        let fixed = FormattingField(rewriteS: 0.1)
        for key in "5999999900" {
            fixed.type(String(key))
            fixed.now += 1.0 / 15
        }
        XCTAssertNotEqual(fixed.read(), "(5999999900)")
        let field = FormattingField(rewriteS: 0.1)
        typeEach("5999999900", into: field)
        XCTAssertEqual(field.read(), "(5999999900)")
        XCTAssertEqual(field.sent.count, 10)
    }

    func testAKeyTheFieldNeverShowsSendsTheRestAtOnce() {
        let field = FormattingField(rewriteS: 0.01)
        typeEach("5a12", into: field)
        XCTAssertEqual(field.sent, ["5", "a", "12"])
        XCTAssertGreaterThanOrEqual(field.now, 1.5)
    }

    func testNothingMoreGoesOnceTheCallerNoLongerWaits() {
        let field = FormattingField(rewriteS: 0.01)
        typeEach("123", into: field, over: { field.sent.count >= 1 })
        XCTAssertEqual(field.sent, ["1"])
    }
}

final class DeleteEachTests: XCTestCase {
    private func deleteEach(_ field: FormattingField, over: @escaping () -> Bool = { false }) -> Bool {
        (try? RunnerCore.deleteEach(FormattingField.delete, waitS: 1.5, KeysProbe(
            send: field.type, read: field.read, clock: { field.now }, pause: { field.now += $0 }, over: over))) ?? false
    }

    func testWhatSelectAllLeftInAFieldThatRewritesItselfGoesAKeyAtATime() {
        // all at once, as the runner deleted what select-all left: the field took the first and dropped the rest
        let atOnce = FormattingField(rewriteS: 0.1, holding: "532")
        atOnce.type(String(repeating: FormattingField.delete, count: 4))
        XCTAssertEqual(atOnce.read(), "(53)")
        let field = FormattingField(rewriteS: 0.1, holding: "532")
        XCTAssertTrue(deleteEach(field))
        XCTAssertEqual(field.read(), "")
        XCTAssertEqual(field.sent, Array(repeating: FormattingField.delete, count: 3))
    }

    func testAnEmptyFieldTakesNoDelete() {
        let field = FormattingField(rewriteS: 0.1)
        XCTAssertTrue(deleteEach(field))
        XCTAssertEqual(field.sent, [])
    }

    func testADeleteTheFieldNeverShowsEndsItAtTheWait() {
        let field = FormattingField(rewriteS: 0.1, holding: "532", deletes: false)
        XCTAssertFalse(deleteEach(field))
        XCTAssertEqual(field.sent, [FormattingField.delete])
        XCTAssertGreaterThanOrEqual(field.now, 1.5)
        XCTAssertEqual(field.read(), "(532)")
    }

    func testNothingMoreGoesOnceTheCallerNoLongerWaits() {
        let field = FormattingField(rewriteS: 0.1, holding: "532")
        XCTAssertFalse(deleteEach(field, over: { field.sent.count >= 1 }))
        XCTAssertEqual(field.read(), "(53)")
    }
}

/// A plain field with a caret: a delete takes the character before it, and none at the start.
private final class CaretField {
    var text: String
    var caret: Int
    var now = 0.0
    private(set) var taps = 0

    init(_ text: String, caret: Int? = nil) {
        self.text = text
        self.caret = caret ?? text.count
    }

    func type(_ keys: String) {
        for _ in keys where caret > 0 {
            text.remove(at: text.index(text.startIndex, offsetBy: caret - 1))
            caret -= 1
        }
    }

    func toEnd() {
        taps += 1
        caret = text.count
    }
}

final class ClearTextTests: XCTestCase {
    private var bursts: [(count: Int, perSecond: UInt64)] = []

    private func clear(_ send: @escaping (String) -> Void, read: @escaping () -> String?, clock: @escaping () -> Double,
                       pause: @escaping (Double) -> Void, toEnd: @escaping () -> Void = {},
                       over: @escaping () -> Bool = { false }) -> Bool {
        let keys = KeysProbe(send: send, read: read, clock: clock, pause: pause, over: over)
        return (try? clearText(FormattingField.delete, stillS: 0.5, waitS: 1.5, ClearProbe(
            keys: keys, burst: { self.bursts.append(($0.count, $1)); send($0) }, toEnd: toEnd))) ?? false
    }

    private func clear(_ field: CaretField, over: @escaping () -> Bool = { false }) -> Bool {
        clear(field.type, read: { field.text }, clock: { field.now }, pause: { field.now += $0 }, toEnd: field.toEnd,
              over: over)
    }

    func testAFieldWithItsCaretAfterItsTextGoesInOneBurstOfAsManyDeletesWithNoSelectAllAndNoTap() {
        let field = CaretField("Ayşe Yılmaz")
        XCTAssertTrue(clear(field))
        XCTAssertEqual(field.text, "")
        XCTAssertEqual(bursts.map(\.count), [11])
        XCTAssertEqual(bursts.map(\.perSecond), [60])
        XCTAssertEqual(field.taps, 0)
    }

    func testALongFieldsDeletesTakeAboutASecond() {
        XCTAssertTrue(clear(CaretField(String(repeating: "a", count: 600))))
        XCTAssertEqual(bursts.map(\.perSecond), [600])
    }

    func testWhatAFormattingFieldDroppedOfTheBurstGoesAKeyAtATimeAndNothingPastItsEnd() {
        // a hosted Mac's phone field, rewriting itself for 0.1 s after each key: of 14 deletes at once it took one
        let field = FormattingField(rewriteS: 0.1, holding: "5999999900")
        XCTAssertTrue(clear(field.type, read: field.read, clock: { field.now }, pause: { field.now += $0 }))
        XCTAssertEqual(field.read(), "")
        XCTAssertEqual(field.sent.first?.count, 12)
        XCTAssertEqual(field.sent.dropFirst(), Array(repeating: FormattingField.delete, count: 9)[...])
    }

    func testACaretInTheTextIsPutAfterItOnceWhereADeleteTakesNothing() {
        // the tap that gave the field the focus put its caret after "Ayşe"
        let field = CaretField("Ayşe Yılmaz", caret: 4)
        XCTAssertTrue(clear(field))
        XCTAssertEqual(field.text, "")
        XCTAssertEqual(field.taps, 1)
        XCTAssertGreaterThanOrEqual(field.now, 1.5)
    }

    func testAnEmptyOrGoneFieldTakesNoDelete() {
        XCTAssertTrue(clear(CaretField("")))
        XCTAssertTrue(clear({ _ in XCTFail("a key") }, read: { nil }, clock: { 0 }, pause: { _ in }))
        XCTAssertTrue(bursts.isEmpty)
    }

    func testNothingMoreGoesOnceTheCallerNoLongerWaits() {
        let field = CaretField("Ayşe Yılmaz", caret: 4)
        XCTAssertFalse(clear(field, over: { !self.bursts.isEmpty }))
        XCTAssertEqual(field.text, " Yılmaz")
        XCTAssertEqual(field.taps, 0)
    }
}

final class RepeatedControlTests: XCTestCase {
    private func control(_ id: String?, flags: Int = Flag.visible, window: Int = 0) -> Node {
        Node(parent: -1, window: window, type: "Button", id: id, left: 0, top: 0, right: 10, bottom: 10, flags: flags)
    }

    func testTwoOrThreeOfAControlAreCopies() {
        let groups = repeatedControls([control("a"), control("b"), control("a"), control(nil), control(nil)])
        XCTAssertEqual(groups, [[0, 2]])
    }

    func testMoreAreAListsRowsAndOnlyTheAppsShownOnesCount() {
        XCTAssertEqual(repeatedControls([control("a"), control("a"), control("a"), control("a")]), [])
        XCTAssertEqual(repeatedControls([control("a"), control("a", flags: 0), control("a", window: 1)]), [])
    }

    func testGroupsComeInTheScreensOrder() {
        let nodes = [control("b"), control("a"), control("b"), control("a"), control("c"), control("c")]
        for _ in 0 ..< 20 { XCTAssertEqual(repeatedControls(nodes), [[0, 2], [1, 3], [4, 5]]) }
    }
}

final class BoxTests: XCTestCase {
    func testAFrameIsRoundedToAPlace() {
        XCTAssertEqual(box(CGRect(x: 1.4, y: 2.6, width: 10, height: 20)), [1, 3, 11, 23])
    }

    func testAFrameWithNoSizeToSpeakOfIsNoBox() {
        XCTAssertEqual(box(CGRect(x: 0, y: 0, width: CGFloat.infinity, height: 1)), [0, 0, 0, 0])
    }

    func testANullOrInfiniteFrameIsNoBox() {
        XCTAssertEqual(box(.null), [0, 0, 0, 0])
        XCTAssertEqual(box(.infinite), [0, 0, 0, 0])
        XCTAssertEqual(box(CGRect(x: CGFloat.nan, y: 0, width: 1, height: 1)), [0, 0, 0, 0])
    }
}

final class PeerTests: XCTestCase {
    private func address(_ text: String) -> [UInt8] {
        var bytes = [UInt8](repeating: 0, count: 16)
        XCTAssertEqual(inet_pton(AF_INET6, text, &bytes), 1, text)
        return bytes
    }

    func testATunnelsTwoEndsAreTheOnlyOnesLetIn() {
        XCTAssertTrue(tunnelEnds(local: address("fd12:3456:789a::1"), remote: address("fd12:3456:789a::2")))
        // a VPN's, a network's own, and a tunnel's ends the wrong way round or from another tunnel
        XCTAssertFalse(tunnelEnds(local: address("fd7a:115c:a1e0::5"), remote: address("fd7a:115c:a1e0::9")))
        XCTAssertFalse(tunnelEnds(local: address("fd12:3456:789a::1"), remote: address("fd12:3456:789a::7")))
        XCTAssertFalse(tunnelEnds(local: address("fd12:3456:789a::2"), remote: address("fd12:3456:789a::1")))
        XCTAssertFalse(tunnelEnds(local: address("fd12:3456:789a::1"), remote: address("fd99:3456:789a::2")))
        XCTAssertFalse(tunnelEnds(local: address("2001:db8::1"), remote: address("2001:db8::2")))
        XCTAssertFalse(tunnelEnds(local: [192, 168, 1, 61], remote: [192, 168, 1, 2]))
        XCTAssertFalse(tunnelEnds(local: [], remote: []))
    }
}
