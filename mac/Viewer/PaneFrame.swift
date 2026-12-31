// The column a pane of the Inspector stands in. A row is as tall as a button and keeps its height with nothing in it,
// so that nothing under it moves as an app's name or a count comes.
import AppKit

private let rowHigh = 24.0, footHigh = 48.0
private let underSegments = 8.0, underState = 4.0, underNarrows = 12.0, between = 8.0
/// What stands under the last thing shown: the room over a foot, or the pane's own edge.
private let overFoot = 12.0, overEdge = 16.0
/// What the pane shows is as wide as the column before its own words are whole.
private let asWide = NSLayoutConstraint.Priority(NSLayoutConstraint.Priority.defaultHigh.rawValue + 1)
/// How far a pane stands in from the Inspector's edges, which the foot's rule runs to.
private let inset = 16.0

@objc @implementation extension MVPaneFrame {
  let segments: MVSegments?
  let head: MVPaneHead
  let narrows: NSView
  let foot: NSView
  let shows: NSStackView
  private final let row: NSStackView
  private final var underSections: NSLayoutConstraint?
  private final var toTop: NSLayoutConstraint?
  private final var underRow: NSLayoutConstraint?
  private final var underHead: NSLayoutConstraint?
  private final var toFoot: NSLayoutConstraint?
  private final var toEdge: NSLayoutConstraint?

  init(
    in pane: NSView, segments: MVSegments?, head: MVPaneHead, narrows: [NSView], shows: [NSView], adds: [NSView],
    acts: [NSView]
  ) {
    self.segments = segments
    self.head = head
    row = NSStackView(views: narrows)
    row.spacing = between
    self.narrows = row
    self.shows = MVPaneStack(shows, between)
    foot = PaneFoot(MVPaneFoot(adds, acts))
    super.init(frame: .zero)
    // a scroll view and a card hold their parts by constraints, which a column's own alignment is too weak to stretch
    for view in shows {
      let wide = view.widthAnchor.constraint(equalTo: self.shows.widthAnchor)
      wide.priority = asWide
      wide.isActive = true
    }
    head.stand(in: self.shows)
    hasSegments = segments != nil
    hasNarrows = !narrows.isEmpty
    hasFoot = !(adds + acts).isEmpty
    // in the order a person reads them, which is the order Tab goes through them
    fill(pane, with: [segments, head, row, self.shows, foot].compactMap(\.self))
  }

  @available(*, unavailable)
  public required init?(coder _: NSCoder) { nil }

  var hasSegments = false { didSet { place() } }
  var hasNarrows = false { didSet { place() } }
  var hasFoot = false { didSet { place() } }

  private final func fill(_ pane: NSView, with parts: [NSView]) {
    for part in parts {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
      part.leadingAnchor.constraint(equalTo: leadingAnchor).isActive = true
      part.trailingAnchor.constraint(equalTo: trailingAnchor).isActive = true
    }
    segments?.topAnchor.constraint(equalTo: topAnchor).isActive = true
    underSections = segments.map { head.topAnchor.constraint(equalTo: $0.bottomAnchor, constant: underSegments) }
    toTop = head.topAnchor.constraint(equalTo: topAnchor)
    underRow = shows.topAnchor.constraint(equalTo: row.bottomAnchor, constant: underNarrows)
    underHead = shows.topAnchor.constraint(equalTo: head.bottomAnchor, constant: underState)
    toFoot = shows.bottomAnchor.constraint(equalTo: foot.topAnchor, constant: -overFoot)
    toEdge = shows.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -overEdge)
    NSLayoutConstraint.activate([
      head.heightAnchor.constraint(equalToConstant: rowHigh),
      row.topAnchor.constraint(equalTo: head.bottomAnchor, constant: underState),
      row.heightAnchor.constraint(equalToConstant: rowHigh),
      foot.bottomAnchor.constraint(equalTo: bottomAnchor),
      foot.heightAnchor.constraint(equalToConstant: footHigh)
    ])
    place()
    translatesAutoresizingMaskIntoConstraints = false
    pane.addSubview(self)
    MVPinEdges(self, pane)
  }

  /// What the pane shows, between the parts that stand over it and under it now.
  private final func place() {
    segments?.isHidden = !hasSegments
    row.isHidden = !hasNarrows
    foot.isHidden = !hasFoot
    // one held as the other lets go would hold both for a moment
    let choices = [
      (hasSegments, underSections, toTop), (hasNarrows, underRow, underHead), (hasFoot, toFoot, toEdge)
    ]
    for (has, with, without) in choices { (has ? without : with)?.isActive = false }
    for (has, with, without) in choices { (has ? with : without)?.isActive = true }
  }
}

/// A pane's foot: its buttons in the middle of its height, under a rule from edge to edge of the Inspector.
private final class PaneFoot: NSView {
  init(_ buttons: NSView) {
    super.init(frame: .zero)
    let rule = MVSeparator()
    for part in [rule, buttons] {
      part.translatesAutoresizingMaskIntoConstraints = false
      addSubview(part)
    }
    NSLayoutConstraint.activate([
      rule.topAnchor.constraint(equalTo: topAnchor),
      rule.leadingAnchor.constraint(equalTo: leadingAnchor, constant: -inset),
      rule.trailingAnchor.constraint(equalTo: trailingAnchor, constant: inset),
      buttons.leadingAnchor.constraint(equalTo: leadingAnchor),
      buttons.trailingAnchor.constraint(equalTo: trailingAnchor),
      buttons.centerYAnchor.constraint(equalTo: centerYAnchor)
    ])
    // what a press here came to is said over the buttons, not on them
    toastAbove(self)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }
}
