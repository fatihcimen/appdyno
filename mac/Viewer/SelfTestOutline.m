// The outline the Data and Views panes list a tree in, in a window kept behind: what stands open and what is chosen kept
// as the rows are told again, by their keys; a filter that shows what holds its words whole, under the rows it stands in;
// ⌥ with a triangle opening all under it; rows of one height however deep, thousands told within a hitch; one row told
// in, let go or drawn again with no other read again; and a height and a view of their own for each row.
#import "Outline.h"
#import "OutlineView.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// A folder of `count` files, each `name/file N`, and a folder in it as deep as `deep`, under a row keyed `name`.
static MVOutlineRow *folder(NSString *name, NSUInteger count, NSUInteger deep) {
  MVOutlineRow *row = [MVOutlineRow rowKeyed:name title:name.lastPathComponent detail:[NSString stringWithFormat:@"%lu files", (unsigned long)count] symbol:@"folder"];
  NSMutableArray<MVOutlineRow *> *under = [NSMutableArray array];
  for (NSUInteger i = 0; i < count; i++) [under addObject:[MVOutlineRow rowKeyed:[NSString stringWithFormat:@"%@/file %lu", name, (unsigned long)i] title:[NSString stringWithFormat:@"file %lu", (unsigned long)i] detail:@"26 B" symbol:@"doc"]];
  if (deep) [under addObject:folder([name stringByAppendingString:@"/deeper"], 1, deep - 1)];
  row.children = under;
  return row;
}

/// A view tree `deep` deep, `fan` views in each, as a big app's screen reads: each view that holds others, in `open`.
static MVOutlineRow *viewTree(NSString *key, NSUInteger deep, NSUInteger fan, NSMutableSet<NSString *> *open) {
  MVOutlineRow *row = [MVOutlineRow rowKeyed:key title:@"UIView" detail:key symbol:@"rectangle"];
  if (!deep) return row;
  [open addObject:key];
  NSMutableArray<MVOutlineRow *> *under = [NSMutableArray arrayWithCapacity:fan];
  for (NSUInteger i = 0; i < fan; i++) [under addObject:viewTree([NSString stringWithFormat:@"%@/%lu", key, (unsigned long)i], deep - 1, fan, open)];
  row.children = under;
  return row;
}

static NSArray<MVOutlineRow *> *tree(NSUInteger extra) {
  return @[folder(@"Documents", 2 + extra, 0), folder(@"Library", 1, 3), [MVOutlineRow rowKeyed:@"notes.json" title:@"notes.json" detail:@"1 KB" symbol:@"doc"]];
}

static NSArray<NSString *> *shownKeys(MVOutline *outline) {
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  for (NSInteger i = 0; i < outline.outlineView.numberOfRows; i++) [keys addObject:((MVOutlineRow *)[outline.outlineView itemAtRow:i]).key];
  return keys;
}

/// Where the triangle of a row stands in its window.
static NSPoint triangleOf(MVOutline *outline, NSString *key) {
  NSOutlineView *view = outline.outlineView;
  for (NSInteger i = 0; i < view.numberOfRows; i++)
    if ([((MVOutlineRow *)[view itemAtRow:i]).key isEqual:key]) {
      NSRect at = [view convertRect:[view frameOfOutlineCellAtRow:i] toView:nil];
      return NSMakePoint(NSMidX(at), NSMidY(at));
    }
  return NSZeroPoint;
}

static void checkKept(MVOutline *outline, NSMutableArray<NSString *> *told) {
  outline.rows = tree(0);
  MVCheck(@"outline: told its rows, it shows the top ones closed, each of one height", [shownKeys(outline) isEqual:(@[@"Documents", @"Library", @"notes.json"])] && NSHeight([outline.outlineView rectOfRow:0]) == NSHeight([outline.outlineView rectOfRow:2]), shownKeys(outline).description);
  [outline.outlineView expandItem:[outline.outlineView itemAtRow:0]];
  [outline selectKey:@"Documents/file 1"];
  [told removeAllObjects];
  // told again, as a read of the screen or a change of the app's files tells it: new rows, the same keys, one more file
  outline.rows = tree(1);
  BOOL open = [outline.expanded isEqual:[NSSet setWithObject:@"Documents"]] && [outline.outlineView isItemExpanded:[outline.outlineView itemAtRow:0]];
  MVCheck(@"outline: told new rows, what a person opened stays open, what they chose stays chosen, and no choice is told of it", open && [outline.selected.key isEqual:@"Documents/file 1"] && !told.count && [shownKeys(outline) containsObject:@"Documents/file 2"], [NSString stringWithFormat:@"open %@, chosen %@, told %@", outline.expanded, outline.selected.key, told]);
  [outline selectKey:@"Library/deeper/deeper/file 0"];
  MVCheck(@"outline: a row chosen by its key opens the rows over it, which stay open, and stands in sight", [outline.selected.key isEqual:@"Library/deeper/deeper/file 0"] && [outline.expanded containsObject:@"Library/deeper"] && NSContainsRect(outline.contentView.documentVisibleRect, [outline.outlineView rectOfRow:outline.outlineView.selectedRow]), [NSString stringWithFormat:@"%@ %@", outline.selected.key, outline.expanded]);
}

/// What a list of thousands is narrowed by finds what a text folded holds, a dotless i too, which no search that takes a
/// text as it stands gives for an i.
static void checkHolds(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray<NSString *> *pair in @[@[@"INFO", @"info"], @[@"ISTANBUL", @"istanbul"], @[@"İstanbul", @"ISTANBUL"], @[@"Çağrı", @"cagri"], @[@"BAŞARISIZ", @"başarısız"], @[@"ilk", @"ılk"], @[@"Tapped Item 8", @"item 8"], @[@"Item 8", @"8 item"], @[@"sığ", @"sig 1"], @[@"", @"a"]]) {
    NSString *words = MVFolded(pair[1]);
    if (MVHoldsFolded(pair[0], words) != [MVFolded(pair[0]) containsString:words]) [wrong addObject:[pair componentsJoinedByString:@" / "]];
  }
  MVCheck(@"outline: a text searched as it stands holds what it holds folded, a dotless i too", !wrong.count && !MVHoldsFolded(nil, @"a"), [wrong componentsJoinedByString:@", "]);
}

static void checkFilter(MVOutline *outline) {
  checkHolds();
  NSSet *before = outline.expanded;
  outline.filter = @"FILE 1";
  NSArray *found = shownKeys(outline);
  MVCheck(@"outline: a filter shows the rows that hold its words in any case, each under the rows it stands in, all open", [found isEqual:(@[@"Documents", @"Documents/file 1"])], found.description);
  outline.filter = @"documents";
  NSArray *whole = shownKeys(outline);
  MVCheck(@"outline: a row that holds the filter's words shows whole, all it holds open under it", [whole isEqual:(@[@"Documents", @"Documents/file 0", @"Documents/file 1", @"Documents/file 2"])], whole.description);
  outline.filter = @"";
  MVCheck(@"outline: the filter emptied, the rows are open again as the person left them, and the row chosen is chosen", [outline.expanded isEqual:before] && [outline.selected.key isEqual:@"Library/deeper/deeper/file 0"], [NSString stringWithFormat:@"%@ against %@", outline.expanded, before]);
  // another app's rows: what it had open is let go, as the parent says, and what it says to open opens
  outline.expanded = [NSSet setWithObject:@"Documents"];
  MVCheck(@"outline: told which rows stand open, those alone do", [shownKeys(outline) isEqual:(@[@"Documents", @"Documents/file 0", @"Documents/file 1", @"Documents/file 2", @"Library", @"notes.json"])], shownKeys(outline).description);
}

static void checkAll(MVOutline *outline, NSWindow *window) {
  outline.rows = tree(0);
  for (MVOutlineRow *row in outline.rows) [outline.outlineView collapseItem:row collapseChildren:YES];
  NSArray<NSString *> *all = @[@"Library", @"Library/deeper", @"Library/deeper/deeper", @"Library/deeper/deeper/deeper"];
  // ⌥ held on the triangle opens all under it, as on any Mac: by a real click where this macOS gives a button in a row
  // one, as it may where it gives the row none
  [window displayIfNeeded];
  MVRealClickHolding(window, triangleOf(outline, @"Library"), kCGEventFlagMaskAlternate);
  MVCheckRowButtonClick(@"outline: a click on a triangle with ⌥ held opens all the row holds", [outline.expanded isEqual:[NSSet setWithArray:all]], outline.expanded.description);
  // what that click asks of the outline, where this test's click reaches no button in a row: each row it opens is kept open
  [outline.outlineView expandItem:outline.rows[1] expandChildren:YES];
  outline.rows = tree(0);
  MVCheck(@"outline: all a row holds opened at once stays open as the rows are told again", [outline.expanded isEqual:[NSSet setWithArray:all]] && outline.shown == 3 + 1 + 1 + 1 + 1 + 1 + 1 + 1, [NSString stringWithFormat:@"%@, %lu shown", outline.expanded, (unsigned long)outline.shown]);
}

static void checkMany(MVOutline *outline, NSWindow *window) {
  // thirty deep, as a big app's views go: past the deepest a row steps in, it stands where that one does
  outline.rows = @[folder(@"deep", 0, 30)];
  [outline.outlineView expandItem:outline.rows[0] expandChildren:YES];
  [window layoutIfNeeded];
  NSInteger last = outline.outlineView.numberOfRows - 1, at8 = 0;
  while (at8 < last && [outline.outlineView levelForRow:at8] < 8) at8++;
  NSRect deepest = [outline.outlineView frameOfCellAtColumn:0 row:last], eighth = [outline.outlineView frameOfCellAtColumn:0 row:at8];
  MVCheck(@"outline: a row thirty deep steps in no further than the eighth, its words with the room", NSMinX(deepest) == NSMinX(eighth) && NSWidth(deepest) > NSWidth(outline.bounds) / 2, [NSString stringWithFormat:@"%@ against %@", NSStringFromRect(deepest), NSStringFromRect(eighth)]);
  // 3,000 rows in folders of 100, all open, told as a big app's container or screen is
  NSMutableArray<MVOutlineRow *> *many = [NSMutableArray array];
  for (NSUInteger i = 0; i < 30; i++) [many addObject:folder([NSString stringWithFormat:@"folder %lu", (unsigned long)i], 99, 0)];
  double first = MVShownMs(window, ^{
    outline.rows = many;
    for (MVOutlineRow *row in many) [outline.outlineView expandItem:row];
  });
  double again = MVShownMs(window, ^{
    outline.rows = [many copy];
  });
  double filtered = MVShownMs(window, ^{
    outline.filter = @"file 98";
  });
  MVCheck(@"outline: of 3,000 rows in 30 folders, a filter shows each folder's one row that holds its words", outline.shown == 60, @(outline.shown).stringValue);
  outline.filter = nil;
  // a screen of 3,280 views seven deep, its 1,093 that hold others all open, as a person left them, told anew
  NSMutableSet<NSString *> *open = [NSMutableSet set];
  NSArray<MVOutlineRow *> *views = @[viewTree(@"v", 7, 3, open)];
  double reopened = MVShownMs(window, ^{
    outline.rows = views;
    outline.expanded = open;
  });
  MVCheck(@"outline: a view tree of 3,280 rows, all open as a person left them, stands open as told anew", outline.shown == 3280, @(outline.shown).stringValue);
  MVJudgeTime(@"speed: 3,000 rows of an outline told, opened, told again and filtered, and a tree of 3,280 told open, each within a hitch", first < 100 && again < 100 && filtered < 100 && reopened < 100, [NSString stringWithFormat:@"opened %.1f ms, told again %.1f ms, filtered %.1f ms, the tree %.1f ms", first, again, filtered, reopened]);
}

static NSUInteger reloads(MVOutline *outline) {
  return [[outline.outlineView valueForKey:@"reloads"] unsignedIntegerValue];
}

/// What a row's line says now.
static NSString *lineOf(MVOutline *outline, NSInteger row) {
  NSTableCellView *cell = [outline.outlineView viewAtColumn:0 row:row makeIfNecessary:YES];
  return [NSString stringWithFormat:@"%@ %@", cell.textField.stringValue, [[cell valueForKey:@"detail"] stringValue]];
}

/// One row told in and one let go where thousands stand, as an AI client's newest call comes and its oldest goes: what
/// stands open and chosen holds by key, the rows shown are right, and no row is read again but those; under a filter, the
/// rows told again; a row drawn again as it says now, a filter's copy too; and a row opened or closed on the outline
/// straight kept as open or closed. One row told in under an open row of 5,000 is timed.
static void checkOneRow(MVOutline *outline, NSWindow *window) {
  outline.filter = nil;
  outline.rows = tree(0);
  outline.expanded = [NSSet setWithObject:@"Documents"];
  [outline selectKey:@"Documents/file 1"];
  NSUInteger before = reloads(outline);
  MVOutlineRow *newest = [MVOutlineRow rowKeyed:@"Documents/file 9" title:@"file 9" detail:@"1 B" symbol:@"doc"];
  [outline insertRows:@[newest] atIndexes:[NSIndexSet indexSetWithIndex:0] under:@"Documents"];
  [outline removeRowsKeyed:@[@"Documents/file 0"]];
  NSArray<NSString *> *keys = shownKeys(outline);
  MVCheck(@"outline: a row told in first under an open row and the oldest let go: open and chosen hold by key, and no row is read again", [keys isEqual:(@[@"Documents", @"Documents/file 9", @"Documents/file 1", @"Library", @"notes.json"])] && [outline.selected.key isEqual:@"Documents/file 1"] && [outline.expanded isEqual:[NSSet setWithObject:@"Documents"]] && outline.shown == 5 && reloads(outline) == before && [[outline.rows[0].children valueForKey:@"key"] isEqual:(@[@"Documents/file 9", @"Documents/file 1"])], [NSString stringWithFormat:@"%@, chosen %@, open %@, %lu read again", keys, outline.selected.key, outline.expanded, (unsigned long)(reloads(outline) - before)]);
  newest.detail = @"2 B";
  [outline reloadRowKeyed:newest.key];
  [outline removeRowsKeyed:@[@"Documents/file 1"]];
  MVCheck(@"outline: a row drawn again says what it says now, and the row chosen let go leaves none chosen", [lineOf(outline, 1) isEqual:@"file 9 2 B"] && !outline.selected && reloads(outline) == before, lineOf(outline, 1));
  MVOutlineRow *library = outline.rows[1];
  [outline.outlineView expandItem:library];
  BOOL opened = [outline.expanded containsObject:@"Library"];
  [outline.outlineView collapseItem:library];
  MVCheck(@"outline: a row opened and closed on the outline straight is kept open, then closed", opened && ![outline.expanded containsObject:@"Library"], outline.expanded.description);
  // under a filter: told again, a new row shown where it holds the words, and a filter's copy drawn as its row says now
  outline.filter = @"file 1";
  [outline insertRows:@[[MVOutlineRow rowKeyed:@"Documents/file 10" title:@"file 10" detail:@"3 B" symbol:@"doc"], [MVOutlineRow rowKeyed:@"Documents/notes" title:@"notes" detail:@"4 B" symbol:@"doc"]] atIndexes:[NSIndexSet indexSetWithIndexesInRange:NSMakeRange(0, 2)] under:@"Documents"];
  outline.rows[0].detail = @"3 files";
  [outline reloadRowKeyed:@"Documents"];
  NSArray<NSString *> *found = shownKeys(outline);
  MVCheck(@"outline: under a filter a row told in shows where it holds the words, and a row's copy says what its row says now", [found containsObject:@"Documents/file 10"] && ![found containsObject:@"Documents/notes"] && [lineOf(outline, 0) isEqual:@"Documents 3 files"], [NSString stringWithFormat:@"%@: %@", found, lineOf(outline, 0)]);
  [outline removeRowsKeyed:@[@"Documents/file 10", @"Documents/notes"]];
  outline.filter = nil;
  MVCheck(@"outline: rows let go under a filter are gone from the rows, and what was open is open again", [shownKeys(outline) isEqual:(@[@"Documents", @"Documents/file 9", @"Library", @"notes.json"])], shownKeys(outline).description);
  // a run of 5,000 calls, open, and its newest call told in first
  outline.rows = @[folder(@"run", 5000, 0)];
  outline.expanded = [NSSet setWithObject:@"run"];
  [outline selectKey:@"run/file 4999"];
  before = reloads(outline);
  MVOutlineRow *call = [MVOutlineRow rowKeyed:@"run/file new" title:@"file new" detail:@"1 B" symbol:@"doc"];
  double one = MVShownMs(window, ^{
    [outline insertRows:@[call] atIndexes:[NSIndexSet indexSetWithIndex:0] under:@"run"];
  });
  double whole = MVShownMs(window, ^{
    outline.rows = outline.rows;
  });
  MVCheck(@"outline: a row told in under an open row of 5,000 stands first, the chosen one chosen, none read again", outline.shown == 5002 && [shownKeys(outline)[1] isEqual:@"run/file new"] && [outline.selected.key isEqual:@"run/file 4999"] && reloads(outline) == before + 1, [NSString stringWithFormat:@"%lu shown, %@ chosen", (unsigned long)outline.shown, outline.selected.key]);
  MVJudgeTime(@"speed: one row told in under an open row of 5,000 in an outline, within a frame", one < 16, [NSString stringWithFormat:@"one row %.1f ms, all told again %.1f ms", one, whole]);
}

/// A row's detail and symbol are quiet on the pane, and its row chosen, in the ink of its name, which was the weaker of the
/// two: the pane's own, or what AppKit gives the keyboard's selection, posed as key with the outline first. The symbol in the detail's
/// colour each time: in the quiet one, the detail's 4.5:1 is the symbol's 3:1 and more, where the system's secondary
/// label colour gave it 2.5.
static void checkShade(MVOutline *outline, MVOffscreenWindow *window) {
  NSOutlineView *view = outline.outlineView;
  outline.filter = nil;
  outline.rows = tree(0);
  outline.expanded = [NSSet set];
  [window layoutIfNeeded];
  MVOutlineCell *cell = [view viewAtColumn:0 row:2 makeIfNecessary:YES];
  __block BOOL symbol = cell.imageView.image != nil, named = YES;
  NSColor * (^seen)(void) = ^NSColor * {
    symbol = symbol && [cell.imageView.contentTintColor isEqual:cell.detail.textColor];
    // the name in the pane's ink on the pane, and in the detail's in a chosen row
    BOOL chosen = ((NSTableRowView *)cell.superview).selected;
    named = named && [MVColorParts(cell.textField.textColor) isEqual:MVColorParts(chosen ? cell.detail.textColor : MVInkColor())];
    return cell.detail.textColor;
  };
  NSString *quiet = MVColorParts(MVQuietColor()), *ink = MVColorParts(MVInkColor()), *before = MVColorParts(seen());
  MVChooseRowForSetUp(outline, @"notes.json");
  MVPump(0.05);
  NSColor *away = seen();
  // the row told its selection is the keyboard's, as AppKit tells it in a key window: a test's window behind the app,
  // posing as key, is never drawn as one
  NSTableRowView *row = [view rowViewAtRow:2 makeIfNecessary:NO];
  row.emphasized = YES;
  BOOL emphasized = row.emphasized;
  NSColor *key = seen();
  row.emphasized = NO;
  NSColor *back = seen();
  [outline selectKey:nil];
  MVPump(0.05);
  NSString *after = MVColorParts(seen());
  BOOL right = symbol && named && [before isEqual:quiet] && [MVColorParts(away) isEqual:ink] && emphasized && [key isEqual:NSColor.alternateSelectedControlTextColor] && [MVColorParts(back) isEqual:ink] && [after isEqual:quiet];
  MVCheck(@"outline: a row's detail and symbol are quiet on the pane, and chosen, in the ink of its name, the pane's own, or the selection's with the row emphasized as AppKit does in a key window", right, [NSString stringWithFormat:@"symbol along %d, name along %d; %@, chosen %@, key %@ (emphasized %d), not %@, let go %@", symbol, named, before, away, key, emphasized, back, after]);
}

/// Rows taller than its own, each a view of its own: what the AI Client's runs ask of it, in an outline of their own.
static void checkMade(NSWindow *window) {
  NSView *was = window.contentView;
  MVOutline *made = [[MVOutline alloc] initWithFrame:was.frame];
  made.rowHeight = 38;
  made.viewFor = ^NSView *(MVOutlineRow *row) {
    NSTextField *own = [NSTextField labelWithString:row.key];
    own.identifier = @"ownRow";
    return own;
  };
  window.contentView = made;
  made.rows = tree(0);
  [window layoutIfNeeded];
  NSTextField *first = [made.outlineView viewAtColumn:0 row:0 makeIfNecessary:YES];
  MVCheck(@"outline: a row height set before its rows stands for each of them, and reads back", made.rowHeight == 38 && NSHeight([made.outlineView rectOfRow:2]) == 38, [NSString stringWithFormat:@"%.0f, a row %.0f", made.rowHeight, NSHeight([made.outlineView rectOfRow:2])]);
  made.filter = @"file 1";
  NSTextField *over = [made.outlineView viewAtColumn:0 row:0 makeIfNecessary:YES], *found = [made.outlineView viewAtColumn:0 row:1 makeIfNecessary:YES];
  NSString *said = [NSString stringWithFormat:@"%@ | %@ | %@", first.stringValue, over.stringValue, found.stringValue];
  MVCheck(@"outline: a view of its own stands in each row's place, and under a filter has the key of the row it copies", [first.identifier isEqual:@"ownRow"] && [said isEqual:@"Documents | Documents | Documents/file 1"], said);
  window.contentView = was;
}

void MVCheckOutline(void) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 420) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVOutline *outline = [[MVOutline alloc] initWithFrame:window.contentView.bounds];
  window.contentView = outline;
  NSMutableArray<NSString *> *told = [NSMutableArray array];
  outline.onSelect = ^(MVOutlineRow *row) {
    [told addObject:row.key ?: @"none"];
  };
  MVPresent(window, MVShowBehind);
  checkKept(outline, told);
  checkFilter(outline);
  checkAll(outline, window);
  checkMany(outline, window);
  checkOneRow(outline, window);
  checkShade(outline, window);
  checkMade(window);
  [window close];
}
