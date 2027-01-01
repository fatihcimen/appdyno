// The Data pane with a big app's data: a container of 2,000 files told, all opened and filtered, and a query of 5,000
// rows shown and scrolled through, each within a hitch; its search and ⌘F into it, Copy as CSV as a sheet reads it, and
// what a write does said under Value.
#import "Choices.h"
#import "DataPane.h"
#import "SelfTest.h"
#import "SelfTestPaneTabs.h"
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
  MVEmptyState *none = [pane valueForKey:@"_none"];
  MVCheck(@"data: a search that keeps no row says so in the outline's place", !none.isHiddenOrHasHiddenAncestor && !none.waits && [none.title.stringValue isEqual:MVFormat(@"No match for “%@”", @[@"nothing like this"])], none.title.stringValue);
  search(pane, @"");
  NSSearchField *field = [pane valueForKey:@"_search"];
  [window.nsWindow makeFirstResponder:nil];
  [window perform:@"find"];
  MVPump(0.1);
  MVCheck(@"find: with Data shown, ⌘F puts the keyboard in its search, and all its rows stand again", none.isHiddenOrHasHiddenAncestor && !tree.hidden && tree.shown == all && field.currentEditor != nil && window.nsWindow.firstResponder == field.currentEditor, NSStringFromClass([window.nsWindow.firstResponder class]));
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

/// The cells of the rows in sight that say what they should, and the columns in sight one of which does not: `made` is
/// how many a row has at most.
static NSString *_Nullable wrongIn(MVDataGrid *grid, NSUInteger *made) {
  NSTableView *table = grid.tableView;
  [grid.window layoutIfNeeded];
  [grid.window displayIfNeeded];
  NSRange rows = [table rowsInRect:table.visibleRect];
  NSIndexSet *columns = [table columnIndexesInRect:table.visibleRect];
  *made = 0;
  if (!rows.length || !columns.count) return @"nothing in sight";
  for (NSUInteger row = rows.location; row < NSMaxRange(rows); row++) {
    NSUInteger cells = 0;
    for (NSInteger column = 0; column < table.numberOfColumns; column++) {
      NSTextField *cell = [table viewAtColumn:column row:(NSInteger)row makeIfNecessary:NO];
      NSString *due = [NSString stringWithFormat:@"%ld of %lu", (long)column, (unsigned long)row];
      if (cell) cells++;
      if (cell ? ![cell.stringValue isEqual:due] : [columns containsIndex:(NSUInteger)column]) return [NSString stringWithFormat:@"column %@ says %@", due, cell.stringValue ?: @"nothing"];
    }
    *made = MAX(*made, cells);
  }
  return nil;
}

/// A table of thirty columns, some four in sight: the system makes a cell in each, and a screen scrolled took 28 ms.
static void checkWideTable(MVDataPane *pane) {
  [pane choosePart:MVDataSql];
  NSMutableArray *names = [NSMutableArray array], *rows = [NSMutableArray array];
  for (NSUInteger column = 0; column < 30; column++) [names addObject:[NSString stringWithFormat:@"column_%lu", (unsigned long)column]];
  for (NSUInteger row = 0; row < 500; row++) {
    NSMutableArray *cells = [NSMutableArray array];
    for (NSUInteger column = 0; column < 30; column++) [cells addObject:[NSString stringWithFormat:@"%lu of %lu", (unsigned long)column, (unsigned long)row]];
    [rows addObject:cells];
  }
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"databases/orders.db"},
               @"columns": names,
               @"rows": rows}];
  MVDataGrid *grid = [pane valueForKey:@"_grid"];
  NSTableView *table = grid.tableView;
  NSUInteger made = 0, most = 0;
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  void (^look)(NSString *) = ^(NSString *when) {
    NSUInteger here = 0;
    NSString *said = wrongIn(grid, &here);
    if (said) [wrong addObject:[NSString stringWithFormat:@"%@: %@", when, said]];
  };
  look(@"shown");
  NSString *first = wrongIn(grid, &made);
  most = made;
  [table scrollRowToVisible:499];
  look(@"at the last row");
  (void)wrongIn(grid, &made);
  most = MAX(most, made);
  [table scrollColumnToVisible:29];
  look(@"at the last column");
  [table scrollRowToVisible:100];
  look(@"up, at the last column");
  [table scrollColumnToVisible:0];
  look(@"back at the first column");
  // columns made narrow bring others into sight with nothing scrolled
  for (NSTableColumn *column in table.tableColumns) column.width = column.minWidth;
  look(@"its columns narrow");
  MVSetPaneText(MVPaneTextLarge);
  look(@"in Large");
  MVSetPaneText(MVPaneTextSmall);
  look(@"in Small again");
  NSUInteger sight = [table columnIndexesInRect:table.visibleRect].count;
  MVCheck(@"data: a table of thirty columns says every cell in sight, wherever it is scrolled and however wide its columns", !first && !wrong.count, [wrong componentsJoinedByString:@"; "]);
  MVCheck(@"data: a table of thirty columns makes the cells near what is in sight, and no others", most > 0 && most <= sight + 3, [NSString stringWithFormat:@"%lu a row, %lu columns in sight", (unsigned long)most, (unsigned long)sight]);
  // a screen reader reads a row whole, its cells out of sight too
  MVTestReadsAloud(1);
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"databases/orders.db"},
               @"columns": names,
               @"rows": rows}];
  NSString *aloud = wrongIn(grid, &made);
  MVTestReadsAloud(-1);
  MVCheck(@"data: a screen reader finds each row's every cell", !aloud && made == 30, [NSString stringWithFormat:@"%lu a row %@", (unsigned long)made, aloud ?: @""]);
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

/// The most of a window's height the pane asks, its Inspector's head and foot with it: a window showing a table's rows
/// stood 684 points tall at its least, past what a 13-inch Mac has room for with the Dock shown.
static const CGFloat kAsksHigh = 520;

/// Rows of `table` whole in sight.
static NSInteger wholeRows(NSTableView *table) {
  NSRect seen = table.visibleRect;
  NSInteger whole = 0;
  for (NSInteger i = 0; i < table.numberOfRows; i++) {
    NSRect row = [table rectOfRow:i];
    if (NSMinY(row) >= NSMinY(seen) - 0.5 && NSMaxY(row) <= NSMaxY(seen) + 0.5) whole++;
  }
  return whole;
}

/// Every control of `view` that shows and is not whole in sight, a scroll view's own among them: what scrolls in one is
/// reached by scrolling it.
static void unseen(NSView *view, NSMutableArray<NSString *> *found) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  NSString *name = view.identifier ?: view.accessibilityLabel;
  // what of it the window shows, its own bounds and its holders' taken together
  NSRect seen = NSIntersectionRect(view.visibleRect, view.bounds);
  if (([view isKindOfClass:NSControl.class] || [view isKindOfClass:NSScrollView.class]) && !NSEqualRects(NSIntegralRect(seen), NSIntegralRect(view.bounds)))
    [found addObject:[NSString stringWithFormat:@"%@ %@ seen %@ of %@", view.className, name, NSStringFromRect(seen), NSStringFromSize(view.bounds.size)]];
  if (![view isKindOfClass:NSScrollView.class])
    for (NSView *sub in view.subviews) unseen(sub, found);
}

/// The window as short as it goes, the pane in the state shown: how tall the window stands, and what a person could not
/// reach in it, said in `found`: a control not whole in sight, words cut, the list with fewer than three whole rows, the
/// grid with no whole row under its head, the card with no whole line.
static CGFloat shortest(MVWindow *window, MVDataPane *pane, NSString *state, NSMutableArray<NSString *> *found) {
  NSWindow *ns = window.nsWindow;
  NSRect was = ns.frame;
  [ns setContentSize:NSMakeSize(NSWidth(ns.contentView.frame), 200)];
  MVPump(0.05);
  [ns layoutIfNeeded];
  CGFloat high = NSHeight(ns.contentView.frame);
  NSMutableArray<NSString *> *missed = [NSMutableArray array];
  unseen(pane, missed);
  MVWordsCut(pane, pane, missed);
  // the App Group's choice gives way, cut in its middle, as checkLongGroup has it: the walk reads it as cut words
  NSPopUpButton *box = [pane valueForKey:@"_containers"];
  NSString *choice = [box.titleOfSelectedItem stringByAppendingString:@" ("];
  if (box.lineBreakMode == NSLineBreakByTruncatingMiddle && [box.toolTip isEqual:box.titleOfSelectedItem]) [missed filterUsingPredicate:[NSPredicate predicateWithFormat:@"NOT SELF BEGINSWITH %@", choice]];
  MVOutline *tree = [pane valueForKey:@"_tree"];
  MVDataGrid *grid = [pane valueForKey:@"_grid"];
  NSTextView *text = [pane valueForKey:@"_text"];
  NSInteger rows = wholeRows(tree.outlineView), gridRows = wholeRows(grid.tableView);
  if (rows < MIN(3, tree.outlineView.numberOfRows)) [missed addObject:[NSString stringWithFormat:@"the list's whole rows %ld", (long)rows]];
  if (!grid.isHiddenOrHasHiddenAncestor && gridRows < MIN(1, grid.tableView.numberOfRows)) [missed addObject:@"no whole row of the grid"];
  CGFloat line = NSHeight(text.enclosingScrollView.contentView.bounds) - 2 * text.textContainerInset.height;
  if (!text.isHiddenOrHasHiddenAncestor && line < MVLineHeight(text.font) - 0.5) [missed addObject:[NSString stringWithFormat:@"the card's text %.0f high", line]];
  [found addObject:[NSString stringWithFormat:@"%@: window %.0f, pane %.0f, list %ld whole rows, grid %ld%@%@", state, high, NSHeight(pane.frame), (long)rows, (long)gridRows, missed.count ? @"; not reached: " : @"", [missed componentsJoinedByString:@" | "]]];
  [ns setFrame:was display:NO];
  [ns layoutIfNeeded];
  return missed.count ? INFINITY : high;
}

/// A window kept behind with Data shown, in the language set: its words are set as it is made.
static MVWindow *dataWindow(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"data",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  MVDataPane *pane = window.inspector.data;
  pane.reveals = NO;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [window showPane:MVPaneData];
  MVPump(0.1);
  return window;
}

/// The pane's states with most in it, in a window of their own in `turkish` or English: an app in an App Group with its
/// files in Finder, a key chosen to set, and a table's rows. The tallest the window stands at its least.
static CGFloat shortestIn(BOOL turkish, NSMutableArray<NSString *> *found) {
  MVTestTurkish(turkish);
  MVWindow *window = dataWindow();
  MVDataPane *pane = window.inspector.data;
  NSString *lang = turkish ? @"tr" : @"en";
  NSArray *groups = @[@"group.dev.app"];
  NSMutableArray *entries = [NSMutableArray array];
  for (NSString *path in @[@"Documents", @"Library", @"tmp", @"notes.json"]) [entries addObject:@{@"path": path, @"size": @"1 KB"}];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"files",
               @"app": @"dev.app",
               @"reveal": @YES,
               @"groups": groups,
               @"entries": entries}];
  CGFloat most = shortest(window, pane, [lang stringByAppendingString:@" files"], found);
  [pane choosePart:MVDataPrefs];
  NSMutableArray *prefs = [NSMutableArray array];
  for (NSString *key in @[@"greeting", @"onboarding_seen", @"launches"]) [prefs addObject:@{@"key": key, @"type": @"string", @"value": @"1"}];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"prefs",
               @"app": @"dev.app",
               @"groups": groups,
               @"files": @[@{@"name": @"dev.app", @"prefs": prefs}]}];
  [pane choose:@"p:dev.app\ngreeting"];
  most = MAX(most, shortest(window, pane, [lang stringByAppendingString:@" a key"], found));
  [pane choosePart:MVDataSql];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"sql",
               @"app": @"dev.app",
               @"groups": groups,
               @"databases": @[]}];
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"table": @{@"path": @"orders.db"},
               @"columns": @[@"id", @"title"],
               @"rows": @[@[@"1", @"milk"], @[@"2", @"bread"], @[@"3", @"tea"]]}];
  most = MAX(most, shortest(window, pane, [lang stringByAppendingString:@" a table"], found));
  [window.nsWindow orderOut:nil];
  MVTestTurkish(NO);
  return most;
}

/// The window as short as it goes with Data shown, in English and Turkish: what it asks of the window's height, and every
/// control whole in sight at it, the list's three rows, the grid's head and first row and the card's first line.
static void checkShort(void) {
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  CGFloat most = MAX(shortestIn(NO, found), shortestIn(YES, found));
  MVCheck(@"data: the pane asks no more than 520 pt of height, and every control stays reachable at that height, in English and Turkish", most <= kAsksHigh, [found componentsJoinedByString:@"; "]);
}

/// In Turkish, an app in an App Group of a long name: the Inspector keeps its least width, the choice's title giving way, and
/// the name is whole under the pointer and in its menu.
static void checkLongGroup(void) {
  MVTestTurkish(YES);
  MVWindow *window = dataWindow();
  MVInspectorAt(window, MVInspectorWidth);
  MVDataPane *pane = window.inspector.data;
  NSString *group = @"group.com.example.shopping.widgets.shared";
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"files",
               @"app": @"dev.app",
               @"groups": @[group],
               @"entries": @[]}];
  NSPopUpButton *box = [pane valueForKey:@"_containers"];
  [box selectItemAtIndex:1];
  [box sendAction:box.action to:box.target];
  [window.nsWindow layoutIfNeeded];
  NSString *whole = MVFormat(@"App Group %@", @[group]);
  CGFloat wide = NSWidth(window.inspector.frame);
  MVCheck(@"data: in Turkish, an app in an App Group of a long name leaves the Inspector at 320 points, the name whole under the pointer and in the menu", wide <= MVInspectorWidth + 0.5 && [box.toolTip isEqual:whole] && [box.itemTitles containsObject:whole] && !box.isHiddenOrHasHiddenAncestor, [NSString stringWithFormat:@"Inspector %.0f, choice %.0f of %.0f; tooltip %@; menu %@", wide, NSWidth(box.frame), box.intrinsicContentSize.width, box.toolTip, [box.itemTitles componentsJoinedByString:@" | "]]);
  // and a file of a long name, chosen, as what Save names
  NSString *file = @"com.example.shopping.widgets.shared-2026-12-24T18-30-00.sqlite3-journal";
  [pane show:@{@"op": @"answer",
               @"name": @"data",
               @"part": @"files",
               @"app": @"dev.app",
               @"entries": @[@{@"path": file,
                               @"bytes": @12}]}];
  NSButton *save = [pane valueForKey:@"_pull"], *add = [pane valueForKey:@"_push"];
  [window.nsWindow layoutIfNeeded];
  CGFloat all = NSWidth(window.inspector.frame), saveAll = NSWidth(save.frame) - save.intrinsicContentSize.width, addWhole = NSWidth(add.frame) - add.intrinsicContentSize.width;
  [pane choose:[@"f:" stringByAppendingString:file]];
  [window.nsWindow layoutIfNeeded];
  wide = NSWidth(window.inspector.frame);
  MVCheck(@"data: in Turkish its two buttons are whole at 320 points, and a file of a long name, chosen, is cut in Save's middle and widens nothing", all <= MVInspectorWidth + 0.5 && saveAll > -1 && addWhole > -1 && wide <= MVInspectorWidth + 0.5, [NSString stringWithFormat:@"Inspector %.0f, Save %+.0f, Add %+.0f; a long name chosen, Inspector %.0f", all, saveAll, addWhole, wide]);
  [window.nsWindow orderOut:nil];
  MVTestTurkish(NO);
}

/// Two folders whose names are one accent spelt two ways, as Android's file system can hold them: each has its own file.
static void checkAccents(void) {
  MVDataPane *pane = [[MVDataPane alloc] initWithFrame:NSMakeRect(0, 0, 320, 600)];
  [pane show:@{@"op": @"answer",
               @"part": @"files",
               @"app": @"dev.app",
               @"entries": @[@{@"path": @"caf\u00e9",
                               @"folder": @YES,
                               @"files": @1},
                             @{@"path": @"cafe\u0301",
                               @"folder": @YES,
                               @"files": @1},
                             @{@"path": @"caf\u00e9/a"}, @{@"path": @"cafe\u0301/b"}]}];
  NSArray<MVOutlineRow *> *rows = ((MVOutline *)[pane valueForKey:@"_tree"]).rows;
  MVCheck(@"data: a folder holds its own files alone, though another's name differs but in how its accent is spelt", rows.count == 2 && rows[0].children.count == 1 && rows[1].children.count == 1, [[rows valueForKey:@"children"] description]);
}

void MVCheckDataBig(MVWindow *window, MVDataPane *pane) {
  MVCheckDataTrust(window, pane);
  checkAccents();
  checkBigTree(window, pane);
  checkWideTable(pane);
  checkBigGrid(window, pane);
  checkCsv(window, pane);
  checkWrites(pane);
  checkShort();
  checkLongGroup();
}
