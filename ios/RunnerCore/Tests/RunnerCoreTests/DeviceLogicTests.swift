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

    func testKeysWithNoFocusLandedWhereOneFieldMoreHoldsTheText() {
        // a search field that never reported the focus took them (iOS 27's Settings on an iPhone)
        XCTAssertTrue(landedUnfocused(before: ["", "Wi-Fi"], after: ["Kapı zili", "Wi-Fi"], text: "Kapı zili",
                                      replace: true) ?? false)
        // none shows them, as a code entry's hidden field: no verdict, never "typed into nothing"
        XCTAssertNil(landedUnfocused(before: [""], after: [""], text: "123456", replace: true))
        // a field that held the text before proves nothing; one that holds more than it was asked to hold, neither
        XCTAssertNil(landedUnfocused(before: ["abc"], after: ["abc"], text: "abc", replace: false))
        XCTAssertNil(landedUnfocused(before: ["x"], after: ["xabc"], text: "abc", replace: true))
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
final class FormattingField {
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

    private struct Looked {
        let held: Bool
        let looks: Int
        let now: Double
    }

    /// A focus looked for with no tap, held from `heldAt` on.
    private func look(heldAt: Double?, over: Bool = false) -> Looked {
        var now = 0.0, looks = 0
        let held = holdsWithin(1, FocusProbe(
            holds: { looks += 1; return heldAt.map { now >= $0 } == true }, tap: { XCTFail("tapped") },
            clock: { now }, pause: { now += $0 }, over: { over }))
        return Looked(held: held, looks: looks, now: now)
    }

    func testAFocusReadALittleLateIsLookedForAgainWithNoTap() {
        XCTAssertTrue(look(heldAt: 0.5).held)
        let once = look(heldAt: 0)
        XCTAssertEqual(once.looks, 1)
        XCTAssertEqual(once.now, 0)
    }

    func testNoFocusIsSaidOnceTheWaitIsOverOrTheCallerHasLeft() {
        let none = look(heldAt: nil)
        XCTAssertFalse(none.held)
        XCTAssertEqual(none.now, 1, accuracy: 0.1)
        XCTAssertEqual(look(heldAt: 0.5, over: true).looks, 1)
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

    func testTheKeyboardsOwnCopiesAreNotAsked() {
        let at = { (id: String, top: Int) in
            Node(parent: -1, window: 0, type: "Button", id: id, left: 0, top: top, right: 10, bottom: top + 10,
                 flags: Flag.visible)
        }
        let keyboard = Node(parent: -1, window: 0, type: "Keyboard", left: 0, top: 500, right: 400, bottom: 800,
                            flags: Flag.visible)
        // the dictation key twice under the keys is the keyboard's; a bar's copies above it are the app's
        let nodes = [at("done", 440), at("done", 460), keyboard, at("dictation", 810), at("dictation", 812)]
        XCTAssertEqual(repeatedControls(nodes), [[0, 1]])
        // one copy above the keyboard and one under it is still asked, and so are all with no keyboard shown
        XCTAssertEqual(repeatedControls([at("x", 100), keyboard, at("x", 600)]), [[0, 2]])
        XCTAssertEqual(repeatedControls([at("dictation", 810), at("dictation", 812)]), [[0, 1]])
    }

    func testAQuestionOfCopiesThatCannotEndInItsTimeIsNotBegun() {
        let begun = { (copies: Int, lookMs: Int) in
            CopiesQuestions(limitMs: 3000).worthAsking(copies: copies, lookMs: lookMs, at: 0)
        }
        // an iPhone 13 Pro Max: a look at a feed took 120 ms, and 1240 to 1480 while a web view far under the screen
        // had its page's script busy; not one question ended then, at 5 to 6 s each, asked again at every read
        XCTAssertTrue(begun(2, 120))
        XCTAssertTrue(begun(3, 470))
        XCTAssertFalse(begun(2, 1240))
        XCTAssertFalse(begun(3, 850))
        // the last copy's own looks may end past the limit, as they always could
        XCTAssertTrue(begun(2, 1000))
        XCTAssertFalse(begun(2, 1001))
    }

    func testAfterAQuestionOfCopiesRanOutNoneAsLongIsBegunWhileLooksAreAsSlow() {
        var questions = CopiesQuestions(limitMs: 3000)
        questions.ranOut(copies: 3, lookMs: 400, at: 1000)
        // of any control, as what a look takes is the app's: a feed's next box had another id at each swipe
        XCTAssertFalse(questions.worthAsking(copies: 3, lookMs: 400, at: 2000))
        XCTAssertFalse(questions.worthAsking(copies: 3, lookMs: 201, at: 2000))
        // fewer copies are fewer looks, and looks twice as quick may end in time
        XCTAssertTrue(questions.worthAsking(copies: 2, lookMs: 400, at: 2000))
        XCTAssertTrue(questions.worthAsking(copies: 3, lookMs: 200, at: 2000))
        // a hold-up of a moment is not kept for good
        XCTAssertFalse(questions.worthAsking(copies: 3, lookMs: 400, at: 30_999))
        XCTAssertTrue(questions.worthAsking(copies: 3, lookMs: 400, at: 31_000))
        questions.ranOut(copies: 2, lookMs: 400, at: 40_000)
        XCTAssertFalse(questions.worthAsking(copies: 3, lookMs: 400, at: 41_000))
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
