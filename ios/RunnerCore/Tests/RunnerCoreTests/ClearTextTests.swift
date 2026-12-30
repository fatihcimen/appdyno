@testable import RunnerCore
import XCTest

/// A field with a caret: a delete takes the character before it, and none at the start. `formats`: as the fixture's
/// UIKit phone field, its digits written again as a phone number at each edit, and its caret put back after as many
/// digits as came before the edit.
private final class CaretField {
    var text: String
    var caret: Int
    var now = 0.0
    private let formats: Bool
    private(set) var taps = 0

    init(_ text: String, caret: Int? = nil, formats: Bool = false) {
        self.text = text
        self.caret = caret ?? text.count
        self.formats = formats
    }

    func type(_ keys: String) {
        for _ in keys where caret > 0 {
            text.remove(at: text.index(text.startIndex, offsetBy: caret - 1))
            caret -= 1
            guard formats else { continue }
            let digits = text.prefix(caret).filter(\.isNumber).count
            text = Self.phone(text)
            caret = Self.offset(after: digits, in: text)
        }
    }

    func toEnd() {
        taps += 1
        caret = text.count
    }

    private static func phone(_ text: String) -> String {
        var out = ""
        for (index, c) in text.filter(\.isNumber).prefix(10).enumerated() {
            if index == 0 { out += "(" }
            if index == 3 { out += ") " }
            if index == 6 { out += "-" }
            out.append(c)
        }
        return out
    }

    private static func offset(after digits: Int, in text: String) -> Int {
        var offset = 0
        var seen = 0
        for c in text where seen < digits {
            offset += 1
            if c.isNumber { seen += 1 }
        }
        return offset
    }
}

final class ClearTextTests: XCTestCase {
    private var bursts: [(count: Int, perSecond: UInt64)] = []
    private var taps = 0

    private func clear(_ send: @escaping (String) -> Void, read: @escaping () -> String?, clock: @escaping () -> Double,
                       pause: @escaping (Double) -> Void, toEnd: @escaping () -> Void = {},
                       over: @escaping () -> Bool = { false }) -> Bool {
        let keys = KeysProbe(send: send, read: read, clock: clock, pause: pause, over: over)
        return (try? clearText(FormattingField.delete, stillS: 0.5, waitS: 1.5, ClearProbe(
            keys: keys, burst: { self.bursts.append(($0.count, $1)); send($0) },
            toEnd: { self.taps += 1; toEnd() }))) ?? false
    }

    private func clear(_ field: CaretField, over: @escaping () -> Bool = { false }) -> Bool {
        clear(field.type, read: { field.text }, clock: { field.now }, pause: { field.now += $0 }, toEnd: field.toEnd,
              over: over)
    }

    private func clear(_ field: FormattingField) -> Bool {
        clear(field.type, read: field.read, clock: { field.now }, pause: { field.now += $0 })
    }

    func testAFieldWithItsCaretAfterItsTextGoesInOneBurstOfAsManyDeletesWithNoSelectAllAndNoTap() {
        let field = CaretField("Ayşe Yılmaz")
        XCTAssertTrue(clear(field))
        XCTAssertEqual(field.text, "")
        XCTAssertEqual(bursts.map(\.count), [11])
        XCTAssertEqual(bursts.map(\.perSecond), [60])
        XCTAssertEqual(taps, 0)
        XCTAssertLessThan(field.now, 0.5)
    }

    func testALongFieldsDeletesTakeAboutASecond() {
        XCTAssertTrue(clear(CaretField(String(repeating: "a", count: 600))))
        XCTAssertEqual(bursts.map(\.perSecond), [600])
    }

    func testACaretInsideAPlainFieldsTextIsPutAfterItOnceTheBurstHeldStillWithTextLeft() {
        // the tap that gave the field the focus put its caret after "Ayşe": the burst takes that alone
        let field = CaretField("Ayşe Yılmaz", caret: 4)
        XCTAssertTrue(clear(field))
        XCTAssertEqual(field.text, "")
        // the rest at once after the tap, not a key at a time
        XCTAssertEqual(bursts.map(\.count), [11, 7])
        XCTAssertEqual(field.taps, 1)
        // the still wait alone, with no wait on a delete that takes nothing
        XCTAssertLessThan(field.now, 1)
    }

    func testAFormattingFieldThatKeepsItsCaretAtTheEditIsPutAfterItsTextOnceToo() {
        // the fixture's UIKit phone field, its caret after the parenthesis: the first delete takes that, which comes
        // back, and leaves the caret at the start, where the rest take nothing
        let field = CaretField("(599) 999-9900", caret: 1, formats: true)
        XCTAssertTrue(clear(field))
        XCTAssertEqual(field.text, "")
        XCTAssertEqual(bursts.map(\.count), [14, 14])
        XCTAssertEqual(field.taps, 1)
        XCTAssertLessThan(field.now, 1)
    }

    func testWhatAFormattingFieldDroppedOfTwoBurstsGoesAKeyAtATimeWithNoTap() {
        // a hosted Mac's phone field, rewriting itself for 0.1 s after each key: of each burst it took one. What is
        // left is the text's beginning, so its caret is after it: a tap there brought up the edit menu, and on a hosted
        // Mac no key reached the field for the rest of its time
        let field = FormattingField(rewriteS: 0.1, holding: "5999999900")
        XCTAssertTrue(clear(field))
        XCTAssertEqual(field.read(), "")
        XCTAssertEqual(taps, 0)
        XCTAssertEqual(bursts.map(\.count), [12, 11])
        XCTAssertEqual(field.sent.dropFirst(2), Array(repeating: FormattingField.delete, count: 8)[...])
    }

    func testACaretInsideATextThatRepeatsItselfIsPutAfterItOnceTheDeletesTakeNothingMore() {
        // what is left reads as the text's beginning, and is its end
        let field = CaretField("9999999999", caret: 4)
        XCTAssertTrue(clear(field))
        XCTAssertEqual(field.text, "")
        XCTAssertEqual(bursts.map(\.count), [10, 6, 6])
        XCTAssertEqual(field.taps, 1)
        XCTAssertLessThan(field.now, 1.5)
    }

    func testACaretInsideAFieldThatDropsKeysIsPutAfterItsTextToo() {
        // of each burst the field takes two deletes, and its caret comes to stand at its start with text after it
        let field = CaretField("9999999999", caret: 5)
        let sent = { (keys: String) in field.type(String(keys.prefix(2))) }
        XCTAssertTrue(clear(sent, read: { field.text }, clock: { field.now }, pause: { field.now += $0 },
                            toEnd: field.toEnd))
        XCTAssertEqual(field.text, "")
        XCTAssertEqual(field.taps, 1)
    }

    func testATapAtTheEndThatLostTheFocusSendsNoDeleteAfterIt() {
        struct Lost: Error {}
        let field = CaretField("Ayşe Yılmaz", caret: 4)
        let keys = KeysProbe(send: field.type, read: { field.text }, clock: { field.now }, pause: { field.now += $0 },
                             over: { false })
        XCTAssertThrowsError(try clearText(FormattingField.delete, stillS: 0.5, waitS: 1.5, ClearProbe(
            keys: keys, burst: { self.bursts.append(($0.count, $1)); field.type($0) }, toEnd: { throw Lost() })))
        XCTAssertEqual(bursts.map(\.count), [11])
        XCTAssertEqual(field.text, " Yılmaz")
    }

    func testADeleteThatTakesNothingWithTheCaretAtTheEndEndsItAtTheWait() {
        let field = FormattingField(rewriteS: 0.1, holding: "532", deletes: false)
        XCTAssertFalse(clear(field))
        XCTAssertEqual(taps, 1)
        XCTAssertGreaterThanOrEqual(field.now, 1.5)
        XCTAssertEqual(field.read(), "(532)")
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

    func testNoDeleteGoesAfterATapAtTheEndThatOutlastedTheCaller() {
        let field = CaretField("Ayşe Yılmaz", caret: 4)
        XCTAssertFalse(clear(field, over: { field.taps > 0 }))
        XCTAssertEqual(bursts.map(\.count), [11])
        XCTAssertEqual(field.taps, 1)
        XCTAssertEqual(field.text, " Yılmaz")
    }
}
