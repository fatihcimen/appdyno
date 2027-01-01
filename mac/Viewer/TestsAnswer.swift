// What two builds came to: the answer in words, both numbers with a bar each, how many measures they are of, and what
// to do next. A comparison that could not be decided says why in the numbers' place.
import AppKit

private let barTall = 10.0, barLeast = 4.0, rowTall = 20.0, nameWide = 96.0, valueWide = 72.0, markSize = 18.0

/// How long a number is beside the longer of the two.
private final class TestsBar: NSView {
  private let part: Double, color: NSColor

  init(_ part: Double, _ color: NSColor) {
    (self.part, self.color) = (part, color)
    super.init(frame: .zero)
  }

  @available(*, unavailable)
  required init?(coder _: NSCoder) { nil }

  override var intrinsicContentSize: NSSize { NSSize(width: NSView.noIntrinsicMetric, height: rowTall) }

  override func draw(_: NSRect) {
    color.setFill()
    let long = max(barLeast, bounds.width * part)
    let bar = NSRect(x: 0, y: bounds.midY - barTall / 2, width: long, height: barTall)
    NSBezierPath(roundedRect: bar, xRadius: barLeast, yRadius: barLeast).fill()
  }
}

/// A build's row: its name, its bar and its number, which a screen reader hears as one line.
@MainActor private func row(_ name: String, _ value: String, _ part: Double, _ color: NSColor) -> NSView {
  let named = MVText(name, .callout), number = MVContentText(value, .strong)
  named.textColor = MVQuietColor()
  number.alignment = .right
  named.widthAnchor.constraint(equalToConstant: nameWide).isActive = true
  number.widthAnchor.constraint(greaterThanOrEqualToConstant: valueWide).isActive = true
  number.setContentCompressionResistancePriority(.required, for: .horizontal)
  let row = NSStackView(views: [named, TestsBar(part, color), number])
  row.spacing = 8
  return row
}

@MainActor final class TestsAnswer {
  let view: NSView
  /// Find Why, where there is a cause to look for.
  let isWorse: Bool
  private let compared: TestsCompared, ago: String

  /// What it says of `other` now is what it says already.
  func says(_ other: TestsCompared) -> Bool { other == compared && saidAgo(other.at) == ago }

  init(_ compared: TestsCompared, _ target: AnyObject, why: Selector, again: Selector) {
    (self.compared, ago) = (compared, saidAgo(compared.at))
    isWorse = compared.mark == .bad
    let mark = MVInk(symbol: compared.mark.symbol, color: compared.mark.color, size: markSize)
    let dragon = MVDragon.besideVerdict()
    dragon.stand(for: compared.mark == .good)
    let head = NSStackView(views: [dragon, mark, MVContentText(compared.answer, .title)])
    head.spacing = 8
    var parts: [NSView] = [head]
    if let because = compared.because { parts.append(quietParagraph(because, .body)) }
    if let reason = compared.reason {
      // the gate's own line, of a number by its name
      let line = MVParagraph("", .callout)
      MVHoldContent(line)
      line.stringValue = reason
      parts.append(line)
    }
    parts += Self.numbers(compared)
    let measure = MVPlacePrimary("Measure Again", "testsMeasureAgain", target, again)
    measure.quiet = isWorse
    let find = MVPlacePrimary("Find Why", "testsWhy", target, why)
    parts.append(MVPageButtons(isWorse ? [find, measure] : [measure]))
    let column = MVPlaceColumn(parts, 12)
    // its sentence stands under it as a title's does; the bars are a part of their own
    if parts.count > 1, parts[1] is NSTextField { column.setCustomSpacing(4, after: head) }
    view = MVCard(column, 14)
    view.identifier = .init("testsAnswer")
  }

  private static func numbers(_ compared: TestsCompared) -> [NSView] {
    guard let before = compared.before, let now = compared.now, max(before, now) > 0 else { return [] }
    let most = max(before, now), measure = compared.measure
    let color = compared.mark == .good ? MVGreen() : compared.mark.color
    let rows = MVPlaceColumn(
      [
        row("Old build", measure.value(before, compared.unit), before / most, MVQuietColor()),
        row("New build", measure.value(now, compared.unit), now / most, color)
      ], 4)
    let count = MVFormat(
      "Number of measures: %@ on the old build, %@ on the new one.",
      [String(compared.measuresBefore), String(compared.measuresNow)])
    return [rows, quietParagraph(count + " " + MVFormat("Measured %@.", [saidAgo(compared.at)]))]
  }
}
