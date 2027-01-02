// The cells of the Data pane's grid, which draw their words themselves: kept through a text size, and cut at their end.
#import "Choices.h"
#import "DataGrid.h"
#import "DataPane.h"
#import "SelfTest.h"
#import "Style.h"

/// What `cell` draws.
static NSData *drawn(NSView *cell) {
  NSBitmapImageRep *picture = [cell bitmapImageRepForCachingDisplayInRect:cell.bounds];
  [cell cacheDisplayInRect:cell.bounds toBitmapImageRep:picture];
  return [NSData dataWithBytes:picture.bitmapData length:(NSUInteger)(picture.bytesPerRow * picture.pixelsHigh)];
}

/// The grid of a table with one row: its first cell's words a line long, which end in `end`, and its second's short.
static NSTableView *rowEnding(MVDataPane *pane, NSString *end) {
  NSString *line = [@"" stringByPaddingToLength:300 withString:@"a long note " startingAtIndex:0];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"databases/orders.db"},
               @"columns": @[@"note", @"id"],
               @"rows": @[@[[line stringByAppendingString:end], @"1"]]}];
  MVDataGrid *grid = [pane valueForKey:@"_grid"];
  [grid.window layoutIfNeeded];
  return grid.tableView;
}

void MVCheckDataCells(MVDataPane *pane);

void MVCheckDataCells(MVDataPane *pane) {
  NSData *one = drawn([rowEnding(pane, @"WWWW") viewAtColumn:0 row:0 makeIfNecessary:YES]);
  NSTableView *table = rowEnding(pane, @"....");
  NSView<MVShowsWords> *cell = [table viewAtColumn:0 row:0 makeIfNecessary:YES];
  BOOL blank = [drawn([table viewAtColumn:1 row:0 makeIfNecessary:YES]) isEqual:drawn(cell)];
  MVCheck(@"data: a cell too long for its column is cut at its end, which it does not draw", one.length && !blank && [drawn(cell) isEqual:one] && [cell.shownWords hasSuffix:@"...."], cell.shownWords);
  BOOL marked = [cell respondsToSelector:NSSelectorFromString(@"content")] && [[cell valueForKey:@"content"] boolValue];
  MVCheck(@"data: a cell's words are marked as the app's own, as a label's are", marked, nil);
  NSData *small = drawn(cell);
  CGFloat high = NSHeight(cell.frame);
  MVSetPaneText(MVPaneTextLarge);
  [table.window layoutIfNeeded];
  NSView *large = [table viewAtColumn:0 row:0 makeIfNecessary:NO];
  BOOL grew = NSHeight(large.frame) > high && ![drawn(large) isEqual:small];
  MVSetPaneText(MVPaneTextSmall);
  [table.window layoutIfNeeded];
  NSView *back = [table viewAtColumn:0 row:0 makeIfNecessary:NO];
  MVCheck(@"data: the cells that stand are kept as the text size changes, and grow and shrink with it", large == cell && back == cell && grew && [drawn(back) isEqual:small], [NSString stringWithFormat:@"kept %d and %d, grew %d", large == cell, back == cell, grew]);
}
