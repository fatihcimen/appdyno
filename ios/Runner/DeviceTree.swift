import UIKit
import XCTest

extension Device {
    /// What the home screen app draws over the app in front, and no read of that app has: a system alert or sheet (a
    /// call's prompt for a link the app opened may come as either; a simulator has no phone to show it), Control Center
    /// (its module grid) and the power-off screen (its slider), by the identifiers iOS 27 gives them.
    static let overTheApp = NSPredicate(format: "elementType IN %@ OR identifier IN %@",
                                        Device.aloneOverTheApp.map(\.rawValue), Device.overTheAppIds)
    private static let overTheAppIds = ["cc-root-folder-view", "actionSlider"]

    /// What of the home screen app over the app is read as itself, with the touches in its frame: all else it shows is
    /// read whole.
    static let aloneOverTheApp: [XCUIElement.ElementType] = [.alert, .sheet]

    /// Whether the home screen app's read holds what `overTheApp` finds.
    static func overAnApp(_ snap: XCUIElementSnapshot) -> Bool {
        aloneOverTheApp.contains(snap.elementType) || overTheAppIds.contains(snap.identifier)
            || snap.children.contains(where: overAnApp)
    }

    struct Capture {
        var windows: [[String: Any]]
        var nodes: [Node]
        var truncated: Bool
        var busy: Bool
        /// When it was read, in ms.
        var at = Int(Date().timeIntervalSince1970 * 1000)
        /// How long the look at the app took.
        var lookMs = 0
        /// The app's elements as XCTest read them, each where its node stands in `nodes`; what the home screen app
        /// shows over them comes after these and is left out.
        var read: [XCUIElementSnapshot] = []
        var hash: String { layoutHash(nodes) }
    }

    /// How long a read waits for XCTest to take an app iOS has in front for running.
    static let startingWaitS = 1.0
    /// How often a read asks again of an app just started that cannot answer yet, and for how long: a start timed by
    /// its first read is timed within this without XCTest's own wait.
    static let startingAskMs = 20
    static let startingReadS = 5.0
    /// The apps whose private read gave nothing for all of `startingReadS`.
    static var unanswered = Set<String>()

    /// What `look` gave, and how long it took in ms.
    private func timed<T>(_ look: () throws -> T) rethrows -> (T, Int) {
        let start = Date()
        return (try look(), Int(Date().timeIntervalSince(start) * 1000))
    }

    /// The snapshot of `app`, whose id is `id`. A process just started is in iOS's list of apps in front some 300 ms
    /// before XCTest takes it for running, and the list's object of it stays not running: XCTest's own object for the
    /// id is waited for then, up to `startingWaitS` and no longer than the job.
    private func snapshot(of app: XCUIApplication, id: String, job: Job?, front: Bool) throws -> XCUIElementSnapshot {
        if let snap = KeyedSnapshot.of(app) ?? (front ? startingSnapshot(app, id, job: job) : nil) { return snap }
        do { return try app.snapshot() } catch {
            let own = application(id)
            let end = Date().addingTimeInterval(Device.startingWaitS)
            // XCTest's wait runs the main run loop, where the news of the process comes; a sleep would hold it out
            while job?.over != true, Date() < end, !own.wait(for: .runningForeground, timeout: 0.1) {}
            guard own.state != .notRunning, let again = try? KeyedSnapshot.of(own) ?? own.snapshot() else {
                throw screenUnread(error.localizedDescription)
            }
            return again
        }
    }

    /// The private read of an object XCTest made for an app just started gives nothing, and its public read finds the
    /// process first: on an iPhone 13 Pro Max that held a start's first read 1.15 s against 0.15 s, on half of the
    /// launches, where the app could not answer yet. iOS's list of apps in front names the process once it is there:
    /// its private read is asked again every `startingAskMs` until the app answers, up to `startingReadS` and no
    /// longer than the job, and only then is the public read taken. An app that did not answer so in all that time is
    /// not waited for again until it is named the target again.
    private func startingSnapshot(_ app: XCUIApplication, _ id: String, job: Job?) -> XCUIElementSnapshot? {
        guard KeyedSnapshot.available, !Device.unanswered.contains(id) else { return nil }
        // the run loop, not a sleep: XCTest's news of the process comes there
        let asking = Asking(clock: { Int(Date().timeIntervalSince1970 * 1000) },
                            sleep: { RunLoop.current.run(until: Date().addingTimeInterval(Double($0) / 1000)) })
        let snap = asking.first(withinMs: Int(Device.startingReadS * 1000), everyMs: Device.startingAskMs,
                                stop: { job?.over == true },
                                ask: {
                                    KeyedSnapshot.of(app)
                                        ?? inFront().flatMap { listed, listedId in
                                            listedId == id ? KeyedSnapshot.of(listed) : nil
                                        }
                                })
        if snap == nil, job?.over != true { Device.unanswered.insert(id) }
        return snap
    }

    private func application(_ id: String) -> XCUIApplication {
        id == Device.springboardId ? springboard : XCUIApplication(bundleIdentifier: id)
    }

    /// An element of a snapshot, where its parent stands among them and how deep it is.
    private struct Pending {
        let snap: XCUIElementSnapshot
        let parent: Int
        let depth: Int
    }

    /// All that `root` holds, level by level, and whether `maxDepth` or the job's end left some of it out. Of the home
    /// screen app's windows those of the `inner` display alone, where one is given: the cover has its own.
    private func levels(_ root: XCUIElementSnapshot, maxDepth: Int, inner: InnerDisplay?,
                        job: Job?) -> (all: [Pending], cut: Bool) {
        var queue = [Pending(snap: root, parent: -1, depth: 0)]
        var head = 0, cut = false
        while head < queue.count {
            let pending = queue[head], index = head
            head += 1
            if job?.over == true { return (queue, true) }
            if pending.depth + 1 >= maxDepth { cut = cut || !pending.snap.children.isEmpty; continue }
            for c in pending.snap.children {
                if pending.snap.elementType == .application, let inner, let display = Device.said(c, "displayID"),
                   display != Int(inner.id) { continue }
                queue.append(Pending(snap: c, parent: index, depth: pending.depth + 1))
            }
        }
        return (queue, cut)
    }

    /// The app in front, or `pkg`'s whichever is in front: that read alone, with no alert of the home screen app's.
    func capture(maxDepth: Int = 128, maxNodes: Int = 5000, job: Job? = nil, pkg: String? = nil) throws -> Capture {
        let (app, id) = pkg.map { (application($0), $0) } ?? front()
        var windows: [[String: Any]] = []
        var nodes: [Node] = []
        var read: [XCUIElementSnapshot] = []
        var (truncated, busy) = (false, false)
        var screen = CGRect.zero
        var elsewhere = ToldElsewhere()
        func add(_ root: XCUIElementSnapshot, window: Int, inner: InnerDisplay?,
                 frame: (XCUIElementSnapshot) -> CGRect) {
            let (all, cut) = levels(root, maxDepth: maxDepth, inner: inner, job: job)
            let room = maxNodes - nodes.count
            truncated = truncated || cut || all.count > room
            let frames = elsewhere.drawn(all.map { frame($0.snap) }, parents: all.map(\.parent),
                                         isWebView: all.map { $0.snap.elementType == .webView })
            let taken = all.count > room
                ? kept(parents: all.map(\.parent), shown: frames.map { Device.shows($0, on: screen) }, limit: room)
                : Array(all.indices)
            // where each one taken stands among the read's
            var places: [Int: Int] = [:]
            let misplaced = Device.misplaced(all, inner: inner)
            for index in taken {
                let snap = all[index].snap
                var node = Device.node(snap, frame: frames[index], parent: places[all[index].parent] ?? -1,
                                       window: window, screen: screen)
                if misplaced.contains(index) { node.flags &= ~Flag.visible }
                if snap.elementType == .activityIndicator, node.flags & Flag.visible != 0 { busy = true }
                places[index] = nodes.count
                nodes.append(node)
                if window == 0 { read.append(snap) }
            }
        }
        let (snap, lookMs) = try timed { try snapshot(of: app, id: id, job: job, front: pkg == nil) }
        // the app's frame, not UIScreen's: a runner without a launch screen is told 320 x 480 on a bigger one. The home
        // screen app read in place of an app it shows something over: asking that app how it stands held a read 15 s
        // once it had gone behind the home screen
        let home = id == Device.springboardId, inner = Device.innerDisplay(of: app, read: snap)
        let frame = appFrames(snap, home: home, inner: inner)
        screen = frame(snap)
        windows.append(["type": 1, "pkg": id, "layer": 0, "b": box(screen), "active": true, "focused": true])
        add(snap, window: 0, inner: home ? inner : nil, frame: frame)
        // `exists` answers at once; a snapshot of a missing element waits for it to appear
        let overQuery = springboard.descendants(matching: .any).matching(Device.overTheApp).firstMatch
        // a read for another's look leaves the alert a touch goes to, the app's shape and what is told elsewhere as the
        // last had them
        if pkg == nil { (alertFrame, appFrame, self.elsewhere, EventShim.inner) = (nil, screen, elsewhere, inner) }
        // by its id: the home screen app as the target is another object, and its alert was read a second time
        if pkg == nil, id != Device.springboardId, overQuery.exists, let over = try? overQuery.snapshot() {
            // a system alert (permission, notification prompt) or sheet alone; Control Center or the power-off screen
            // as all the home screen app shows, as their power and emergency controls lie outside what the query finds
            let alert = Device.aloneOverTheApp.contains(over.elementType)
            if let shown = alert ? over : try? KeyedSnapshot.of(springboard) ?? springboard.snapshot() {
                let frame = springboardFrames(shown, root: screen, last: screen, inner: inner)
                alertFrame = frame(shown)
                windows.append(["type": 3, "pkg": Device.springboardId, "layer": 1, "b": box(frame(shown)),
                                "active": false, "focused": false])
                add(shown, window: 1, inner: inner, frame: frame)
            }
        }
        Device.hideBars(&nodes, on: screen)
        return Capture(windows: windows, nodes: nodes, truncated: truncated, busy: busy, lookMs: lookMs, read: read)
    }

    /// Where each element of the app in front, `read`, is drawn; `home`: it is the home screen app.
    private func appFrames(_ read: XCUIElementSnapshot, home: Bool, inner: InnerDisplay?)
        -> (XCUIElementSnapshot) -> CGRect {
        let told = home && (inner != nil || Device.overAnApp(read))
            ? springboardFrames(read, root: read.frame, last: appFrame, inner: inner) : { $0.frame }
        let screen = home ? inner.map { CGRect(origin: .zero, size: $0.size) } ?? told(read)
            : standing(read.frame, window: read.children.first?.frame)
        return { $0.elementType == .application ? screen : told($0) }
    }

    /// A scroll view's bars are no control: shown only while it scrolls, they would name the screen's nameless controls
    /// differently than the app's own elements do.
    private static func hideBars(_ nodes: inout [Node], on screen: CGRect) {
        for index in scrollIndicators(nodes) { nodes[index].flags &= ~Flag.visible }
        for index in containerBars(nodes, screenW: Int(screen.width), screenH: Int(screen.height)) {
            nodes[index].flags &= ~Flag.visible
        }
    }

    /// Those of the home screen that have no place on the `inner` display: a touch there would open another.
    private static func misplaced(_ all: [Pending], inner: InnerDisplay?) -> Set<Int> {
        inner?.misplaced(all.map(\.snap.frame), parents: all.map(\.parent),
                         isIcon: all.map { $0.snap.elementType == .icon }) ?? []
    }

    /// Where each element of the home screen app's `read` is on a device turned to landscape: its windows stand
    /// upright under an app in landscape, on an iPhone and an iPad alike, and a frame of theirs had an alert's buttons
    /// where they are not, or off the screen (`turnsHomeScreen`, by the `root` of the read they are in and the app's
    /// shape in the `last` read). The home screen app's own root stands as XCTest last saw it, upright or turned.
    /// On a foldable's inner display the app's own turn there says it.
    private func springboardFrames(_ read: XCUIElementSnapshot, root: CGRect, last: CGRect?, inner: InnerDisplay?)
        -> (XCUIElementSnapshot) -> CGRect {
        if let inner { return { inner.drawn($0.frame) } }
        let device = XCUIDevice.shared.orientation.rawValue
        // the window of what is over the app: the home screen app has others, some of them sized in pixels
        guard device == 3 || device == 4,
              let window = read.elementType == .application
                  ? read.children.first(where: { $0.elementType == .window && Device.overAnApp($0) })?.frame
                  : (try? springboard.windows.containing(Device.overTheApp).firstMatch.snapshot())?.frame,
              turnsHomeScreen(window: window, device: device, root: root, last: last)
        else { return { $0.frame } }
        return { snap in
            snap.elementType == .application && snap.frame.width > snap.frame.height
                ? snap.frame : turnedFrame(snap.frame, window: window, device: device)
        }
    }

    /// The frame of an element read by itself, as the last whole read has it.
    func drawn(_ snap: XCUIElementSnapshot) -> CGRect { elsewhere.drawn(snap.frame) }

    func remember(_ c: Capture) {
        let h = c.hash
        recent.removeAll { $0.hash == h }
        recent.append((h, c.nodes))
        if recent.count > 8 { recent.removeFirst() }
    }

    func treeJSON(_ c: Capture, elapsedMs: Int) -> [String: Any] {
        treeWire(windows: c.windows, nodes: c.nodes, truncated: c.truncated, elapsedMs: elapsedMs, hash: c.hash)
    }
}

/**
 * An app's snapshot asking XCTest only for what `Device.node` reads, by private XCTest API: Settings' 167 elements took
 * the runner 45-47 ms against 59-60 with all of XCTest's attributes, the same tree, on a simulator. Each part is looked
 * up once and checked; where this XCTest lacks one, or a request fails, the public snapshot is taken.
 */
@MainActor enum KeyedSnapshot {
    /// What `Device.node` reads of a snapshot: a key it reads and this list lacks comes back empty.
    private static let keys = ["identifier", "frame", "value", "label", "elementType", "enabled", "selected",
                               "placeholderValue", "hasFocus", "hasKeyboardFocus"]
    private typealias AttributesOf = @convention(c) (AnyClass, Selector, NSArray, Bool) -> AnyObject?
    private typealias Request = @convention(c) (AnyObject, Selector, AnyObject, NSArray, NSDictionary,
                                                AutoreleasingUnsafeMutablePointer<NSError?>?) -> AnyObject?
    private static let selRequest = NSSelectorFromString("requestSnapshotForElement:attributes:parameters:error:")

    static func ask(_ object: AnyObject, _ name: String) -> AnyObject? {
        let sel = NSSelectorFromString(name)
        return object.responds(to: sel) ? object.perform(sel)?.takeUnretainedValue() : nil
    }

    private struct Parts {
        let client: AnyObject
        let request: Request
        let attributes: NSArray
        let parameters: NSDictionary
    }

    /// The accessibility client, its request, the attributes' own names and the parameters; nil where any is missing.
    private static let parts: Parts? = {
        guard let snapshotClass: AnyClass = NSClassFromString("XCElementSnapshot"),
              let client = ask(XCUIDevice.shared, "accessibilityInterface"),
              let map = class_getClassMethod(snapshotClass,
                                             NSSelectorFromString("axAttributesForElementSnapshotKeyPaths:isMacOS:")),
              let request = class_getInstanceMethod(object_getClass(client), selRequest),
              let parameters = ask(client, "defaultParameters") as? NSDictionary
        else {
            NSLog("appdyno runner: snapshots ask XCTest for all it reads")
            return nil
        }
        let mapped = unsafeBitCast(method_getImplementation(map), to: AttributesOf.self)(
            snapshotClass, method_getName(map), keys as NSArray, false)
        // an NSSet in Xcode 27.1, which the request refuses
        guard let attributes = (mapped as? NSArray) ?? ((mapped as? NSSet)?.allObjects as NSArray?) else { return nil }
        NSLog("appdyno runner: snapshots ask XCTest for %d attributes", attributes.count)
        return Parts(client: client, request: unsafeBitCast(method_getImplementation(request), to: Request.self),
                     attributes: attributes, parameters: parameters)
    }()

    /// XCTest's own name for an attribute no snapshot carries; nil where it has none.
    private static func named(_ symbol: String) -> AnyObject? {
        // RTLD_DEFAULT
        guard let found = dlsym(UnsafeMutableRawPointer(bitPattern: -2), symbol),
              let name = found.load(as: UnsafeRawPointer?.self)
        else { return nil }
        return Unmanaged<AnyObject>.fromOpaque(name).takeUnretainedValue()
    }

    private static let selectedTextRange = named("XC_kAXXCAttributeSelectedTextRange")
    private static let runningApplications = named("XC_kAXXCAttributeRunningApplications")

    private typealias Attributes = @convention(c) (AnyObject, Selector, AnyObject, NSArray,
                                                   AutoreleasingUnsafeMutablePointer<NSError?>?) -> AnyObject?
    private static let selAttributes = NSSelectorFromString("attributesForElement:attributes:error:")

    /// An attribute of an accessibility element, by private XCTest API; nil where this XCTest cannot tell.
    private static func attribute(_ name: AnyObject?, of element: AnyObject?, asking client: AnyObject) -> Any? {
        guard let name, let element, let method = class_getInstanceMethod(object_getClass(client), selAttributes)
        else { return nil }
        var error: NSError?
        let got = unsafeBitCast(method_getImplementation(method), to: Attributes.self)(
            client, selAttributes, element, [name] as NSArray, &error)
        return (got as? NSDictionary)?[name]
    }

    /// The selection of a text element in UTF-16 offsets, the cursor where it is empty (it reads "{2, 0}"); nil where
    /// this XCTest cannot tell.
    static func selection(of snap: XCUIElementSnapshot) -> Range<Int>? {
        guard let client = ask(XCUIDevice.shared, "accessibilityInterface"),
              let said = attribute(selectedTextRange, of: ask(snap as AnyObject, "accessibilityElement"),
                                   asking: client) as? String
        else { return nil }
        return Range(NSRangeFromString(said))
    }

    private typealias OfProcess = @convention(c) (AnyObject, Selector, Int32) -> AnyObject?
    private static let selOfProcess = NSSelectorFromString("monitoredApplicationWithProcessIdentifier:")
    private static let selProcess = NSSelectorFromString("processIdentifier")

    /// The apps that run, in front or not, as iOS lists them; none where this XCTest cannot tell.
    static func running() -> [XCUIApplication] {
        guard let client = ask(XCUIDevice.shared, "accessibilityInterface"),
              let elements = attribute(runningApplications, of: ask(client, "systemApplication"),
                                       asking: client) as? [AnyObject]
        else { return [] }
        return elements.compactMap(app(of:))
    }

    /// The app whose process has an accessibility element; nil where this XCTest cannot tell.
    static func app(of element: AnyObject) -> XCUIApplication? {
        guard let client = ask(XCUIDevice.shared, "accessibilityInterface"),
              let tracker = ask(client, "applicationProcessTracker"),
              let method = class_getInstanceMethod(object_getClass(tracker), selOfProcess),
              element.responds(to: selProcess),
              let pid = (element as? NSObject)?.value(forKey: "processIdentifier") as? Int32
        else { return nil }
        return unsafeBitCast(method_getImplementation(method), to: OfProcess.self)(tracker, selOfProcess, pid)
            as? XCUIApplication
    }

    /// Whether this XCTest has what a private snapshot asks with.
    static var available: Bool { parts != nil }

    static func of(_ app: XCUIApplication) -> XCUIElementSnapshot? {
        guard let p = parts, let process = ask(app, "currentProcess"),
              let element = ask(process, "accessibilityElement")
        else { return nil }
        // an error comes back autoreleased: a plain pointer to it made Swift release it a second time
        var error: NSError?
        guard let result = p.request(p.client, selRequest, element, p.attributes, p.parameters, &error) else {
            return nil
        }
        return ask(result, "rootElementSnapshot") as? XCUIElementSnapshot
    }
}
