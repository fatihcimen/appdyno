import UIKit
import XCTest

/// The device side of every method, on top of public XCUI API. Coordinates are points.
@MainActor final class Device {
    static let springboardId = "com.apple.springboard"
    let springboard = XCUIApplication(bundleIdentifier: Device.springboardId)
    private(set) var target: XCUIApplication?
    private(set) var targetId: String?
    /// Recent captures by layout digest: what `before` names (compare and hit test).
    var recent: [(hash: String, nodes: [Node])] = []
    /// What XCUI said of the copies of each control lately asked of, by `copiesId` (each hittability check costs a
    /// query).
    var unreachable: [(id: String, verdict: CopiesVerdict)] = []
    var questions = CopiesQuestions(limitMs: Int(copiesGroupS * 1000))
    /// What is known of the screen to keep moving by itself, and when the last action began.
    var cycling = Cycling()
    var actedAt = 0
    /// What moves after the action being settled, no action of ours set moving; and a read of its settle was the one
    /// before it only as what moved is known to cycle.
    var byItself = false
    var cycled = false
    /// The process XCTest's keyboard last sent a key to (`key`).
    var keyedPid: Int?
    /// The frame of the system alert in the last read, if one was over the app.
    var alertFrame: CGRect?
    /// The app's frame in the last read: wider than tall where its interface stands turned.
    var appFrame: CGRect?
    /// What of the last read XCTest told elsewhere than it is drawn.
    var elsewhere = ToldElsewhere()
    let settler = Settler(clock: { Int(Date().timeIntervalSince1970 * 1000) },
                          sleep: { Thread.sleep(forTimeInterval: Double($0) / 1000) })
    /// The longest a touch waits for the app's animations (UIKit's sheet comes up in about 0.5 s; an
    /// animation that never ends costs this once per touch).
    static let animationWaitS = 1.0
    /// How long typed text has to show in its field before it counts as not gone in.
    static let echoWaitS = 1.5
    /// How long a field may read as without the focus before a delete or a tab is refused for it.
    static let focusAgainS = 1.0
    /// The most a read-back waits on a field whose text keeps changing: a loaded Mac's app took keys in for seconds
    /// after they went, and a field that changes by itself would hold it to the request's deadline.
    static let echoMostS = 10.0
    /// After this much of a read, no other group of a control's copies is asked of XCUI: each query walks the app's
    /// whole tree, 0.1 to 0.4 s on a real app's home grid.
    static let copiesAskS = 0.5
    /// The most one group's queries take before they are left unasked: a read's own deadline is 15 s.
    static let copiesGroupS = 3.0

    /// XCTest answers a system alert over an app by itself before an XCUI touch, key or typing in that app, by its
    /// cancel button, else its last default one (iOS 27.2: the location prompt's "Don't Allow", the notifications
    /// one's "Allow"). Every app the runner names, or XCTest gives it, is told it handles none, as only answer_alert
    /// answers one; false where this XCTest has no such switch, and then no input goes (`RunnerTests.handle`).
    static let leavesAlerts: Bool = {
        let read = NSSelectorFromString("doesNotHandleUIInterruptions")
        guard let method = class_getInstanceMethod(XCUIApplication.self, read) else { return false }
        let yes: @convention(block) (AnyObject) -> Bool = { _ in true }
        method_setImplementation(method, imp_implementationWithBlock(yes))
        return true
    }()

    /// The protected resources by the names `app grant` and `revoke` take: a reset is all iOS offers.
    static let resources: [String: XCUIProtectedResource] = [
        "contacts": .contacts, "calendar": .calendar, "reminders": .reminders, "photos": .photos,
        "microphone": .microphone, "camera": .camera, "media-library": .mediaLibrary, "homekit": .homeKit,
        "focus": .focus, "local-network": .localNetwork, "bluetooth": .bluetooth,
        "keyboard-network": .keyboardNetwork, "location": .location, "health": .health, "tracking": .userTracking
    ]

    /// The app asks again, as if it never had; one that runs may be ended by it.
    func resetPermission(_ pkg: String, _ service: String) throws {
        guard let resource = Device.resources[service] else {
            throw AgentError(
                "INVALID_ARGUMENT",
                "a permission iOS resets: \(Device.resources.keys.sorted().joined(separator: ", ")), not \(service)"
            )
        }
        XCUIApplication(bundleIdentifier: pkg).resetAuthorizationStatus(for: resource)
    }

    func setTarget(_ id: String) {
        Device.unanswered.remove(id)
        targetId = id
        target = XCUIApplication(bundleIdentifier: id)
    }

    /// Whether the app under test is the one in front.
    var targetInFront: Bool { target?.state == .runningForeground }

    /// The app on screen: the target when it is in front, else the app iOS has there, else the home screen. Read in
    /// place of another app in front, the home screen app is only that app's card in the switcher.
    func front() -> (XCUIApplication, String) {
        if let target, let targetId, target.state == .runningForeground { return (target, targetId) }
        return inFront() ?? (springboard, Device.springboardId)
    }

    /// The app in front by XCTest's private list, as public XCUI tells only of an app it is named; with an alert the
    /// home screen app may come along, and the app under it is what is read. With iOS's accessibility service gone
    /// XCTest fails the list, which ended this test and so the runner: none is in front then, and the read says why.
    func inFront() -> (XCUIApplication, String)? {
        guard let client = KeyedSnapshot.ask(XCUIDevice.shared, "accessibilityInterface"),
              let listed = IssueTrap.answer({ KeyedSnapshot.ask(client, "activeForegroundApplications") }),
              let apps = listed as? [XCUIApplication]
        else { return nil }
        let ids = apps.map(Device.bundleId)
        switch appInFront(ids, home: Device.springboardId) {
        case .home: return nil
        case let .listed(at): return ids[at].map { (apps[at], $0) }
        case .untold: return inFrontOfRunning()
        }
    }

    /// The app in front by XCTest's state of each that runs: 11 to 22 ms on an iPhone Duo.
    private func inFrontOfRunning() -> (XCUIApplication, String)? {
        let running = KeyedSnapshot.running().map { (app: $0, id: Device.bundleId($0)) }
        return appInFront(ofRunning: running.map { ($0.id, $0.app.state == .runningForeground) },
                          home: Device.springboardId)
            .flatMap { at in running[at].id.map { (running[at].app, $0) } }
    }

    static func bundleId(_ app: XCUIApplication) -> String? { KeyedSnapshot.ask(app, "bundleID") as? String }
}
