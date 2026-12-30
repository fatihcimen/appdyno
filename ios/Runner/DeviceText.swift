import UIKit
import XCTest

extension Device {
    /**
     * The field with the keyboard focus, held by a query that still finds it after the focus moves on (a
     * code entry submits itself when it is full): its identifier when it has one, else the focus query. With
     * the snapshot that found it, as each query costs a snapshot of the app.
     */
    func focusedField(_ app: XCUIApplication) -> (field: XCUIElement, snap: XCUIElementSnapshot)? {
        let f = app.descendants(matching: .any).matching(NSPredicate(format: "hasKeyboardFocus == true")).firstMatch
        let snap: XCUIElementSnapshot
        if let looked = firstIn(app, Device.hasKeyboardFocus) {
            guard let found = looked else { return nil }
            snap = found
        } else {
            // `exists` answers at once; a snapshot of a missing element waits for it to appear, as before a tap
            guard f.exists, let own = try? f.snapshot() else { return nil }
            snap = own
        }
        if !snap.identifier.isEmpty {
            return (app.descendants(matching: snap.elementType).matching(identifier: snap.identifier).firstMatch, snap)
        }
        return (f, snap)
    }

    /**
     * The first of the app's elements that fits, in the order a query meets them, by one snapshot of the whole app
     * that asks XCTest only for what a field is read by (`KeyedSnapshot`), as a read of the screen takes it. Nil
     * inside: none fits. Nil outside: this XCTest gives no such snapshot, or the app did not answer it, and the query
     * is asked as before. On an iPhone 13 Pro Max a query's own snapshot took 0.9 to 1.4 s and its `exists` 0.3 to
     * 0.8 s, and a text of five letters asked six of them.
     */
    private func firstIn(_ app: XCUIApplication, _ fits: (XCUIElementSnapshot) -> Bool) -> XCUIElementSnapshot?? {
        guard let root = KeyedSnapshot.of(app) else { return nil }
        // the app itself is no descendant of its own
        var left = Array(root.children.reversed())
        while let node = left.popLast() {
            if fits(node) { return .some(node) }
            left.append(contentsOf: node.children.reversed())
        }
        return .some(nil)
    }

    /// A field's text in a snapshot; a field showing its placeholder is empty.
    private func textIn(_ snap: XCUIElementSnapshot) -> String {
        let value = (snap.value as? String) ?? ""
        return value == snap.placeholderValue ? "" : value
    }

    /// The field as it stands now, nil when it is gone: the first of its type and identifier, or the one with the
    /// focus where it has no identifier, as its query finds it.
    private func now(_ input: FieldInput) -> XCUIElementSnapshot? {
        let type = input.snap.elementType, id = input.snap.identifier
        let looked = firstIn(input.app) {
            id.isEmpty ? Device.hasKeyboardFocus($0) : $0.elementType == type && $0.identifier == id
        }
        if let looked { return looked }
        return input.field.exists ? (try? input.field.snapshot()) : nil
    }

    /// The field's text now (nil when it is gone).
    private func currentText(_ input: FieldInput) -> String? { now(input).map(textIn) }

    /// Whether a field has the keyboard focus, and what a key can change of it (`KeyState`): nil where none has it, or
    /// a secure one, which reads back as dots. A phone's pasteboard is the app in front's alone, so a copy there is not
    /// read.
    func keyState(_ app: XCUIApplication) -> (focused: Bool, state: KeyState?) {
        guard let (_, snap) = focusedField(app) else { return (false, nil) }
        guard snap.elementType != .secureTextField else { return (true, nil) }
        #if targetEnvironment(simulator)
        let board: UIPasteboard? = UIPasteboard.general
        #else
        let board: UIPasteboard? = nil
        #endif
        return (true, KeyState(text: textIn(snap), selection: KeyedSnapshot.selection(of: snap),
                               copies: board?.changeCount, pasteable: board?.hasStrings ?? false))
    }

    /// Reading what another app put on the pasteboard asks the user, whom this thread would wait for
    /// forever. Only the count of changes can be read without asking, so that is what tells whose it is.
    private static var pasteboardMark = -1
    static var ownsPasteboard: Bool { UIPasteboard.general.changeCount == pasteboardMark }
    static func markPasteboard() { pasteboardMark = UIPasteboard.general.changeCount }

    /// A tap that was to give a field the focus: where, and the field that had it, if another did and what is there is
    /// a field too.
    private struct FieldTap {
        let x: Double, y: Double
        let other: XCUIElementSnapshot?
    }

    /// Taps the field there, and says how: not one that has the focus already, as each event costs about 350 ms.
    private func tapUnfocused(_ x: Double, _ y: Double, in app: XCUIApplication, job: Job) throws -> FieldTap? {
        let had = focusedField(app)?.snap
        guard had.map(drawn)?.contains(CGPoint(x: x, y: y)) != true else { return nil }
        let field = had != nil && recent.last?.nodes.contains {
            $0.flags & Flag.editable != 0 && Double($0.left) <= x && x <= Double($0.right)
                && Double($0.top) <= y && y <= Double($0.bottom)
        } == true
        let at = settledPoint(x, y).at
        try job.stillWaited(before: "the field was tapped")
        try tapField(at.x, at.y)
        return FieldTap(x: at.x, y: at.y, other: field ? had : nil)
    }

    /// Whether the focus is still where it was before another field was tapped: text sent now would go in there.
    private func stayed(_ snap: XCUIElementSnapshot, after tap: FieldTap?) -> Bool {
        guard let tap, let other = tap.other else { return false }
        return snap.elementType == other.elementType && snap.identifier == other.identifier
            && snap.label == other.label && snap.placeholderValue == other.placeholderValue
            && !drawn(snap).contains(CGPoint(x: tap.x, y: tap.y))
    }

    /// The field with the focus once one has it, looked for up to `seconds`; not the one that had it before `tap`,
    /// which is given up after a second as nothing: a focus moves within one.
    private func awaitFocus(_ app: XCUIApplication, within seconds: Double, tap: FieldTap?,
                            job: Job) -> (field: XCUIElement, snap: XCUIElementSnapshot)? {
        let start = Date()
        while true {
            let found = focusedField(app)
            let still = found.map { stayed($0.snap, after: tap) } ?? false
            if let found, !still { return found }
            if Date().timeIntervalSince(start) >= (still ? min(1, seconds) : seconds) || job.over { return nil }
            Thread.sleep(forTimeInterval: 0.08)
        }
    }

    /// Taps a text field there once more where the tap before gave nothing the focus and brought no keyboard, and says
    /// so. iOS can cancel a tap: XCTest gives each a virtual screen of its own, which on a hosted Mac went before the
    /// lift was handled, for the first tap of 2 runners in 5 runs, and the keys then went nowhere. Only a field is
    /// tapped again, as another control might act on both.
    private func tapFieldAgain(_ x: Double, _ y: Double, in app: XCUIApplication, job: Job) throws -> Bool {
        let types: [XCUIElement.ElementType] = [.textField, .secureTextField, .searchField, .textView]
        let there = firstIn(app) { types.contains($0.elementType) && self.drawn($0).contains(CGPoint(x: x, y: y)) }
        // a keyboard is up for the field that still has the focus, where one does
        guard case .some(.some) = there, focusedField(app) != nil || !app.keyboards.firstMatch.exists
        else { return false }
        NSLog("appdyno runner: the tap gave no field the focus: the field is tapped again")
        try job.stillWaited(before: "the field was tapped again")
        try tapField(x, y)
        return true
    }

    func setText(_ request: TextRequest, job: Job) throws -> [String: Any] {
        let text = request.text
        let start = Date()
        let app = front().0
        let tap = try request.at.flatMap { try tapUnfocused($0.x, $0.y, in: app, job: job) }
        let tapped = tap != nil
        let timeout = Double(request.focusTimeoutMs) / 1000
        var found = awaitFocus(app, within: timeout, tap: tap, job: job)
        if found == nil, let tap, let asked = request.at {
            // it may have moved as it was tapped, before any animation was there to wait for
            let at = tap.other == nil ? CGPoint(x: tap.x, y: tap.y) : placeNow(asked.x, asked.y)
            if try tapFieldAgain(at.x, at.y, in: app, job: job) {
                found = awaitFocus(app, within: timeout, tap: tap, job: job)
            }
        }
        if found == nil, let left = focusedField(app)?.snap, stayed(left, after: tap) { throw Device.otherField }
        let focusMs = Int(Date().timeIntervalSince(start) * 1000)
        // a caller told TIMEOUT or CANCELLED may ask again: its text must not land after that
        try job.stillWaited(before: "the text was typed")
        guard let (field, snap) = found else {
            return try typeUnfocused(request, into: app, job: job, focusMs: focusMs)
        }
        let replace = request.replace
        let secure = snap.elementType == .secureTextField, before = textIn(snap)
        let holds = { (now: String) in holdsText(now, before: before, text: text, replace: replace) }
        // keys, not a paste: a paste the user did not make brings up iOS's "Allow Paste" alert, which no one
        // answers here and which holds the text up (a timeout, or text doubled once it goes)
        keyboardUp(app, job: job, tapped: tapped)
        try job.stillWaited(before: "the text was typed")
        var verified: Bool? = false
        var input = FieldInput(field: field, snap: snap, app: app, job: job, focusS: timeout,
                               turn: Device.keysOrientation(), end: job.deadline)
        // the field was found by its snapshot a moment ago: it is not looked for once more before its first key
        do {
            // an empty field has nothing to clear, and its focus is not looked at once more for it
            if replace, !before.isEmpty, try !clear(input) {
                try job.stillWaited(before: "the text was typed")
                throw Device.lostFocus
            }
            if !replace || now(input) != nil { try type(text, into: input, perSecond: 60) }
            // a secure field reads back as dots: waiting for it to hold the text took the whole echo wait, 1.5 s
            // a field that formats what is typed (a phone number) drops a key that comes while it rewrites itself,
            // one of ten at 60 a second: where what it must hold is known, it is typed again, a key at a time, once
            // it holds the focus again: a field that let go of it reads back as other
            let known = replace || before.isEmpty
            verified = secure ? nil : echoed(input, givesUp: known, holds: holds)
            // from `extrasEnd` on no step of the retype begins, each checked before it goes: a look held for all of
            // XCTest's wait then would outlast the deadline. The first attempt goes on to the deadline, as before
            input.end = job.extrasEnd
            if retypes(verified: verified, known: known, text: text), !input.over, now(input) != nil, try clear(input) {
                try typeEach(text, waitS: Device.echoWaitS, keys(input, perSecond: 15))
                if !input.over { verified = echoed(input, givesUp: false, holds: holds) }
            }
        }
        // no verdict when the field cannot be read back: gone (it took the text and submitted), or secure
        let verdict = secure ? nil : verified
        let submits = submitsText(asked: request.submit, verified: verdict)
        // a field that is gone has taken the text and submitted it already
        if submits, now(input) != nil, !job.over { try type("\n", into: input, perSecond: 60) }
        let out = try afterText(request.after, job: job)
        let wire = textWire(focusMs: focusMs, verified: verdict, notSubmitted: request.submit && !submits)
        return out.merging(wire) { $1 }
    }

    /// What an action does after it, where it fits before `Job.extrasEnd`: a settle's look at the home screen app was
    /// held 30 s on a hosted Mac, with 17 s of the text's 48 left, and the text answers first.
    private func afterText(_ request: AfterRequest, job: Job) throws -> [String: Any] {
        guard job.extrasFit(Double(request.settle?.maxMs ?? 0) / 1000) else {
            NSLog("appdyno runner: no settle or read after the text: XCTest's wait would outlast the deadline")
            return [:]
        }
        return try after(request, job: job, actionAt: Int(Date().timeIntervalSince1970 * 1000), tapAt: nil)
    }

    /// The field keys go to: its element, the snapshot that found its focus, its app, the request, how long a tap
    /// that gives it the focus again is waited for, the turn its keys go with, asked once a text as the device's
    /// answer took 0.3 s on an iPhone, and from when none of its keys and reads begins (the deadline, or for a retype
    /// `Job.extrasEnd`).
    struct FieldInput {
        let field: XCUIElement
        let snap: XCUIElementSnapshot
        let app: XCUIApplication
        let job: Job
        let focusS: Double
        let turn: Int
        var end: Date
        var over: Bool { job.over || Date() >= end }
    }

    static let otherField = AgentError(
        "NO_FOCUS", "the tap left the keyboard focus in another field", hint: "read the screen, then type again"
    )

    static let lostFocus = AgentError(
        "NO_FOCUS", "the field let go of the keyboard focus, and a tap did not give it back",
        hint: "read the screen, then tap the field and type again"
    )

    /// Keys by the synthesizer, which records no failure whatever has the focus. shortcut: with the synthesizer gone
    /// XCUI's typing writes plain text into the test's log and result bundle, and goes only to a field that holds the
    /// focus, as with none it records a failure that ends the runner's test. None go once the caller no longer waits.
    private func type(_ text: String, into input: FieldInput, perSecond: UInt64) throws {
        try input.job.stillWaited(before: "the text was typed")
        if try !EventShim.type(text, orientation: input.turn, perSecond: perSecond) {
            guard holdsFocus(input) else { throw Device.lostFocus }
            input.field.typeText(text)
        }
    }

    /// Whether the field holds the keyboard focus now: by its identifier where it has one (one query), else by its
    /// place and its words, as a search field moves as it takes the focus (`sameField`).
    private func holdsFocus(_ input: FieldInput) -> Bool {
        let snap = input.snap
        guard !snap.identifier.isEmpty else {
            return sameField(was: Device.mark(snap), now: focusedField(input.app).map { Device.mark($0.snap) })
        }
        let type = snap.elementType, id = snap.identifier
        let looked = firstIn(input.app) {
            $0.elementType == type && $0.identifier == id && Device.hasKeyboardFocus($0)
        }
        if let looked { return looked != nil }
        return input.app.descendants(matching: snap.elementType).matching(identifier: snap.identifier)
            .matching(NSPredicate(format: "hasKeyboardFocus == true")).firstMatch.exists
    }

    private static func mark(_ snap: XCUIElementSnapshot) -> FieldMark {
        FieldMark(type: snap.elementType.rawValue, label: snap.label, placeholder: snap.placeholderValue ?? "",
                  frame: snap.frame)
    }

    /// Whether the field holds the focus as keys go to it, tapped once and waited for where it let go of it
    /// (`regainFocus`), its keyboard waited for after such a tap.
    private func focused(_ input: FieldInput) throws -> Bool {
        var tapped = false
        let frame = drawn(input.snap)
        let held = try regainFocus(waitS: input.focusS, FocusProbe(
            holds: { self.holdsFocus(input) },
            tap: {
                NSLog("appdyno runner: the field let go of the keyboard focus: it is tapped again")
                try input.job.stillWaited(before: "the field was tapped again")
                try self.tapField(frame.midX, frame.midY)
                tapped = true
            },
            clock: { Date().timeIntervalSince1970 }, pause: { Thread.sleep(forTimeInterval: $0) },
            over: { input.over }))
        if held, tapped { keyboardUp(input.app, job: input.job, tapped: true) }
        return held
    }

    /**
     * Whether the field holds the text once the keys are handled: a field that formats what is typed takes a moment
     * more, and a loaded Mac's app takes its keys in long after they went. The wait lasts while the text keeps
     * changing, until it has held still for the echo wait (`givesUp`: half a second), counted from the read that last
     * saw it change, as one read of a slow app took most of a second, and for `echoMostS` at most, none begun past
     * the input's end; nil: the field is gone (a code entry that submitted itself took the text).
     */
    private func echoed(_ input: FieldInput, givesUp: Bool, holds: (String) -> Bool) -> Bool? {
        let job = input.job
        let stillS = givesUp ? 0.5 : Device.echoWaitS
        let end = min(Date().addingTimeInterval(Device.echoMostS), input.end)
        var last = currentText(input)
        var changed = Date()
        while let now = last, !holds(now), Date().timeIntervalSince(changed) < stillS, Date() < end, !job.over {
            Thread.sleep(forTimeInterval: 0.05)
            let readAt = Date()
            let next = currentText(input)
            if next != last { changed = readAt }
            last = next
        }
        return last.map(holds)
    }

    /// No element reports the focus (a code entry's hidden field; Settings' search on an iPhone with iOS 27.2.1, until
    /// the phone restarted): the keys go to whatever has the keyboard, as a person's would (XCUI's own typing refuses
    /// without a focused element), and are read back where a field shows them (`landedUnfocused`); the answer says no
    /// field reported the focus.
    private func typeUnfocused(_ request: TextRequest, into app: XCUIApplication, job: Job,
                               focusMs: Int) throws -> [String: Any] {
        let orientation = Device.keysOrientation()
        // XCUI's typing with no element reporting the focus records a failure that ends the runner's test
        let noFocus = AgentError("NO_FOCUS", "no text field took the focus", hint: "tap the field first")
        let before = fieldTexts(app)
        try job.stillWaited(before: "the text was typed")
        if try !EventShim.type(request.text, orientation: orientation) {
            guard app.keyboards.firstMatch.exists, focusedField(app) != nil else { throw noFocus }
            app.typeText(request.text)
        }
        let landed = { landedUnfocused(before: before, after: self.fieldTexts(app), text: request.text,
                                       replace: request.replace) }
        // half a second, as `echoed` gives a field whose whole text is known: a code entry's never shows its text
        let end = Date().addingTimeInterval(0.5)
        var verified = landed()
        while verified == nil, Date() < end, !job.over {
            Thread.sleep(forTimeInterval: 0.1)
            verified = landed()
        }
        if request.submit {
            try job.stillWaited(before: "the Enter")
            if try !EventShim.type("\n", orientation: orientation) {
                guard focusedField(app) != nil else { throw noFocus }
                app.typeText("\n")
            }
        }
        let out = try after(request.after, job: job, actionAt: Int(Date().timeIntervalSince1970 * 1000), tapAt: nil)
        return out.merging(textWire(focusMs: focusMs, verified: verified, noFocus: true)) { $1 }
    }

    /// The texts the app's fields show, by one snapshot: a secure field's dots are none of them.
    private func fieldTexts(_ app: XCUIApplication) -> [String] {
        guard let root = try? app.snapshot() else { return [] }
        var texts: [String] = []
        var left = [root]
        while let node = left.popLast() {
            if [.textField, .searchField, .textView].contains(node.elementType) { texts.append(textIn(node)) }
            left.append(contentsOf: node.children)
        }
        return texts
    }

    /// Clears what the text replaces by deletes alone (`clearText`), where ⌘a, a hardware keyboard's key, hid a hosted
    /// Mac's software keyboard each time and held every event for seconds after. The focus is made sure of before the
    /// deletes: a hosted Mac's field had let go of it there, and XCUI's delete ended the runner. False where the focus
    /// did not come back, or the field's end came meanwhile: one look at a hosted Mac's field took 11 s there. A throw
    /// where the tap at the field's end lost the focus, as the deletes after it would go to what took it.
    /// shortcut: the tap that puts the caret after the text goes to the field's right end, which in a right-to-left
    /// field is its start; its left end there, once one is met.
    private func clear(_ input: FieldInput) throws -> Bool {
        guard try focused(input), !input.over else { return false }
        NSLog("appdyno runner: the field is cleared by deletes")
        let began = Date()
        let delete = XCUIKeyboardKey.delete.rawValue
        let cleared = try clearText(delete, stillS: 0.5, waitS: Device.echoWaitS, ClearProbe(
            keys: keys(input, perSecond: 60),
            burst: { try self.type($0, into: input, perSecond: $1) },
            toEnd: {
                NSLog("appdyno runner: the deletes left text: the field is tapped at its end, for its caret")
                // where it stands now: a search field narrows for its Cancel button, which its old end would tap
                let frame = self.drawn(self.now(input) ?? input.snap)
                try self.tapField(frame.maxX - min(8, frame.width / 4), frame.midY)
                guard input.over || self.holdsFocus(input) else { throw Device.lostFocus }
            }))
        let ms = Int(Date().timeIntervalSince(began) * 1000)
        if cleared {
            NSLog("appdyno runner: the field was cleared in %d ms", ms)
        } else {
            let left = currentText(input)?.count ?? 0
            let why = input.over ? "the text's time ran out" : "a delete took nothing"
            NSLog("appdyno runner: %@ after %d ms, %d characters left", why, ms, left)
        }
        return true
    }

    /// The field's keys, sent at `perSecond`, and its text read back, for `typeEach` and `deleteEach`.
    private func keys(_ input: FieldInput, perSecond: UInt64) -> KeysProbe {
        KeysProbe(send: { try self.type($0, into: input, perSecond: perSecond) },
                  read: { self.currentText(input) }, clock: { Date().timeIntervalSince1970 },
                  pause: { Thread.sleep(forTimeInterval: $0) }, over: { input.over })
    }

    /// A field that just took the focus may not take key commands before its keyboard is up, and after a tap of ours
    /// until it stands: of keys typed while it came up a formatting field lost some ("(599) 999" of 5999999900).
    private func keyboardUp(_ app: XCUIApplication, job: Job, tapped: Bool) {
        let keyboard = app.keyboards.firstMatch
        let end = Date().addingTimeInterval(1)
        while !keyboard.exists, Date() < end, !job.over { Thread.sleep(forTimeInterval: 0.05) }
        if tapped, !job.over { _ = IdleShim.waitForAnimations(of: app, within: Device.animationWaitS) }
    }

    /// A tap that gives a field the focus, or its caret a place, by the synthesizer, whose word is waited for 5 s at
    /// most. XCUI's own tap stood for 43 s and for over 48 on GitHub's Macs, its touch long in the app, and the text
    /// ran out of its time there.
    private func tapField(_ x: Double, _ y: Double) throws {
        try tapOnce(synthesized: {
            try touchOrientation() == 1 && EventShim.tap(CGPoint(x: x, y: y), orientation: 1)
        }, byXCUI: { point(x, y).tap() })
    }

    /**
     * What a person types in a mirror: a string to the synthesizer, so the phone's layout has no say in the letters and
     * nothing is read back. `into` is a point of a field they tapped: the letters wait for that field and for no other,
     * as one a keyboard is already up on keeps the focus for a while after the tap.
     */
    func typeKeys(_ request: KeysRequest, job: Job) throws -> [String: Any] {
        let start = Date()
        if let (x, y) = request.into {
            let app = front().0
            let end = start.addingTimeInterval(Double(request.focusTimeoutMs) / 1000)
            while focusedField(app).map({ drawn($0.snap) })?.contains(CGPoint(x: x, y: y)) != true {
                guard Date() < end, !job.over else {
                    throw AgentError("NO_FOCUS", "the field there did not take the focus", hint: "tap the field first")
                }
                Thread.sleep(forTimeInterval: 0.15)
            }
            keyboardUp(app, job: job, tapped: false)
        }
        let focusMs = Int(Date().timeIntervalSince(start) * 1000)
        try job.stillWaited(before: "the text was typed")
        guard try EventShim.type(request.text, orientation: Device.keysOrientation()) else {
            throw AgentError("UNSUPPORTED", "this Xcode's event synthesizer takes no text")
        }
        return ["focusMs": focusMs]
    }
}
