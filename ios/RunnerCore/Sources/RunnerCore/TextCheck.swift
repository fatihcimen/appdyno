import CoreGraphics
import Foundation

/// Letters and digits only: a formatting field shows "(599) 999-9900" for "5999999900".
public func lettersAndDigits(_ text: String) -> String {
    String(text.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) }.map(Character.init))
}

/// Enter goes after the text when asked, but never after a read-back that says the field holds other text: a search or
/// a form would act on it.
public func submitsText(asked: Bool, verified: Bool?) -> Bool { asked && verified != false }

/// Whether a field holds the text typed into it, as typed or, where it formats what is typed, in the same
/// letters and digits.
public func holdsText(_ now: String, before: String, text: String, replace: Bool) -> Bool {
    if replace ? now == text : now == before + text || now.contains(text) { return true }
    let held = lettersAndDigits(now), typed = lettersAndDigits(text)
    return replace ? held == typed : held == lettersAndDigits(before) + typed || held.contains(typed)
}

/// Whether keys that went with no field reporting the focus show in a field: true where one field more than before
/// holds the text (`holdsText`), given the texts of the app's fields before and after; nil where none does, as a code
/// entry's hidden field shows it in boxes of its own, and a field that held it before proves nothing.
public func landedUnfocused(before: [String], after: [String], text: String, replace: Bool) -> Bool? {
    let holding = { (texts: [String]) in
        texts.filter { holdsText($0, before: "", text: text, replace: replace) }.count
    }
    return holding(after) > holding(before) ? true : nil
}

/// Whether text a field read back as other is cleared and typed once more: where what it must hold is `known` (all of
/// it replaced, or an empty field), never a secure field's (no verdict), and never text with a line break, whose
/// Return may have sent a form that would then go twice.
public func retypes(verified: Bool?, known: Bool, text: String) -> Bool {
    verified == false && known && !text.contains(where: \.isNewline)
}

/// What `regainFocus` asks of its caller: whether the field holds the keyboard focus, a tap on it, the time in seconds,
/// a pause, and whether the caller no longer waits.
public struct FocusProbe {
    public let holds: () -> Bool
    public let tap: () throws -> Void
    public let clock: () -> Double
    public let pause: (Double) -> Void
    public let over: () -> Bool
}

/// A field with no identifier as a snapshot shows it: what tells it from another field.
public struct FieldMark {
    public let type: UInt
    public let label: String
    public let placeholder: String
    public let frame: CGRect

    public init(type: UInt, label: String, placeholder: String, frame: CGRect) {
        self.type = type
        self.label = label
        self.placeholder = placeholder
        self.frame = frame
    }
}

/// Whether the field with the keyboard focus now is the one keys were found going to. A field that takes the focus may
/// move and change its size, as Settings' search field rises with the keyboard and makes room for its close button: it
/// is that field where it still overlaps the place it was found at, or where it has its words, as another field of a
/// form has words of its own. None with the focus: the field let go of it.
public func sameField(was: FieldMark, now: FieldMark?) -> Bool {
    guard let now, now.type == was.type else { return false }
    let named = !(was.label.isEmpty && was.placeholder.isEmpty)
    return now.frame.intersects(was.frame) || (named && now.label == was.label && now.placeholder == was.placeholder)
}

/// A tap at a field, sent once: by the synthesizer, and by XCUI only where that took none of it. One the synthesizer
/// gave no word of may have landed all the same, which the field's focus then says, and a second would be one too many.
public func tapOnce(synthesized: () throws -> Bool, byXCUI: () -> Void) throws {
    do {
        if try synthesized() { return }
    } catch let error as AgentError where error.code == "TIMEOUT" {
        return
    }
    byXCUI()
}

/// Whether the field holds the keyboard focus as keys go to it: one that let go of it is tapped once and waited for,
/// `waitS` at most. XCUI's typing into a field without the focus records a failure that ends the runner's test, and
/// the synthesizer's keys go to another field or nowhere: a hosted Mac's field lost it before its text was cleared.
public func regainFocus(waitS: Double, _ field: FocusProbe) throws -> Bool {
    if field.holds() { return true }
    try field.tap()
    return holdsWithin(waitS, field)
}

/// Whether the field holds the keyboard focus, looked at again for `waitS` where it does not, with no tap: a key that
/// takes a focus is refused only then. A hosted Mac's field was read without it just after command+a, by a single look,
/// and the delete that went on from the selection was refused.
public func holdsWithin(_ waitS: Double, _ field: FocusProbe) -> Bool {
    let end = field.clock() + waitS
    while !field.holds() {
        if field.clock() >= end || field.over() { return false }
        field.pause(0.08)
    }
    return true
}

/// What `typeEach` asks of its caller: a key typed, the field's text (nil: it is gone), the time in seconds, a pause,
/// and whether the caller no longer waits.
public struct KeysProbe {
    public let send: (String) throws -> Void
    public let read: () -> String?
    public let clock: () -> Double
    public let pause: (Double) -> Void
    public let over: () -> Bool
}

/**
 * Deletes what a field holds with `key` a key at a time, each once the field shows the one before it taken (`read`
 * changed from what it was), until it holds nothing or is gone. A field that formats what is typed drops a key that
 * comes while it rewrites itself: twelve deletes at 60 a second left a hosted Mac's phone field three digits, which the
 * number typed after then joined. False where a delete changed nothing within `waitS`, or the caller no longer waits.
 */
public func deleteEach(_ key: String, waitS: Double, _ keys: KeysProbe) throws -> Bool {
    while let was = keys.read(), !was.isEmpty {
        guard !keys.over() else { return false }
        try keys.send(key)
        let end = keys.clock() + waitS
        while keys.read() == was {
            if keys.clock() >= end || keys.over() { return false }
            keys.pause(0.03)
        }
    }
    return true
}

/// What `clearText` asks of its caller beside the field's keys and reads: keys sent at a rate of its choosing, and a
/// tap that puts the field's caret after its text.
public struct ClearProbe {
    public let keys: KeysProbe
    public let burst: (String, UInt64) throws -> Void
    public let toEnd: () throws -> Void
}

/// Whether deletes took the end of `held` alone and left its beginning, as those sent with the caret after it do: by
/// its letters and digits, as a formatting field writes the rest of them another way. A text that repeats itself reads
/// so too where the caret stood inside it.
func leftItsBeginning(_ held: String, _ left: String) -> Bool {
    guard left.count < held.count else { return false }
    let kept = lettersAndDigits(left)
    return held.hasPrefix(left) || (!kept.isEmpty && lettersAndDigits(held).hasPrefix(kept))
}

/**
 * Clears a field by deletes alone, as its software keyboard's own: a key with a modifier, as select-all's ⌘a, made
 * iOS take a hardware keyboard, which on a hosted Mac hid the software one 0.1 s after each, and held every event while
 * it handed the keyboard over. As many deletes as the field holds characters go at once, in about a second at most,
 * and no more: a field that takes a delete on an empty field to move back to the one before it, as a code's boxes do,
 * would have one. A formatting field that drops a separator with its digit is empty before its last ones, which an
 * empty field ignores. They are taken once the field holds nothing or has held still for `stillS`.
 *
 * What they left is the text's beginning where a formatting field dropped some of them, as it drops keys that come
 * while it rewrites itself: its caret is after that, and as many deletes go again as they are. A tap there, where the
 * caret stood already, brought up the edit menu, and on a hosted Mac no key reached the field in the 16 s after it.
 * Else the caret stood before what is left (a tap that gave the field the focus put it inside the text): it is put
 * after the text, once, and as many deletes go again; a key at a time, each seen taken, there went 0.3 s a character
 * on a simulator. What they left goes so (`deleteEach`). True where the field holds nothing or is gone; false where a
 * delete with the caret after the text took nothing within `waitS`, or the caller no longer waits.
 */
public func clearText(_ key: String, stillS: Double, waitS: Double, _ field: ClearProbe) throws -> Bool {
    let keys = field.keys
    // false where the caller no longer waits, before the tap or after it
    func tapped() throws -> Bool {
        guard !keys.over() else { return false }
        try field.toEnd()
        return !keys.over()
    }
    guard let held = keys.read(), !held.isEmpty else { return true }
    var left = try deleteAtOnce(held, key, stillS: stillS, field)
    var caretAfter = leftItsBeginning(held, left)
    if caretAfter, !left.isEmpty, !keys.over() {
        let was = left
        left = try deleteAtOnce(was, key, stillS: stillS, field)
        caretAfter = leftItsBeginning(was, left)
    }
    if !caretAfter {
        guard try tapped() else { return false }
        left = try deleteAtOnce(left, key, stillS: stillS, field)
    }
    if left.isEmpty { return true }
    guard !keys.over() else { return false }
    if try deleteEach(key, waitS: waitS, keys) { return true }
    guard caretAfter, try tapped() else { return false }
    return try deleteEach(key, waitS: waitS, keys)
}

/// What a field holds once deletes for all of `held` went at once, and it then held nothing, or still for `stillS`.
private func deleteAtOnce(_ held: String, _ key: String, stillS: Double, _ field: ClearProbe) throws -> String {
    let keys = field.keys
    try field.burst(String(repeating: key, count: held.count), max(60, UInt64(held.count)))
    var left = held
    var changed = keys.clock()
    while !left.isEmpty, keys.clock() - changed < stillS, !keys.over() {
        keys.pause(0.05)
        guard let now = keys.read() else { return "" }
        if now != left { (left, changed) = (now, keys.clock()) }
    }
    return left
}

/**
 * Types `text` a key at a time, each once the field shows the key before it (`read` changed from what it was): a field
 * that formats what is typed drops a key that comes while it rewrites itself, and on a loaded Mac that rewrite
 * outlasted a key's interval at 15 a second. A key the field does not show within `waitS` ends the pacing, as such a
 * field takes keys some other way: the rest go at once. Nothing more is typed once the caller no longer waits, nor once
 * the field is gone, as a code entry that submitted itself.
 */
public func typeEach(_ text: String, waitS: Double, _ keys: KeysProbe) throws {
    var rest = Substring(text)
    while let key = rest.first, !keys.over(), let was = keys.read() {
        try keys.send(String(key))
        rest = rest.dropFirst()
        let end = keys.clock() + waitS
        while keys.read() == was {
            if keys.clock() >= end || keys.over() {
                if !rest.isEmpty, !keys.over() { try keys.send(String(rest)) }
                return
            }
            keys.pause(0.03)
        }
    }
}
