import UIKit
import XCTest

extension Device {
    /// The app a touch at a point goes to: on the system alert the home screen app's, else the one in front.
    private func app(at x: Double, _ y: Double) -> XCUIApplication {
        alertFrame?.contains(CGPoint(x: x, y: y)) == true ? springboard : front().0
    }

    /// A point on screen, in the app a touch there goes to.
    func point(_ x: Double, _ y: Double) -> XCUICoordinate {
        let app = app(at: x, y)
        // the app's own element has the inner display's frame turned: its window is the one a point is in there
        return (EventShim.inner == nil ? app : app.windows.firstMatch)
            .coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
    }

    /// UIKit takes no touches while a view animates (a sheet sliding in, a button fading in), and the tree
    /// shows the view where it ends from the start, so the settle cannot see it: a touch first waits for
    /// the app under it to report its animations over. Milliseconds waited (nil: the app cannot say).
    func animationsOver(_ x: Double, _ y: Double) -> Int? {
        IdleShim.waitForAnimations(of: app(at: x, y), within: Device.animationWaitS)
    }

    /// How long the app's animations held a touch before the screen counts as moved since its point was read: with none
    /// the look itself takes 5 to 7 ms.
    private static let movedMs = 40

    /// `animationsOver`, and the point after it: gone along with its element (`followed`) where the wait was one, by a
    /// read made for it. On an iPhone Duo held open a form goes up 0.4 s after its field took a text, and a tap on the
    /// next field fell between two.
    func settledPoint(_ x: Double, _ y: Double) -> (waitedMs: Int?, at: CGPoint) {
        let waited = animationsOver(x, y)
        return (waited, waited.map { $0 > Device.movedMs } == true ? placeNow(x, y) : CGPoint(x: x, y: y))
    }

    /// Where a point of the last read the host had is now, by a read made for it.
    func placeNow(_ x: Double, _ y: Double) -> CGPoint {
        guard let was = recent.last?.nodes, let now = try? capture(),
              let to = followed(x, y, was: was, now: now.nodes) else { return CGPoint(x: x, y: y) }
        NSLog("appdyno runner: what is touched moved by %.0f,%.0f since it was read", to.x - x, to.y - y)
        return CGPoint(x: to.x, y: to.y)
    }

    /// Does the action; what its answer adds: for a touch the milliseconds it first waited for the app's animations,
    /// after which a caller told TIMEOUT or CANCELLED gets no touch, and for a key whether its field shows it and
    /// whether no field had the keyboard focus (`key`).
    func perform(_ action: Action, job: Job) throws -> [String: Any] {
        if case let .key(name, modifiers) = action {
            let (seen, unfocused) = try key(name, modifiers, job: job)
            return (seen.map { ["verified": $0] } ?? [:]).merging(unfocused ? ["noFocus": true] : [:]) { $1 }
        }
        return try touch(action, job: job).map { ["animationWaitMs": $0] } ?? [:]
    }

    private func touch(_ action: Action, job: Job) throws -> Int? {
        let touch = "the touch"
        switch action {
        case let .tap(atX, atY):
            let (waited, to) = settledPoint(atX, atY)
            try job.stillWaited(before: touch)
            // the synthesizer's tap missed on a turned screen, where XCUI's own coordinate knows the way, as it does
            // on a device lying flat whose turn nothing tells: a phone with a wide app, an iPad
            let upright = touchOrientation() == 1
            if try !upright || !EventShim.tap(to, orientation: 1) { point(to.x, to.y).tap() }
            return waited
        case let .doubleTap(atX, atY):
            let (waited, to) = settledPoint(atX, atY)
            try job.stillWaited(before: touch)
            try send(doubleTapTouches(x: to.x, y: to.y)) { point(to.x, to.y).doubleTap() }
            return waited
        case let .longPress(atX, atY, ms):
            let (waited, to) = settledPoint(atX, atY)
            try job.stillWaited(before: touch)
            try press(to.x, to.y, ms: ms)
            return waited
        case let .swipe(fromX, fromY, toX, toY, ms):
            let waited = animationsOver(fromX, fromY)
            try job.stillWaited(before: touch)
            try drag(fromX, fromY, toX, toY, ms: ms)
            return waited
        case let .gesture(pointers):
            return try perform(gesture: pointers, job: job)
        case .key:
            return nil
        }
    }

    private func perform(gesture pointers: [[Action.Sample]], job: Job) throws -> Int? {
        guard let path = pointers.first, let first = path.first, let last = path.last else {
            throw AgentError("INVALID_ARGUMENT", "pointers need a finger with samples")
        }
        let (fromX, fromY, toX, toY) = (first.x, first.y, last.x, last.y)
        if pointers.count == 1, path.count <= 2 {
            let ms = max(20, last.t - first.t)
            let waited = animationsOver(fromX, fromY)
            try job.stillWaited(before: "the touch")
            if fromX == toX, fromY == toY {
                try press(fromX, fromY, ms: ms)
            } else {
                try drag(fromX, fromY, toX, toY, ms: ms)
            }
            return waited
        }
        let plan = try gestureTimeline(pointers)
        guard EventShim.gestureAvailable else { throw Self.noSynthesizer(pointers, path) }
        // XCUI has no gesture of many fingers to fall back on: a wide app on a phone lying flat stands either way, and
        // any app on an iPad lying flat. One finger on a straight line over a tall app, as a scroll's stroke on an iPad
        // on a desk, goes as XCUI's drag, which knows the way
        guard let turn = touchOrientation() else {
            if let d = oneFingerDrag(pointers, app: appFrame.map { (w: Double($0.width), h: Double($0.height)) }) {
                let waited = animationsOver(d.from.x, d.from.y)
                try job.stillWaited(before: "the gesture")
                point(d.from.x, d.from.y).press(forDuration: d.press, thenDragTo: point(d.to.x, d.to.y),
                                                withVelocity: XCUIGestureVelocity(d.velocity),
                                                thenHoldForDuration: d.hold)
                return waited
            }
            throw AgentError(
                "UNSUPPORTED",
                "this device lies flat, so which way its screen stands is not known: stand it up"
            )
        }
        let waited = animationsOver(fromX, fromY)
        try job.stillWaited(before: "the gesture")
        let touches = plan.fingers.map { FingerTouch(path: $0, liftAt: plan.liftAt) }
        guard try EventShim.gesture(touches, orientation: turn) else {
            throw AgentError(
                "UNSUPPORTED",
                "XCTest's event synthesizer refused a gesture of \(pointers.count) fingers and \(path.count) samples"
            )
        }
        return waited
    }

    private static func noSynthesizer(_ pointers: [[Action.Sample]], _ path: [Action.Sample]) -> AgentError {
        AgentError(
            "UNSUPPORTED",
            "this XCTest has no event synthesizer for a gesture of \(pointers.count) fingers and \(path.count) samples"
        )
    }

    /// Touches sent once, with a time limit where the screen stands upright: XCUI's own (`byXCUI`) held a call for as
    /// long as the app was busy, and the host then ended the runner though the touch had landed.
    private func send(_ touches: [FingerTouch], byXCUI: () -> Void) throws {
        let upright = EventShim.inner != nil || standsUpright(device: XCUIDevice.shared.orientation.rawValue,
                                    app: appFrame.map { (w: Double($0.width), h: Double($0.height)) },
                                    pad: UIDevice.current.userInterfaceIdiom == .pad)
        try touchOnce(upright: upright, synthesized: { try EventShim.gesture(touches, orientation: 1) }, byXCUI: byXCUI)
    }

    private func press(_ x: Double, _ y: Double, ms: Double) throws {
        try send([pressTouch(x: x, y: y, ms: ms)]) { point(x, y).press(forDuration: ms / 1000) }
    }

    private func drag(_ fromX: Double, _ fromY: Double, _ toX: Double, _ toY: Double, ms: Double) throws {
        try send([dragTouch(from: (x: fromX, y: fromY), to: (x: toX, y: toY), ms: ms)]) {
            let distance = hypot(toX - fromX, toY - fromY)
            let velocity = XCUIGestureVelocity(max(1, distance / max(0.02, ms / 1000)))
            point(fromX, fromY).press(forDuration: 0.05, thenDragTo: point(toX, toY), withVelocity: velocity,
                                      thenHoldForDuration: 0)
        }
    }

    /// A key of a hardware keyboard, by XCTest's words for it.
    private static let keyboard: [String: XCUIKeyboardKey] = [
        "escape": .escape, "space": .space, "enter": .enter, "delete": .delete, "tab": .tab,
        "arrowUp": .upArrow, "arrowDown": .downArrow, "arrowLeft": .leftArrow, "arrowRight": .rightArrow
    ]

    private static let held: [String: XCUIElement.KeyModifierFlags] = [
        "command": .command, "control": .control, "option": .option, "shift": .shift
    ]

    /// A key by XCTest's keyboard. Its first key to an app that just started comes without its modifiers, and its next
    /// ones keep them (live: command+a selected nothing, shift+arrow moved the cursor alone): a key no app takes goes
    /// first, once for each process. On a hosted Mac the key after it still came so, which `pressSeen` reads back.
    func typeKey(_ key: String, _ flags: XCUIElement.KeyModifierFlags, in app: XCUIApplication) {
        let pid = app.responds(to: NSSelectorFromString("processID")) ? app.value(forKey: "processID") as? Int : nil
        if !flags.isEmpty, pid == nil || pid != keyedPid {
            NSLog("appdyno runner: a first key to pid %d before one with a modifier", pid ?? -1)
            app.typeKey(XCUIKeyboardKey.F19.rawValue, modifierFlags: [])
        }
        app.typeKey(key, modifierFlags: flags)
        keyedPid = pid
    }

    /**
     * A key of the keyboard, read back on a simulator (`readsKeys`) from the field with the focus where what it does
     * can be (`pressSeen`): true once the field shows it, false where it shows nothing of it or shows it otherwise, nil
     * where that cannot be read. A plain letter or digit into a field goes as typed text, which the keyboard does not
     * capitalize: its shift stays on for a while after text typed into an empty field, and a hardware key then came as
     * a capital ("acX" of x). With it, whether no field had the keyboard focus as it went. A button of the device's own
     * is pressed as it is.
     */
    private func key(_ name: String, _ modifiers: [String], job: Job) throws -> (seen: Bool?, unfocused: Bool) {
        // XCTest's delete does nothing with a modifier held, and typed as text it deletes one character whatever is
        // held (live: option+delete left the word, or took a letter of it)
        if name == "delete", !modifiers.isEmpty {
            throw AgentError(
                "UNSUPPORTED",
                "XCTest sends no delete with \(modifiers.joined(separator: "+")) held",
                hint: "select what to delete first (shift+option+arrow_left takes a word, shift+command+arrow_left "
                    + "the line), then press delete"
            )
        }
        guard Device.keyboard[name] != nil || name.count == 1 else {
            try press(name)
            return (nil, false)
        }
        let app = front().0
        guard Device.readsKeys else {
            try send(name, Set(modifiers), in: app, job: job)
            return (nil, false)
        }
        // the first read is the one before the key
        var focused: Bool?
        let pressed = try pressSeen(name, Set(modifiers), waitS: Device.echoWaitS, PressProbe(
            send: { key, held in try self.send(key, held, in: app, job: job) },
            read: {
                let (field, state) = self.keyState(app)
                focused = focused ?? field
                return state
            },
            clock: { Date().timeIntervalSince1970 }, pause: { Thread.sleep(forTimeInterval: $0) },
            over: { job.over }))
        if pressed.seen == false || pressed.sent > 1 {
            NSLog("appdyno runner: %@ went %d times, and its field %@", (modifiers + [name]).joined(separator: "+"),
                  pressed.sent, pressed.seen == true ? "shows it" : "does not show it")
        }
        return (pressed.seen, focused == false)
    }

    /// Whether keys are read back (`key`): on a simulator. shortcut: a phone's go as before, unread, as no run on a
    /// phone has proven the read-back there; read them back once one has.
    #if targetEnvironment(simulator)
    static let readsKeys = true
    #else
    static let readsKeys = false
    #endif

    /// One key: a plain letter or digit as typed text where keys are read back and a field has the focus, Enter, delete
    /// and tab by XCTest's synthesizer, any other by its keyboard. None goes to a caller that left during a look at the
    /// focus, which a busy app holds for long: told that it is over, it may press again.
    private func send(_ name: String, _ modifiers: Set<String>, in app: XCUIApplication, job: Job) throws {
        let flags = modifiers.reduce(into: XCUIElement.KeyModifierFlags()) { $0.formUnion(Device.held[$1] ?? []) }
        let typed = Device.readsKeys && flags.isEmpty && name.count == 1 && focusedField(app) != nil
        try job.stillWaited(before: "the key")
        if typed, try EventShim.type(name, orientation: Device.keysOrientation()) { return }
        if !flags.isEmpty || name.count == 1
            || ["escape", "space", "arrowUp", "arrowDown", "arrowLeft", "arrowRight"].contains(name) {
            typeKey(Device.keyboard[name]?.rawValue ?? name, flags, in: app)
            return
        }
        if name == "enter" {
            // synthesized: XCUI's typing refuses when no element reports the focus
            if try !EventShim.type("\n", orientation: Device.keysOrientation()) { try typeFocused("\n", app) }
            return
        }
        // nothing takes delete or tab with no field focused and no keyboard up (a hidden code field has the keyboard)
        guard holdsWithin(Device.focusAgainS, FocusProbe(
            holds: { self.focusedField(app) != nil || app.keyboards.firstMatch.exists }, tap: {},
            clock: { Date().timeIntervalSince1970 }, pause: { Thread.sleep(forTimeInterval: $0) },
            over: { job.over })) else { throw Device.noFocus }
        try job.stillWaited(before: "the key")
        let text = name == "tab" ? "\t" : XCUIKeyboardKey.delete.rawValue
        if try !EventShim.type(text, orientation: Device.keysOrientation()) { try typeFocused(text, app) }
    }

    private static let noFocus = AgentError("NO_FOCUS", "no field has the focus and no keyboard is up",
                                            hint: "tap the field first")

    /// XCUI's typing, where the synthesizer takes no text: with no element focused it fails the runner's own test,
    /// which ends it (live: `delete` on a screen with no field).
    private func typeFocused(_ text: String, _ app: XCUIApplication) throws {
        guard focusedField(app) != nil else { throw Device.noFocus }
        app.typeText(text)
    }

    /// A key that is a button of the device's own.
    private func press(_ name: String) throws {
        switch name {
        case "home": XCUIDevice.shared.press(.home)
        case "volumeUp", "volumeDown":
            #if targetEnvironment(simulator)
            throw AgentError("UNSUPPORTED", "a simulator has no \(name) button: XCTest offers it on a phone only")
            #else
            XCUIDevice.shared.press(name == "volumeUp" ? .volumeUp : .volumeDown)
            #endif
        case "mute":
            guard XCUIDevice.shared.hasHardwareButton(.action) else {
                throw AgentError("UNSUPPORTED",
                                 "this iPhone has a mute switch, not an Action button: only a hand moves it")
            }
            XCUIDevice.shared.press(.action)
        case "siri":
            throw AgentError("UNSUPPORTED", "Siri is the side button held, which XCTest cannot press on a phone",
                             hint: "appdyno mirror presses it")
        case "lock", "power":
            let press = NSSelectorFromString("pressLockButton")
            guard XCUIDevice.shared.responds(to: press) else {
                throw AgentError("UNSUPPORTED", "this XCTest cannot press the lock button (it has no pressLockButton)")
            }
            _ = XCUIDevice.shared.perform(press)
        default: throw AgentError("UNSUPPORTED", "no \(name) key on iOS", hint: "tap the screen's own back control")
        }
    }
}

extension Device {
    /// What the lock screen shows, in any language.
    static let lockScreenMark = "lockscreen-date-view"

    /// The saved passcode on the lock screen's own keypad (`passcode.type`): the home screen app alone in front with
    /// its lock screen, read from one snapshot; each key then pressed at its place by the event synthesizer, which
    /// writes no label of it in what xcodebuild keeps, the home screen app asked again before each key and the keypad
    /// read again before the last, which confirms a passcode of the length the phone asks for. No `keys`: only the
    /// check, and whether the keypad is up.
    func typePasscode(_ keys: String?, job: Job) throws -> [String: Any] {
        guard EventShim.available else {
            throw AgentError("UNSUPPORTED", "this XCTest has no event synthesizer, and a key pressed otherwise is "
                + "written by its label in what xcodebuild keeps")
        }
        let pad = try lockScreenPad()
        guard let keys else { return ["entry": keypadShown(pad)] }
        guard let taps = passcodeTaps(keys, on: pad) else {
            throw AgentError("DEVICE_LOCKED", "the lock screen's keypad has no key for each character of the passcode")
        }
        for (index, key) in taps.enumerated() {
            try job.stillWaited(before: "a key")
            if index == taps.count - 1, try lockScreenPad() != pad { return ["confirmed": false] }
            guard front().1 == Device.springboardId else {
                throw AgentError("DEVICE_LOCKED", "the lock screen is no longer in front")
            }
            guard try EventShim.tap(CGPoint(x: key.x, y: key.y), orientation: 1) else {
                throw AgentError("INTERNAL", "the event synthesizer refused a key")
            }
        }
        return ["confirmed": true]
    }

    /// The keypad's keys of the lock screen, none while it is not up: the home screen app alone in front, by XCTest's
    /// word, showing its lock screen's mark or that keypad.
    private func lockScreenPad() throws -> [PadKey] {
        guard front().1 == Device.springboardId, let snap = KeyedSnapshot.of(springboard) else {
            throw AgentError("DEVICE_LOCKED", "the lock screen is not in front")
        }
        var keys: [PadKey] = []
        var marked = false
        var queue = [snap]
        while let node = queue.popLast() {
            if node.identifier == Device.lockScreenMark { marked = true }
            if node.elementType == .button, node.isEnabled, keypadDigit(node.label) != nil {
                keys.append(PadKey(label: node.label, x: node.frame.midX, y: node.frame.midY))
            }
            queue.append(contentsOf: node.children)
        }
        guard marked || keypadShown(keys) else {
            throw AgentError("DEVICE_LOCKED", "the home screen app is in front, and its lock screen is not")
        }
        return keys.sorted { ($0.y, $0.x) < ($1.y, $1.x) }
    }
}
