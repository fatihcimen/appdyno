@testable import RunnerCore
import XCTest

final class FrameTests: XCTestCase {
    func testRoundTripAcrossChunks() throws {
        let json = Data(#"{"jsonrpc":"2.0","id":1}"#.utf8)
        var wire = encodeBinary(id: 7, Data([1, 2, 3]))
        wire.append(encodeJSON(json))
        let d = FrameDecoder()
        var frames: [Frame] = []
        for b in wire { frames += try d.push(Data([b])) }
        XCTAssertEqual(frames, [.binary(id: 7, data: Data([1, 2, 3])), .json(json)])
    }

    func testHoldsAFrameBeforeTheHelloToItsOwnLimit() throws {
        let hello = Data(#"{"jsonrpc":"2.0","id":1,"method":"hello"}"#.utf8)
        // 64 KiB and a byte, by its header alone: none of it has come, and none is waited for
        let tooLong = Data([0, 1, 0, 1, 0])
        let d = FrameDecoder(limit: maxHelloFrameBytes)
        XCTAssertThrowsError(try FrameDecoder(limit: maxHelloFrameBytes).push(tooLong)) {
            XCTAssertEqual($0 as? FrameError, .tooLarge(65537))
        }
        XCTAssertEqual(try d.push(encodeJSON(hello)), [.json(hello)])
        d.limit = maxFrameBytes
        XCTAssertEqual(try d.push(tooLong), [])
    }

    func testRejectsHugeAndUnknownFrames() {
        XCTAssertThrowsError(try FrameDecoder().push(Data([0x7f, 0xff, 0xff, 0xff, 0])))
        XCTAssertThrowsError(try FrameDecoder().push(Data([0, 0, 0, 0, 9])))
    }
}

final class AskingTests: XCTestCase {
    private final class Clock {
        var now = 0
    }

    /// An app just started answers 130 ms in, each ask costing 25 ms: it is taken then, not at a retry a second later.
    func testTakesAnAppJustStartedAsSoonAsItAnswers() {
        let c = Clock()
        var asks = 0
        let got = Asking(clock: { c.now }, sleep: { c.now += $0 }).first(
            withinMs: 1000, everyMs: 20, stop: { false },
            ask: { () -> Int? in
                asks += 1
                c.now += 25
                return c.now >= 130 ? c.now : nil
            })
        XCTAssertLessThan(got ?? .max, 180)
        XCTAssertEqual(asks, 4)
    }

    func testGivesUpAtItsTimeOrWhenTheJobEnds() {
        let c = Clock()
        let asking = Asking(clock: { c.now }, sleep: { c.now += $0 })
        XCTAssertNil(asking.first(withinMs: 1000, everyMs: 20, stop: { false },
                                  ask: { () -> Int? in c.now += 25; return nil }))
        XCTAssertLessThan(c.now, 1100)
        var asks = 0
        XCTAssertNil(asking.first(withinMs: 1000, everyMs: 20, stop: { asks >= 2 },
                                  ask: { () -> Int? in asks += 1; return nil }))
        XCTAssertEqual(asks, 2)
    }
}

final class SettlerTests: XCTestCase {
    private final class Clock {
        var now = 0
    }

    func testSettlesAfterTheQuietWindowAndCatchesALateChange() {
        let c = Clock()
        let settler = Settler(clock: { c.now }, sleep: { c.now += $0 })
        // the screen changes at 150 ms, then stays
        let outcome = settler.run(actionAt: 0, quietMs: 200, maxMs: 3000, before: 0,
                                  probe: SettleProbe(read: { c.now >= 150 ? 1 : 0 }, same: ==, busy: { _ in false },
                                                     cancelled: { false }))
        XCTAssertTrue(outcome.settled)
        XCTAssertEqual(outcome.last, 1)
        XCTAssertGreaterThanOrEqual(outcome.elapsedMs, 350)
    }

    func testOneSlowReadOfTheOldScreenIsNoProofOfQuiet() {
        let c = Clock()
        let settler = Settler(clock: { c.now }, sleep: { c.now += $0 })
        var count = 0
        let read = { () -> Int in
            count += 1
            c.now += count == 1 ? 1500 : 10
            return count == 1 ? 0 : 1
        }
        let outcome = settler.run(actionAt: 0, quietMs: 200, maxMs: 3000, before: 0,
                                  probe: SettleProbe(read: read, same: ==, busy: { _ in false }, cancelled: { false }))
        XCTAssertTrue(outcome.settled)
        XCTAssertEqual(outcome.last, 1)
    }

    func testACreepUnderTheToleranceBetweenReadsIsStillAMove() {
        // a sheet easing in: 3 pt a read, where two layouts 4 pt apart are the same
        func creep(to: Int) -> SettleOutcome<Int> {
            let c = Clock()
            var at = 0
            return Settler(clock: { c.now }, sleep: { c.now += $0 }).run(
                actionAt: 0, quietMs: 200, maxMs: 2000, before: 0,
                probe: SettleProbe(read: { at = min(at + 3, to); return at }, same: { abs($0 - $1) <= layoutTolerance },
                                   busy: { _ in false }, cancelled: { false }))
        }
        XCTAssertFalse(creep(to: .max).settled)
        let stops = creep(to: 30)
        XCTAssertTrue(stops.settled)
        XCTAssertEqual(stops.last, 30)
    }

    func testABusyScreenRunsToTheLimit() {
        let c = Clock()
        let settler = Settler(clock: { c.now }, sleep: { c.now += $0 })
        let outcome = settler.run(actionAt: 0, quietMs: 200, maxMs: 1000, before: 0,
                                  probe: SettleProbe(read: { 0 }, same: ==, busy: { _ in true }, cancelled: { false }))
        XCTAssertFalse(outcome.settled)
        XCTAssertEqual(outcome.elapsedMs, 1000)
    }
}

final class WaitTests: XCTestCase {
    private var now = 1000

    /// Reads take 10 ms; `sigAt` is the screen's digest at that time after the start.
    private func go(since: String?, timeout: Int = 1000, min: Int = 300,
                    stop: @escaping () -> AgentError? = { nil }, sigAt: (Int) -> String) throws -> WaitOutcome<String> {
        let start = now
        let settler = Settler(clock: { self.now }, sleep: { self.now += $0 })
        return try settler.waitForChange(WaitRequest(since: since, timeoutMs: timeout, minMs: min), stop: stop,
                                         read: { now += 10; return sigAt(now - start) }, sig: { $0 })
    }

    func testEveryFieldCountsInTheDigest() {
        func sig(_ node: Node, _ w: [String] = ["w"]) -> String { screenSig([node], windows: w) }
        let node = Node(parent: -1, window: 0, type: "Button", id: "x", text: "a", label: "d",
                        left: 0, top: 0, right: 10, bottom: 10, flags: 1)
        XCTAssertEqual(sig(node), sig(node))
        var others: [Node] = []
        let changes: [(inout Node) -> Void] = [
            { $0.type = "Cell" }, { $0.id = "y" }, { $0.id = nil }, { $0.text = "b" }, { $0.text = nil },
            { $0.text = "" }, { $0.label = "e" }, { $0.right = 11 }, { $0.flags = 3 }
        ]
        for change in changes {
            var other = node
            change(&other)
            others.append(other)
        }
        for other in others { XCTAssertNotEqual(sig(node), sig(other)) }
        XCTAssertNotEqual(sig(node), sig(node, ["w2"]))
        XCTAssertNotEqual(sig(node), sig(node, []))
        XCTAssertNotEqual(sig(node), screenSig([node, node], windows: ["w"]))
        var moved = node
        moved.text = "ab"; moved.label = "c"
        var shifted = node
        shifted.text = "a"; shifted.label = "bc"
        XCTAssertNotEqual(sig(moved), sig(shifted))
    }

    func testWithoutSinceTheFirstReadIsTheAnswer() throws {
        let outcome = try go(since: nil) { _ in "A" }
        XCTAssertTrue(outcome.changed)
        XCTAssertEqual(outcome.last, "A")
        XCTAssertEqual(outcome.reads, 1)
    }

    func testAnEarlyChangeIsAnsweredOnceMinMsHasPassed() throws {
        let outcome = try go(since: "A") { $0 >= 100 ? "B" : "A" }
        XCTAssertTrue(outcome.changed)
        XCTAssertEqual(outcome.sig, "B")
        XCTAssertEqual(outcome.last, "B")
        XCTAssertTrue((300 ... 390).contains(outcome.elapsedMs), "answered at \(outcome.elapsedMs)")
    }

    func testAChangeThatWentBackBeforeMinMsIsNoChange() throws {
        XCTAssertFalse(try go(since: "A") { (50 ... 200).contains($0) ? "B" : "A" }.changed)
    }

    func testAStillScreenEndsAtTheTimeoutWithoutATree() throws {
        let outcome = try go(since: "A") { _ in "A" }
        XCTAssertFalse(outcome.changed)
        XCTAssertEqual(outcome.sig, "A")
        XCTAssertNil(outcome.last)
        XCTAssertTrue((1000 ... 1010).contains(outcome.elapsedMs), "ended at \(outcome.elapsedMs)")
        XCTAssertTrue((11 ... 13).contains(outcome.reads), "reads \(outcome.reads)")
    }

    func testATimeoutShorterThanMinMsStillTellsOfAChange() throws {
        let outcome = try go(since: "A", timeout: 100, min: 300) { _ in "B" }
        XCTAssertTrue(outcome.changed)
        XCTAssertEqual(outcome.last, "B")
    }

    func testStopFailsTheWait() {
        var polls = 0
        XCTAssertThrowsError(try go(since: "A", stop: {
            polls += 1
            return polls > 2 ? AgentError("CANCELLED", "cancelled") : nil
        }, sigAt: { _ in "A" })) { XCTAssertEqual(($0 as? AgentError)?.code, "CANCELLED") }
    }
}

final class GestureTimelineTests: XCTestCase {
    private func sample(_ x: Double, _ y: Double, _ t: Double) -> GesturePoint { GesturePoint(x: x, y: y, t: t) }

    func testADeviceLyingFlatSaysNoTurnAndATurnedOneItsInterfacesTurn() {
        XCTAssertEqual([1, 2, 3, 4].map { interfaceTurn(device: $0) }, [1, 2, 4, 3])
        // unknown, face up, face down: an app may stand in landscape on a phone lying on a desk
        XCTAssertEqual([0, 5, 6].map { interfaceTurn(device: $0) }, [nil, nil, nil])
    }

    func testATouchOnADeviceLyingFlatGoesUprightWhereTheAppStandsTallAndNoWayWhereItIsWide() {
        let tall = (w: 402.0, h: 874.0), wide = (w: 874.0, h: 402.0)
        XCTAssertEqual([0, 5, 6].map { touchTurn(device: $0, app: tall, pad: false) }, [1, 1, 1])
        XCTAssertEqual([0, 5, 6].map { touchTurn(device: $0, app: wide, pad: false) }, [nil, nil, nil])
        XCTAssertNil(touchTurn(device: 5, app: nil, pad: false))
        // a device that says its turn is taken at its word, whatever the app's shape
        XCTAssertEqual([1, 3, 4].map { touchTurn(device: $0, app: wide, pad: false) }, [1, 4, 3])
    }

    func testATallAppOnAnIPadLyingFlatSaysNoTurn() {
        // a window beside another on a screen in landscape, or an iPad upside down: tall is no portrait there
        let tall = (w: 507.0, h: 834.0)
        XCTAssertEqual([0, 5, 6].map { touchTurn(device: $0, app: tall, pad: true) }, [nil, nil, nil])
        XCTAssertEqual([1, 2, 3, 4].map { touchTurn(device: $0, app: tall, pad: true) }, [1, 2, 4, 3])
    }

    func testTheHomeScreenAppsUprightFramesTurnToTheLandscapeAppsSpace() {
        let upright = CGRect(x: 0, y: 0, width: 820, height: 1180), wide = CGRect(x: 0, y: 0, width: 1180, height: 820)
        // an iPad's notification prompt over an app in landscape: Allow listed at 356,664, drawn at 664,464
        let allow = CGRect(x: 332, y: 594, width: 48, height: 140)
        XCTAssertEqual(turnedFrame(allow, window: upright, device: 3), CGRect(x: 594, y: 440, width: 140, height: 48))
        XCTAssertEqual(turnedFrame(allow, window: upright, device: 4), CGRect(x: 446, y: 332, width: 140, height: 48))
        // the whole window is the whole screen as it stands
        XCTAssertEqual(turnedFrame(upright, window: upright, device: 3), wide)
        XCTAssertEqual(turnedFrame(upright, window: upright, device: 4), wide)
        // a window that turned with the app, a device upright or lying flat: as it is
        XCTAssertEqual(turnedFrame(allow, window: wide, device: 3), allow)
        XCTAssertEqual(turnedFrame(allow, window: upright, device: 1), allow)
        XCTAssertEqual(turnedFrame(allow, window: upright, device: 5), allow)
    }

    func testTheHomeScreenAppTurnsWithTheAppItShowsSomethingOver() {
        let upright = CGRect(x: 0, y: 0, width: 402, height: 874), wide = CGRect(x: 0, y: 0, width: 874, height: 402)
        // read as itself turned, after a read of the home screen upright: an iPhone's first prompt of a fresh app
        XCTAssertTrue(turnsHomeScreen(window: upright, device: 3, root: wide, last: upright))
        // read upright, as XCTest had it under an iPad's app in landscape: as that app stood
        XCTAssertTrue(turnsHomeScreen(window: upright, device: 4, root: upright, last: wide))
        XCTAssertTrue(turnsHomeScreen(window: upright, device: 3, root: upright, last: nil))
        // an app that stayed upright on a turned phone, a device upright or lying flat, a window turned already
        XCTAssertFalse(turnsHomeScreen(window: upright, device: 3, root: upright, last: upright))
        XCTAssertFalse(turnsHomeScreen(window: upright, device: 1, root: wide, last: wide))
        XCTAssertFalse(turnsHomeScreen(window: upright, device: 5, root: wide, last: wide))
        XCTAssertFalse(turnsHomeScreen(window: wide, device: 3, root: wide, last: wide))
    }

    func testFingersGoDownTogetherAndLiftAfterTheLastSampleOfAny() throws {
        let plan = try gestureTimeline([
            [sample(10, 10, 100), sample(20, 10, 200), sample(30, 10, 300)],
            [sample(50, 50, 100), sample(60, 50, 150)]
        ])
        XCTAssertEqual(plan.fingers[0].map(\.t), [0, 0.1, 0.2])
        XCTAssertEqual(plan.fingers[0].map(\.x), [10, 20, 30])
        XCTAssertEqual(plan.fingers[1].map(\.t), [0, 0.05])
        XCTAssertEqual(plan.liftAt, 0.21, accuracy: 0.0001)
    }

    func testAFingerThatStartsLaterStillGoesDownWithTheOthers() throws {
        let plan = try gestureTimeline([[sample(0, 0, 0), sample(1, 1, 200)], [sample(5, 5, 100), sample(6, 6, 200)]])
        XCTAssertEqual(plan.fingers[1].map(\.t), [0, 0.2])
    }

    func testTouchesWithoutMovesLastAsLongAsATap() throws {
        let plan = try gestureTimeline([[sample(0, 0, 0)], [sample(5, 5, 0)]])
        XCTAssertEqual(plan.liftAt, 0.05)
    }

    func testSamplesAtOneTimeGoAMillisecondApart() throws {
        let t = try gestureTimeline([[sample(0, 0, 0), sample(1, 1, 100), sample(2, 2, 100)]]).fingers[0].map(\.t)
        XCTAssertEqual(t[2], 0.101, accuracy: 0.0001)
    }

    /// A second lift moves nothing, and keeps the virtual screen the touch is made on until the first was handled.
    func testARunnersFirstTouchOnASimulatorIsLiftedTwice() {
        XCTAssertEqual(touchLifts(at: 0.05, first: true), [0.05, 0.5])
        XCTAssertEqual(touchLifts(at: 1, first: true), [1, 1.45])
        XCTAssertEqual(touchLifts(at: 0.05, first: false), [0.05])
    }

    func testOneFingerWithNoTurnKnownGoesAsADragFromItsFirstPointToItsLastHeldThereForItsRest() throws {
        let tall = (w: 820.0, h: 1_180.0)
        let flat = { (fingers: [[GesturePoint]]) in oneFingerDrag(fingers, app: tall) }
        // a scroll's stroke, as the host sends it: slowing to a stop over 400 ms, then resting 150 ms
        let stroke = [sample(400, 700, 1_000), sample(400, 500, 1_100), sample(400, 320, 1_300),
                      sample(400, 300, 1_400), sample(400, 300, 1_550)]
        let drag = try XCTUnwrap(flat([stroke]))
        XCTAssertEqual([drag.from.x, drag.from.y, drag.to.x, drag.to.y], [400, 700, 400, 300])
        XCTAssertEqual(drag.velocity, 1_000, accuracy: 0.001)
        XCTAssertEqual([drag.press, drag.hold], [0.05, 0.15])
        // a finger that never stops lifts as it arrives
        XCTAssertEqual(try XCTUnwrap(flat([[sample(0, 0, 0), sample(0, 100, 100)]])).hold, 0)
        // a drag that lifts a row rests where it went down first: that rest is the press, not part of the move
        let lift = try XCTUnwrap(flat([[sample(50, 400, 0), sample(50, 400, 500), sample(50, 100, 800),
                                        sample(50, 100, 880)]]))
        XCTAssertEqual([lift.press, lift.hold], [0.5, 0.08])
        XCTAssertEqual(lift.velocity, 1_000, accuracy: 0.001)
        // XCUI has no gesture of several fingers; a finger that stays where it went down, turns a corner or goes
        // back is no straight drag
        XCTAssertNil(flat([stroke, stroke]))
        XCTAssertNil(flat([[sample(5, 5, 0), sample(5, 5, 300)]]))
        XCTAssertNil(flat([[sample(0, 0, 0), sample(100, 0, 100), sample(100, 100, 200)]]))
        XCTAssertNil(flat([[sample(0, 0, 0), sample(0, 300, 100), sample(0, 100, 200)]]))
        XCTAssertNil(flat([]))
        // over an app standing wide, or one not read yet, it stays refused: lying flat in landscape a seek ran past
        // its row
        XCTAssertNil(oneFingerDrag([stroke], app: (w: 1_180, h: 820)))
        XCTAssertNil(oneFingerDrag([stroke], app: nil))
    }

    func testALongPressASwipeAndADoubleTapAreTouchesOnATimelineOfTheirOwn() {
        let press = pressTouch(x: 20, y: 30, ms: 800)
        XCTAssertEqual(press.path.map { [$0.x, $0.y, $0.t] }, [[20, 30, 0]])
        XCTAssertEqual(press.liftAt, 0.8, accuracy: 0.0001)
        XCTAssertEqual(pressTouch(x: 1, y: 1, ms: 0).liftAt, 0.05)
        // as XCUI's drag goes: down for a tap's length, then to its end in the time asked for, and up as it arrives
        let swipe = dragTouch(from: (x: 200, y: 700), to: (x: 200, y: 300), ms: 250)
        XCTAssertEqual(swipe.path.map { [$0.x, $0.y] }, [[200, 700], [200, 700], [200, 300]])
        XCTAssertEqual(swipe.path.map(\.t), [0, 0.05, 0.3])
        XCTAssertEqual(swipe.liftAt, 0.3, accuracy: 0.0001)
        XCTAssertEqual(dragTouch(from: (x: 0, y: 0), to: (x: 0, y: 9), ms: 0).liftAt, 0.07, accuracy: 0.0001)
        // the first finger is up before the second goes down, and soon enough to be one double tap
        let taps = doubleTapTouches(x: 5, y: 6)
        XCTAssertEqual(taps.map { $0.path.map { [$0.x, $0.y] } }, [[[5, 6]], [[5, 6]]])
        XCTAssertEqual(taps.map { $0.path[0].t }, [0, 0.15])
        XCTAssertEqual(taps.map(\.liftAt), [0.05, 0.2])
    }

    func testATouchTheSynthesizerRefusedGoesByXCUIOnceAndOneItGaveNoWordOfIsATimeoutNotSentAgain() throws {
        var (byXCUI, asked) = (0, 0)
        let send = { (upright: Bool, answer: Bool?) in
            try touchOnce(upright: upright,
                          synthesized: { asked += 1; return try synthesized(answer, "a long press") },
                          byXCUI: { byXCUI += 1 })
        }
        try send(true, true)
        XCTAssertEqual(byXCUI, 0)
        try send(true, false)
        XCTAssertEqual(byXCUI, 1)
        XCTAssertThrowsError(try send(true, nil)) { XCTAssertEqual(($0 as? AgentError)?.code, "TIMEOUT") }
        XCTAssertEqual(byXCUI, 1)
        XCTAssertEqual(asked, 3)
        // a turned screen: XCUI's own, which takes the way from the app
        try send(false, true)
        XCTAssertEqual(byXCUI, 2)
        XCTAssertEqual(asked, 3)
    }

    func testAScreenStandsUprightByTheDeviceAndTheAppsShape() {
        let tall = (w: 402.0, h: 874.0), wide = (w: 874.0, h: 402.0)
        XCTAssertTrue(standsUpright(device: 1, app: tall, pad: false))
        XCTAssertTrue(standsUpright(device: 1, app: nil, pad: true))
        // on a desk, as a tap: a phone's tall app alone says it, an iPad's says nothing
        XCTAssertTrue(standsUpright(device: 5, app: tall, pad: false))
        XCTAssertFalse(standsUpright(device: 5, app: tall, pad: true))
        XCTAssertFalse(standsUpright(device: 5, app: nil, pad: false))
        // turned either way or on its head, and a wide app on a phone held upright
        for device in [2, 3, 4] {
            XCTAssertFalse(standsUpright(device: device, app: device == 2 ? tall : wide, pad: false))
        }
        XCTAssertFalse(standsUpright(device: 1, app: wide, pad: false))
    }

    func testBadGesturesAreRefused() {
        XCTAssertThrowsError(try gestureTimeline([]))
        XCTAssertThrowsError(try gestureTimeline([[sample(0, 0, 0)], []]))
        XCTAssertThrowsError(try gestureTimeline([[sample(0, 0, 100), sample(1, 1, 50)]]))
    }
}

final class ErrorTests: XCTestCase {
    func testWireCodesFollowTheProtocolOrder() {
        XCTAssertEqual(AgentError("TIMEOUT", "").rpcCode, -32000)
        XCTAssertEqual(AgentError("NOT_FOUND", "").rpcCode, -32008)
        XCTAssertEqual(AgentError("whatever", "").code, "INTERNAL")
        XCTAssertEqual(AgentError("INTERNAL", "").rpcCode, -32015)
    }

    func testTokens() {
        XCTAssertTrue(sameToken("abcdefghijklmnop", "abcdefghijklmnop"))
        XCTAssertFalse(sameToken("abcdefghijklmnop", "abcdefghijklmnoq"))
        XCTAssertFalse(sameToken("abc", "abcd"))
    }

    func testOnlyARefusedSynthesizedEventIsDoneAgainAndOneWithNoAnswerIsATimeout() throws {
        XCTAssertTrue(try synthesized(true, "a tap"))
        XCTAssertFalse(try synthesized(false, "a tap"))
        XCTAssertThrowsError(try synthesized(nil, "a tap")) { XCTAssertEqual(($0 as? AgentError)?.code, "TIMEOUT") }
    }

    func testATapAtAFieldGoesOnceAndByXCUIOnlyWhereTheSynthesizerTookNoneOfIt() throws {
        var byXCUI = 0
        try tapOnce(synthesized: { try synthesized(true, "a tap") }, byXCUI: { byXCUI += 1 })
        XCTAssertEqual(byXCUI, 0)
        // no word of it: it may have landed, which the field's focus says, and a second tap would be one too many
        try tapOnce(synthesized: { try synthesized(nil, "a tap") }, byXCUI: { byXCUI += 1 })
        XCTAssertEqual(byXCUI, 0)
        try tapOnce(synthesized: { try synthesized(false, "a tap") }, byXCUI: { byXCUI += 1 })
        XCTAssertEqual(byXCUI, 1)
        // what is no answer of the synthesizer's stays an error
        XCTAssertThrowsError(try tapOnce(synthesized: { throw AgentError("CANCELLED", "") }, byXCUI: { byXCUI += 1 })) {
            XCTAssertEqual(($0 as? AgentError)?.code, "CANCELLED")
        }
        XCTAssertEqual(byXCUI, 1)
    }

    func testAQuestionXCTestFailedHasNoAnswerAndItsIssueGoesNoFurther() {
        _ = IssueTrap.take()
        var kept = true
        // what the runner's test does with an issue XCTest records while the question is asked
        let answer = IssueTrap.answer { () -> Bool in
            kept = IssueTrap.keep("Failed to determine hittability of \"AdditionalDimmingOverlay\" Image")
            return false
        }
        XCTAssertNil(answer)
        XCTAssertFalse(kept)
        XCTAssertNil(IssueTrap.take())
    }

    func testTheAppsCrashXCTestTellsOfLateIsNoErrorOfTheRequestItCameIn() {
        _ = IssueTrap.take()
        // noted during the next job after a crash and relaunch: the crash was answered APP_NOT_RUNNING already
        XCTAssertFalse(IssueTrap.keep("dev.appdyno.fixture crashed in <external symbol>"))
        XCTAssertFalse(IssueTrap.keep("Ice Cubes crashed in -[Timeline reload]"))
        XCTAssertNil(IssueTrap.take())
        XCTAssertTrue(IssueTrap.keep("Failed to tap \"crashed in\": no element"))
        XCTAssertEqual(IssueTrap.take(), "Failed to tap \"crashed in\": no element")
    }

    func testAnIssueOutsideAQuestionIsTheRequestsError() {
        _ = IssueTrap.take()
        XCTAssertTrue(IssueTrap.answer { true } ?? false)
        XCTAssertTrue(IssueTrap.keep("Neither element nor any descendant has keyboard focus"))
        XCTAssertEqual(IssueTrap.take(), "Neither element nor any descendant has keyboard focus")
    }
}
