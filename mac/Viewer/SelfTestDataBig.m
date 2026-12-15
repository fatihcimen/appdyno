// The Data pane with a big app's data: a container of 2,000 files told, all opened and filtered, and a query of 5,000
// rows shown and scrolled through, each within a hitch; its search and ⌘F into it, Copy as CSV as a sheet reads it, and
// what a write does said under Value.
#import "Choices.h"
#import "DataPane.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// A container of `folders` folders under Library/Caches, `files` files in each, as the parent lists it.
static NSDictionary *container(NSUInteger folders, NSUInteger files) {
  NSMutableArray *entries = [NSMutableArray arrayWithObjects:@{@"path": @"Library",
                                                               @"size": @"20 MB",
                                                               @"folder": @YES,
                                                               @"files": @(folders * files)},
                                                             @{@"path": @"Library/Caches",
                                                               @"size": @"20 MB",
                                                               @"folder": @YES,
                                                               @"files": @(folders * files)},
                                                             nil];
  for (NSUInteger f = 0; f < folders; f++) {
    NSString *folder = [NSString stringWithFormat:@"Library/Caches/cache %lu", (unsigned long)f];
    [entries addObject:@{@"path": folder,
                         @"size": @"1.0 MB",
                         @"folder": @YES,
                         @"files": @(files)}];
    for (NSUInteger i = 0; i < files; i++) [entries addObject:@{@"path": [NSString stringWithFormat:@"%@/image %lu.png", folder, (unsigned long)i], @"size": @"10 KB"}];
  }
  return @{@"op": @"answer",
           @"name": @"data",
           @"part": @"files",
           @"app": @"dev.app",
           @"appName": @"Dev App",
           @"entries": entries};
}

static void search(MVDataPane *pane, NSString *words) {
  NSSearchField *field = [pane valueForKey:@"_search"];
  field.stringValue = words;
  [NSApp sendAction:field.action to:field.target from:field];
}

/// 2,000 files: told, all opened by ⌥ as a person opens them, and filtered, each in a pass within a hitch; a search that
/// keeps no row says so; ⌘F puts the keyboard in the search.
static void checkBigTree(MVWindow *window, MVDataPane *pane) {
  [pane choosePart:MVDataFiles];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  NSDictionary *big = container(20, 100);
  double told = MVShownMs(window.nsWindow, ^{
    [pane show:big];
  });
  double opened = MVShownMs(window.nsWindow, ^{
    [tree.outlineView expandItem:nil expandChildren:YES];
  });
  NSUInteger all = tree.shown;
  double filtered = MVShownMs(window.nsWindow, ^{
    search(pane, @"image 99.");
  });
  MVCheck(@"data: a container of 2,000 files lists each once all is open, and a search shows the files that hold its words under their folders", all == 2 + 20 + 2000 && tree.shown == 2 + 20 + 20, [NSString stringWithFormat:@"%lu open, %lu found", (unsigned long)all, (unsigned long)tree.shown]);
  MVJudgeTime(@"speed: a container of 2,000 files told, all opened and searched, each within a hitch", told < 100 && opened < 100 && filtered < 100, [NSString stringWithFormat:@"told %.1f ms, opened %.1f ms, searched %.1f ms", told, opened, filtered]);
  search(pane, @"nothing like this");
  NSTextField *none = [pane valueForKey:@"_noMatch"];
  MVCheck(@"data: a search that keeps no row says so over the outline", !none.isHiddenOrHasHiddenAncestor && [none.stringValue isEqual:MVFormat(@"No match for “%@”", @[@"nothing like this"])], none.stringValue);
  search(pane, @"");
  NSSearchField *field = [pane valueForKey:@"_search"];
  [window.nsWindow makeFirstResponder:nil];
  [window perform:@"find"];
  MVPump(0.1);
  MVCheck(@"find: with Data shown, ⌘F puts the keyboard in its search, and all its rows stand again", none.hidden && tree.shown == all && field.currentEditor != nil && window.nsWindow.firstResponder == field.currentEditor, NSStringFromClass([window.nsWindow.firstResponder class]));
  [window.nsWindow makeFirstResponder:nil];
}

NSDictionary *MVDataGridTimes(MVWindow *window, MVDataPane *pane) {
  [pane choosePart:MVDataSql];
  NSMutableArray *rows = [NSMutableArray arrayWithCapacity:5000];
  for (NSUInteger i = 0; i < 5000; i++) [rows addObject:@[@(i).stringValue, [NSString stringWithFormat:@"order %lu", (unsigned long)i], @"2026-12-14T10:00:00Z", @"delivered", @"42.50", [NSString stringWithFormat:@"a note on order %lu, long enough to be cut in its column", (unsigned long)i]]];
  NSDictionary *query = @{@"op": @"answer",
                          @"name": @"data",
                          @"table": @{@"path": @"databases/orders.db"},
                          @"columns": @[@"id", @"title", @"at", @"state", @"total", @"note"],
                          @"rows": rows,
                          @"more": @YES};
  MVDataGrid *grid = [pane valueForKey:@"_grid"];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  NSTableView *table = grid.tableView;
  double shown = MVShownMs(window.nsWindow, ^{
    [pane show:query];
  });
  double scrolled = MVShownMs(window.nsWindow, ^{
    [table scrollRowToVisible:4999];
  });
  // Settings › Text's size chosen with them shown: the grid's rows, its columns and the files' rows grow by it, and back
  CGFloat high = table.rowHeight, files = tree.rowHeight, wide = table.tableColumns[1].width;
  double large = MVShownMs(window.nsWindow, ^{
    MVSetPaneText(MVPaneTextLarge);
  });
  NSString *grown = [NSString stringWithFormat:@"grid %.0f pt, rows %.0f, column %.0f; files %.0f pt, rows %.0f", grid.font.pointSize, table.rowHeight, table.tableColumns[1].width, tree.font.pointSize, tree.rowHeight];
  BOOL grew = grid.font.pointSize == 2 * MVDataGridFontSize && table.rowHeight > high && table.tableColumns[1].width > wide && tree.font.pointSize == 2 * MVOutlineFontSize && tree.rowHeight > files;
  double small = MVShownMs(window.nsWindow, ^{
    MVSetPaneText(MVPaneTextSmall);
  });
  BOOL back = table.rowHeight == high && table.tableColumns[1].width == wide && tree.rowHeight == files;
  return @{@"shown": @(shown),
           @"scrolled": @(scrolled),
           @"large": @(large),
           @"small": @(small),
           @"grew": @(grew && back),
           @"sizes": [grown stringByAppendingFormat:@"; back to rows %.0f and %.0f", table.rowHeight, tree.rowHeight]};
}

/// 5,000 rows of six columns shown, and scrolled to the last, each within a hitch, how many and that they are the first
/// said under them; and the text's size changed with them shown, and back.
static void checkBigGrid(MVWindow *window, MVDataPane *pane) {
  NSDictionary *took = MVDataGridTimes(window, pane);
  MVDataGrid *grid = [pane valueForKey:@"_grid"];
  NSString *count = [[pane valueForKey:@"_gridNote"] stringValue];
  MVCheck(@"data: a query's 5,000 rows stand under their six columns, said to be its first", grid.tableView.numberOfRows == 5000 && grid.tableView.numberOfColumns == 6 && [count isEqual:MVFormat(@"The first %@ rows", @[MVCount(5000)])], count);
  MVCheck(@"text size: Large reaches the open Data pane, its grid's and files' rows and columns grown, and Small takes them back", [took[@"grew"] boolValue], took[@"sizes"]);
  double shown = [took[@"shown"] doubleValue], scrolled = [took[@"scrolled"] doubleValue], large = [took[@"large"] doubleValue], small = [took[@"small"] doubleValue];
  MVJudgeTime(@"speed: a query of 5,000 rows shown and scrolled to its last, and the text size changed with them shown and back, each within a hitch", shown < 100 && scrolled < 100 && large < 100 && small < 100, [NSString stringWithFormat:@"shown %.1f ms, scrolled %.1f ms, Large %.1f ms, Small %.1f ms", shown, scrolled, large, small]);
}

/// Copy as CSV: a field that holds a comma, a quote or a line's end quoted, its quotes doubled, a cell of none empty, a
/// record ended as RFC 4180 ends it; and the button says it copied. Told after the 5,000 rows above, scrolled to their
/// last: two rows in their place stand drawn, where the table asked the two for row 4,990.
static void checkCsv(MVWindow *window, MVDataPane *pane) {
  MVDataGrid *grid = [pane valueForKey:@"_grid"];
  NSInteger was = grid.tableView.numberOfRows;
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"databases/orders.db"},
               @"columns": @[@"id", @"note"],
               @"rows": @[@[@"1", @"milk, \"fresh\"\nand bread"], @[@"2", NSNull.null]]}];
  [window.nsWindow layoutIfNeeded];
  [window.nsWindow displayIfNeeded];
  NSTextField *first = [grid.tableView viewAtColumn:1 row:0 makeIfNecessary:YES];
  MVCheck(@"data: 5,000 rows, then two, stand as the two, drawn from the first", was == 5000 && grid.tableView.numberOfRows == 2 && [first.stringValue hasPrefix:@"milk"] && NSMinY(grid.contentView.bounds) <= 0, [NSString stringWithFormat:@"%ld then %ld, %@", (long)was, (long)grid.tableView.numberOfRows, first.stringValue]);
  // a cell's words are the table's, as read, never the window's own: cut at their end, and whole under the pointer
  BOOL content = [[first valueForKey:@"content"] boolValue];
  MVCheck(@"data: a cell's words are the table's, cut at their end, and whole under the pointer", content && first.lineBreakMode == NSLineBreakByTruncatingTail && first.stringValue.length && [first.toolTip isEqual:first.stringValue], [NSString stringWithFormat:@"content %d, cut %lu, tooltip %@", content, (unsigned long)first.lineBreakMode, first.toolTip]);
  [window pokeClick:@"dataCopyCSV"];
  NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  NSButton *button = MVFindControl(pane, @"dataCopyCSV");
  MVCheck(@"data: Copy as CSV copies the rows as a sheet reads them, and says it copied", [copied isEqual:@"id,note\r\n1,\"milk, \"\"fresh\"\"\nand bread\"\r\n2,"] && [button.title isEqual:MVWord(@"Copied")], [NSString stringWithFormat:@"%@ | %@", [copied stringByReplacingOccurrencesOfString:@"\r" withString:@"\\r"], button.title]);
}

/// A key chosen: under Value, that a write quits the app first, by its name.
static void checkWrites(MVDataPane *pane) {
  [pane choosePart:MVDataPrefs];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"prefs",
               @"app": @"dev.app",
               @"appName": @"Dev App",
               @"files": @[@{@"name": @"dev.app",
                             @"prefs": @[@{@"key": @"greeting", @"type": @"string", @"value": @"hello"}]}]}];
  [pane choose:@"p:dev.app\ngreeting"];
  NSTextField *writes = [pane valueForKey:@"_writes"];
  MVCheck(@"data: under Value, a key chosen says that a write quits the app, by its name", !writes.isHiddenOrHasHiddenAncestor && [writes.stringValue isEqual:MVFormat(@"Writing quits %@", @[@"Dev App"])], writes.stringValue);
}

void MVCheckDataBig(MVWindow *window, MVDataPane *pane) {
  checkBigTree(window, pane);
  checkBigGrid(window, pane);
  checkCsv(window, pane);
  checkWrites(pane);
}
