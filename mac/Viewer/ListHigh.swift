// How high a list is with all its rows, for a pane that gives it as much and no more.
import AppKit

extension MVList {
  /// Its rows' heights asked as the list asks them, and then any guessed measured; 0 for none.
  var rowsHigh: Double {
    guard let table = documentView as? NSTableView, table.numberOfRows > 0 else { return 0 }
    let last = table.numberOfRows - 1
    _ = table.rect(ofRow: last)
    measureGuessed(to: UInt(last))
    return table.rect(ofRow: last).maxY + table.rect(ofRow: 0).minY
  }
}
