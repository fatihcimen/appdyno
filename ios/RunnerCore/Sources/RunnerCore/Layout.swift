import CoreGraphics
import Foundation

/// One captured element, the runner's own copy (wire names: c, id, t, d, h, b, f).
public struct Node: Equatable {
    public var parent: Int
    public var window: Int
    public var type: String
    public var id: String?
    public var text: String?
    public var label: String?
    public var hint: String?
    public var left: Int, top: Int, right: Int, bottom: Int
    public var flags: Int

    public init(parent: Int, window: Int, type: String, id: String? = nil, text: String? = nil, label: String? = nil,
                hint: String? = nil, left: Int, top: Int, right: Int, bottom: Int, flags: Int) {
        self.parent = parent; self.window = window; self.type = type; self.id = id; self.text = text
        self.label = label; self.hint = hint; self.left = left; self.top = top; self.right = right
        self.bottom = bottom; self.flags = flags
    }
}

public extension Node {
    var box: [Int] { [left, top, right, bottom] }
}

/// A frame as a tree gives it: [left, top, right, bottom], whole numbers; nothing finite to say is no box.
public func box(_ rect: CGRect) -> [Int] {
    let edges = [rect.minX, rect.minY, rect.maxX, rect.maxY]
    // a null frame's origin is infinite and an infinite frame's edges are past any Int: either would end the runner
    guard edges.allSatisfy({ $0.isFinite && abs($0) < 1e9 }) else { return [0, 0, 0, 0] }
    return edges.map { Int($0.rounded()) }
}

/// Node flags, as the protocol numbers them.
public enum Flag {
    public static let visible = 1, clickable = 2, focusable = 4, focused = 8, enabled = 16, checked = 32,
        selected = 64, editable = 128, scrollable = 256, password = 512, checkable = 1024, longClickable = 2048
}

func shown(_ node: Node) -> Bool {
    node.flags & Flag.visible != 0 && node.right > node.left && node.bottom > node.top
}
func interactive(_ node: Node) -> Bool {
    node.flags & (Flag.clickable | Flag.editable | Flag.checkable | Flag.scrollable) != 0
}

/// The layout digest: type, id and box of every shown node, texts left out; a plain text node keeps only
/// its vertical place (its width follows its text). FNV-1a 64, hex.
public func layoutHash(_ nodes: [Node]) -> String {
    var h: UInt64 = 0xcbf2_9ce4_8422_2325
    func mix(_ text: String) {
        for unit in text.utf16 {
            h ^= UInt64(unit)
            h = h &* 0x100_0000_01b3
        }
    }
    for node in nodes where shown(node) {
        mix(node.type); mix("#"); mix(node.id ?? "")
        let plainText = !interactive(node) && !(node.text ?? node.label ?? "").isEmpty
        mix(plainText ? "@\(node.top),\(node.bottom)" : "@\(node.left),\(node.top),\(node.right),\(node.bottom)")
        mix(";")
    }
    return String(h, radix: 16)
}

/// All a caller sees of a screen, texts too, unlike the layout digest; `windows` a string each. FNV-1a 64, hex.
public func screenSig(_ nodes: [Node], windows: [String]) -> String {
    var h: UInt64 = 0xcbf2_9ce4_8422_2325
    func mix(_ text: String?) {
        for unit in (text ?? "\0").utf16 {
            h ^= UInt64(unit)
            h = h &* 0x100_0000_01b3
        }
        // a field's end: "ab","c" is not "a","bc"
        h ^= 1
        h = h &* 0x100_0000_01b3
    }
    mix("\(windows.count)")
    for w in windows { mix(w) }
    for node in nodes {
        mix(node.type); mix(node.id); mix(node.text); mix(node.label)
        mix("\(node.left),\(node.top),\(node.right),\(node.bottom),\(node.flags)")
    }
    return String(h, radix: 16)
}

/// Moves up to this many points are no layout change.
public let layoutTolerance = 4

/// The same layout: the same shown nodes (type, id) in order, each within the tolerance of its place.
public func sameLayout(_ one: [Node], _ other: [Node]) -> Bool {
    let ones = one.filter(shown), others = other.filter(shown)
    if ones.count != others.count { return false }
    for (node, match) in zip(ones, others) {
        if node.type != match.type || node.id != match.id { return false }
        func near(_ value: Int, _ target: Int) -> Bool { abs(value - target) <= layoutTolerance }
        if !near(node.top, match.top) || !near(node.bottom, match.bottom) { return false }
        let plainText = !interactive(node) && !(node.text ?? node.label ?? "").isEmpty
        if !plainText && (!near(node.left, match.left) || !near(node.right, match.right)) { return false }
    }
    return true
}

/// An alert or a sheet is on the screen.
public func hasAlert(_ nodes: [Node]) -> Bool {
    nodes.contains { ($0.type == "Alert" || $0.type == "Sheet") && $0.flags & Flag.visible != 0 }
}

/// What UIKit names the surround of a popover or a sheet, in any language: a tap there closes it.
let dismissRegion = "PopoverDismissRegion"

/// A popover on its way out: its surround gone, and the popover drawn on, as a menu stays a second after its item's
/// touch (iOS 27.2). What the item does comes once it has gone.
public func popoverClosing(before: [Node], now: [Node]) -> Bool {
    surrounded(before) && !surrounded(now) && now.contains { $0.type == "Popover" && shown($0) }
}

/// A popover's surround is shown: a tap outside the popover is on it, and closes it.
public func surrounded(_ nodes: [Node]) -> Bool {
    nodes.contains { $0.id == dismissRegion && shown($0) }
}

/// A push that is not over: UIKit holds the page it leaves some 0.3 of its width aside, under the new one already in
/// its place, and the tree stands still so for the 0.5 s it takes. Two boxes of one parent say so, of one size and half
/// the screen or more. (The host's settle of a simulator goes by names: `leftBehind`.)
public func pageLeaving(_ nodes: [Node]) -> Bool {
    func area(_ node: Node) -> Int { (node.right - node.left) * (node.bottom - node.top) }
    let screen = nodes.first.map(area) ?? 0
    var under: [Int: [Node]] = [:]
    for node in nodes where shown(node) && node.parent >= 0 && area(node) * 2 >= screen {
        let place = nodes[node.parent], width = node.right - node.left
        func same(_ value: Int, _ other: Int) -> Bool { abs(value - other) <= layoutTolerance }
        // the page in its place, and one of its size under it a third aside
        if same(node.left, place.left), under[node.parent, default: []].contains(where: { left in
            let aside = abs(node.left - left.left)
            return same(left.right - left.left, width) && same(left.top, node.top) && same(left.bottom, node.bottom)
                && aside * 5 >= width && aside * 20 <= width * 9
        }) { return true }
        under[node.parent, default: []].append(node)
    }
    return false
}

/// At most so many named in a web view: its page is yet to come, or a placeholder stands in its place, unless one of
/// them is a paragraph.
let pageToComeNamed = 2
/// A text of so many characters is no placeholder's words, but a page's own: all there is to an episode's notes.
let paragraphChars = 60

/// What the first web view shown over half the screen or more names, on the screen or past it, but for its scroll
/// bars; nil where none is. A page holds what is scrolled out of sight too, so one scrolled to a picture still names
/// its words, where one not in the tree yet names none. More than a page to come has where one is a paragraph: a text,
/// as a page yet to come may be named by its title.
func pageNamed(_ nodes: [Node]) -> Int? {
    func area(_ node: Node) -> Int { (node.right - node.left) * (node.bottom - node.top) }
    let screen = nodes.first.map(area) ?? 0
    guard let view = nodes.firstIndex(where: { $0.type == "WebView" && shown($0) && area($0) * 2 >= screen })
    else { return nil }
    func inWeb(_ index: Int) -> Bool {
        let parent = nodes[index].parent
        return parent == view || (parent > view && parent < index && inWeb(parent))
    }
    let named = nodes.indices.filter { index in
        let node = nodes[index]
        return index > view && !(node.label ?? node.text ?? "").isEmpty && !isPercentage(node.text) && inWeb(index)
    }
    let paragraph = named.contains { index in
        let node = nodes[index]
        return node.type == "StaticText" && (node.label ?? node.text ?? "").unicodeScalars.count >= paragraphChars
    }
    return paragraph ? .max : named.count
}

/// A web view an action brought up whose page has yet to come: it names next to nothing now, and none was shown before
/// or the one before had a page, as a reader app's "No selection" a second before its article, or an encyclopedia's
/// next article, 5 to 7 s after a link to it (iOS 27.2). A web view a corner of the screen holds is no page.
public func pageToCome(before: [Node], now: [Node]) -> Bool {
    guard let named = pageNamed(now), named <= pageToComeNamed else { return false }
    return pageNamed(before).map { $0 > pageToComeNamed } ?? true
}

/// Can a tap at (x, y) start a reaction the screen does not show yet? Yes when any shown node there, or an
/// ancestor of one, is actionable or draws its own content (a web view, a map): a touch passes through
/// a non-interactive overlay. No on plain text and space; without a screen, always yes.
public func actionable(_ nodes: [Node]?, x: Int, y: Int) -> Bool {
    guard let nodes else { return true }
    let ownDrawing = ["WebView", "Map"]
    var hit = false
    for node in nodes where shown(node) && x >= node.left && x < node.right && y >= node.top && y < node.bottom {
        hit = true
        var ancestor: Node? = node
        while let c = ancestor {
            if c.flags & (Flag.clickable | Flag.longClickable | Flag.editable | Flag.checkable) != 0 { return true }
            if ownDrawing.contains(where: { c.type.contains($0) }) { return true }
            ancestor = c.parent >= 0 ? nodes[c.parent] : nil
        }
    }
    return !hit
}

/// The controls found more than once in the app's window, by index: a control drawn twice (an overlay's spare
/// copy) comes in 2 or 3; an id repeated more is a list's rows. Not the keyboard's own, from its top down: iOS 27 has
/// its dictation key twice under the keys, which a read says as the keyboard and no control, and asking which of the
/// two a tap reaches took 0.4 s of every read with a keyboard up on an iPhone 13 Pro Max.
public func repeatedControls(_ nodes: [Node]) -> [[Int]] {
    let shown = { (node: Node) in node.window == 0 && node.flags & Flag.visible != 0 }
    let keyboardTop = nodes.first { $0.type == "Keyboard" && shown($0) }?.top
    var groups: [String: [Int]] = [:]
    for (index, node) in nodes.enumerated() where shown(node) {
        if let id = node.id { groups["\(node.type)#\(id)", default: []].append(index) }
    }
    // in the screen's order: a dictionary's varies, and only the first few are asked
    let keyboards = { (group: [Int]) in
        keyboardTop.map { top in group.allSatisfy { nodes[$0].top >= top } } ?? false
    }
    return groups.values.filter { (2 ... 3).contains($0.count) && !keyboards($0) }.sorted { $0[0] < $1[0] }
}

/// Which questions of a control's copies are worth asking of XCUI. What a look at the app takes is the app's, not the
/// control's: a web view anywhere in its window holds every look for as long as its page's script is busy, and each
/// question then took its limit, at each read, for no answer.
public struct CopiesQuestions {
    /// How long one that ran out speaks for the next: what held it may have been a moment's.
    static let ranOutMs = 30_000
    private struct RanOut { let copies, lookMs, at: Int }
    private let limitMs: Int
    private var last: RanOut?

    public init(limitMs: Int) { self.limitMs = limitMs }

    /// Whether one of `copies` copies can end within the limit where the read's own look took `lookMs`: a look counts
    /// them, and each copy before the last takes two at least. Not where one of as many or fewer ran out a moment ago,
    /// with looks less than twice as slow.
    public func worthAsking(copies: Int, lookMs: Int, at: Int) -> Bool {
        if let last, copies >= last.copies, lookMs * 2 > last.lookMs, at - last.at < Self.ranOutMs { return false }
        return (2 * copies - 1) * lookMs <= limitMs
    }

    public mutating func ranOut(copies: Int, lookMs: Int, at: Int) {
        last = RanOut(copies: copies, lookMs: lookMs, at: at)
    }
}

/// What a group of copies is known by: the control and how many of it there are. Where they stand, and how large,
/// is the verdict's to compare.
public func copiesId(_ nodes: [Node], _ copies: [Int]) -> String {
    "\(nodes[copies[0]].type)#\(nodes[copies[0]].id ?? "")#\(copies.count)"
}

/// The same boxes in the same order, each edge within the layout's tolerance: places and sizes both.
public func samePlaces(_ one: [[Int]], _ other: [[Int]]) -> Bool {
    one.count == other.count && zip(one, other).allSatisfy { box, match in
        box.count == match.count && zip(box, match).allSatisfy { abs($0 - $1) <= layoutTolerance }
    }
}

/// What lies over the copies found out of reach, `hidden` by index: every other shown node that meets one, by type
/// and id and no place. A cover that leaves changes it, where the copy under it would stay hidden for good; what
/// moves over a copy in reach changes nothing.
public func coverKey(_ nodes: [Node], _ hidden: [Int]) -> String {
    let boxes = hidden.map { nodes[$0] }
    func over(_ node: Node) -> Bool {
        boxes.contains { node.left < $0.right && $0.left < node.right && node.top < $0.bottom && $0.top < node.bottom }
    }
    return nodes.indices.filter { !hidden.contains($0) && shown(nodes[$0]) && over(nodes[$0]) }
        .map { "\(nodes[$0].type)#\(nodes[$0].id ?? "")" }.joined(separator: ";")
}

/// What XCUI said of one control's copies: where they stood when asked, which of them, in the screen's order, a tap
/// does not reach, and what lay over those.
public struct CopiesVerdict {
    public let places: [[Int]]
    public let hidden: [Int]
    public let cover: String
    /// Where the last read had the copies, and since when they stand there.
    var seen: [[Int]]
    var since: Int

    public init(places: [[Int]], hidden: [Int], cover: String, at: Int) {
        self.places = places; self.hidden = hidden; self.cover = cover
        seen = places
        since = at
    }

    /// Whether to ask again, for a read at `at` ms with the copies at `now` under `cover`. Not while they stand as
    /// asked. Copies that moved, or lost their cover, are asked of once they stand still: where a read
    /// `copiesStillMs` earlier had them, or as a settle found the screen (`still`). Until then the verdict holds
    /// by their order: a carousel that never stops had a new place at every read, and was asked of at each.
    public mutating func stale(places now: [[Int]], cover: String, at: Int, still: Bool = false) -> Bool {
        if !samePlaces(now, seen) {
            seen = now
            since = at
        }
        if samePlaces(now, places), cover == self.cover { return false }
        return still || at - since >= SettleTimes.copiesStillMs
    }
}

/// A toolbar as large as the screen is the system's container, no bar (iOS 27 on a phone: XCUI calls it
/// hittable during a transition and not at rest, so it came and went in the answers).
public func containerBars(_ nodes: [Node], screenW: Int, screenH: Int) -> [Int] {
    nodes.indices.filter { index in
        let node = nodes[index]
        return node.type == "Toolbar" && node.right - node.left >= screenW && node.bottom - node.top >= screenH
    }
}

/// Containers that draw scroll indicators.
private let scrollers: Set<String> = ["ScrollView", "Table", "CollectionView", "WebView", "TextView"]

/// A scroll bar's value: a percentage as the system's language writes it ("0%", "%0", "0 %", "٪٠").
func isPercentage(_ value: String?) -> Bool {
    guard var text = value?.trimmingCharacters(in: .whitespaces) else { return false }
    let signs: Set<Character> = ["%", "٪", "％"]
    if let first = text.first, signs.contains(first) {
        text.removeFirst()
    } else if let last = text.last, signs.contains(last) {
        text.removeLast()
    } else {
        return false
    }
    let digits = text.trimmingCharacters(in: .whitespaces)
    return !digits.isEmpty && digits.unicodeScalars.allSatisfy { CharacterSet.decimalDigits.contains($0) }
}

/**
 * The scroll indicators XCUI reports as elements (a scroll view's bars, labelled "Vertical scroll bar, 2
 * pages" in the system's language): `Other` nodes with no identifier and nothing named inside, thin, with a percentage
 * for their value and inside something that scrolls (a bar over a tab bar, in a wrapper or in a link stands apart from
 * its scroll view); or a thin strip along a scroll container's right or bottom edge spanning most of it. Told by their
 * shape and value, never their words; they are no control of the app and only show while it scrolls.
 */
public func scrollIndicators(_ nodes: [Node]) -> [Int] {
    // a node with a named or labelled descendant is the app's (a table's section index), never a bar
    var named = [Bool](repeating: false, count: nodes.count)
    for index in nodes.indices.reversed() where nodes[index].id != nil || nodes[index].label != nil || named[index] {
        let p = nodes[index].parent
        if p >= 0 && p < nodes.count && p < index { named[p] = true }
    }
    func inScroller(_ index: Int) -> Bool {
        var child = index
        while true {
            let p = nodes[child].parent
            guard p >= 0, p < child else { return false }
            if scrollers.contains(nodes[p].type) { return true }
            child = p
        }
    }
    let edge = 40, thin = 40
    return nodes.indices.filter { index in
        let node = nodes[index]
        guard node.type == "Other", node.id == nil, !named[index], node.parent >= 0, node.parent < nodes.count else {
            return false
        }
        let w = node.right - node.left, h = node.bottom - node.top
        if isPercentage(node.text), (w > 0 && w <= thin) || (h > 0 && h <= thin), inScroller(index) { return true }
        let p = nodes[node.parent]
        guard scrollers.contains(p.type) else { return false }
        let vertical = w > 0 && w <= thin && h * 2 >= p.bottom - p.top && abs(p.right - node.right) <= edge
        let horizontal = h > 0 && h <= thin && w * 2 >= p.right - p.left && abs(p.bottom - node.bottom) <= edge
        return vertical || horizontal
    }
}

/// Where a touch goes on a screen that moved between the read its point was taken from (`was`) and `now`: as far as the
/// element whose middle the point is went, told by its type, id and names and by nothing it holds. Nil where it did not
/// move, or nothing tells: no such element, or more than one like it in either read.
public func followed(_ x: Double, _ y: Double, was: [Node], now: [Node]) -> (x: Double, y: Double)? {
    func middle(_ node: Node) -> (x: Double, y: Double) {
        (Double(node.left + node.right) / 2, Double(node.top + node.bottom) / 2)
    }
    func like(_ node: Node, _ nodes: [Node]) -> [Node] {
        nodes.filter { shown($0) && $0.type == node.type && $0.id == node.id && $0.label == node.label
            && $0.hint == node.hint }
    }
    for node in was where shown(node) && [node.id, node.label, node.hint].contains(where: { $0?.isEmpty == false }) {
        let from = middle(node)
        guard abs(from.x - x) <= 1, abs(from.y - y) <= 1, like(node, was).count == 1,
              let there = like(node, now).first, like(node, now).count == 1 else { continue }
        let to = middle(there)
        return to == from ? nil : (x + to.x - from.x, y + to.y - from.y)
    }
    return nil
}
