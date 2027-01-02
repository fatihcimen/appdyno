// Parts the panes share, each checked by itself: what a pane with nothing read yet says in the middle of its room, and Copy
// of a list's, an outline's and a grid's rows, by ⌘C as Edit › Copy routes it and by a row's own menu.
#import "DataGrid.h"
#import "DataPane.h"
#import "EmptyState.h"
#import "List.h"
#import "Outline.h"
#import "PaneHead.h"
#import "Place.h"
#import "RowCopy.h"
#import "SelfTest.h"
#import "SelfTestColumn.h"
#import "SelfTestNetworkCompare.h"
#import "WindowParts.h"
#import "Words.h"

/// A window never shown, its content `wide` points across, holding `view` from its top edge to edge.
static NSWindow *holding(NSView *view, CGFloat wide) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, wide, 400) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
  window.releasedWhenClosed = NO;
  view.translatesAutoresizingMaskIntoConstraints = NO;
  [window.contentView addSubview:view];
  [NSLayoutConstraint activateConstraints:@[
    [view.topAnchor constraintEqualToAnchor:window.contentView.topAnchor],
    [view.leadingAnchor constraintEqualToAnchor:window.contentView.leadingAnchor],
    [view.trailingAnchor constraintEqualToAnchor:window.contentView.trailingAnchor],
  ]];
  [window layoutIfNeeded];
  return window;
}

/// Every button of a place in sight under `view` that stands out from the rest: filled, or on a tint of its own.
static void standOut(NSView *view, NSMutableArray<NSString *> *names, NSMutableArray<NSString *> *filled) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  if ([view isKindOfClass:MVAccentButton.class]) {
    MVAccentButton *button = (MVAccentButton *)view;
    if (!button.quiet || button.hue) [names addObject:button.identifier ?: button.title];
    if (!button.quiet) [filled addObject:button.identifier ?: button.title];
  }
  for (NSView *inside in view.subviews) standOut(inside, names, filled);
}

/// What a person came to a pane for is told from the rest by its look: its main act alone is on the accent's tint, and no
/// pane has two that stand out. Compare, Set and Install… read as every other button did.
static void checkMainActs(void) {
  NSButton *main = MVPlaceMain(@"Compare", @"mainAct", NSApp, @selector(terminate:));
  MVCheck(@"buttons: a pane's main act is on the accent's tint, no filled one", ((MVAccentButton *)main).quiet && [[((MVAccentButton *)main).hue colorUsingColorSpace:NSColorSpace.sRGBColorSpace] isEqual:[MVAccent() colorUsingColorSpace:NSColorSpace.sRGBColorSpace]], nil);
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"acts",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1100, 800)];
  NSMutableArray<NSString *> *many = [NSMutableArray array], *found = [NSMutableArray array], *filled = [NSMutableArray array];
  for (NSInteger pane = 0; pane < MVPanes; pane++) {
    [window showPane:pane];
    MVPump(0.05);
    // the Apps pane adds Install… a pass or two after its list, which a busy Mac takes longer over
    if (pane == MVPaneApps) MVPumpUntil(3, ^BOOL {
      return MVFindControl([window.inspector madePane:pane], @"appInstall") != nil;
    });
    NSMutableArray<NSString *> *names = [NSMutableArray array];
    standOut([window.inspector madePane:pane], names, filled);
    [found addObjectsFromArray:names];
    if (names.count > 1) [many addObject:[names componentsJoinedByString:@" and "]];
  }
  BOOL those = [found containsObject:@"designCompare"] && [found containsObject:@"appInstall"];
  [window.nsWindow orderOut:nil];
  MVCheck(@"buttons: no pane has two acts that stand out, and Compare and Install… do", !many.count && those, [NSString stringWithFormat:@"%@ | %@", [many componentsJoinedByString:@"; "], [found componentsJoinedByString:@", "]]);
  // the filled one is the window's: the strip's Hand Back stood beside a filled Record, and neither was the main one
  MVCheck(@"buttons: no pane beside a device fills one", !filled.count, [filled componentsJoinedByString:@", "]);
}

/// A pane with nothing read yet: one empty state in the middle of its room, the wheel turning where it waits, nothing cut, in
/// both languages. Eight looks stood for it, three of them a small line at the top of an empty pane.
static void checkEmptyStates(void) {
  const struct {
    NSInteger pane;
    const char *name;
    BOOL waits;
  } empties[] = {{MVPaneLogs, "logNone", YES}, {MVPaneData, "dataNone", YES}, {MVPaneAccessibility, "auditNone", YES}, {MVPaneViews, "viewsNone", YES}, {MVPaneApps, "appsNone", YES}, {MVPaneActivity, "activityNone", NO}};
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"empty",
                        @"look": @{@"controls": @[@"home"]}}];
    [window.nsWindow setContentSize:NSMakeSize(1100, 800)];
    for (size_t i = 0; i < sizeof empties / sizeof empties[0]; i++) {
      [window showPane:empties[i].pane];
      MVPump(0.1);
      NSInteger shown = empties[i].pane;
      NSString *named = @(empties[i].name);
      // a pane new to its window has no room before a pass or two, which a slow Mac takes longer over
      MVPumpUntil(3, ^BOOL {
        [window.nsWindow layoutIfNeeded];
        return NSWidth(MVFindNamed([window.inspector madePane:shown], named).bounds) > 0;
      });
      NSView *pane = [window.inspector madePane:shown];
      MVEmptyState *none = (MVEmptyState *)MVFindNamed(pane, named);
      NSRect at = [none convertRect:none.bounds toView:pane];
      NSMutableArray<NSString *> *cut = [NSMutableArray array];
      if (none) MVWordsCut(none, none, cut);
      BOOL middle = fabs(NSMidX(at) - NSMidX(pane.bounds)) <= 1 && NSWidth(at) <= 240.5;
      if (!none || none.isHiddenOrHasHiddenAncestor || !none.title.stringValue.length || none.waits != empties[i].waits || !middle || cut.count) [wrong addObject:[NSString stringWithFormat:@"%s%@: %@ “%@”, waits %d, cut %@", empties[i].name, turkish.boolValue ? @" in Turkish" : @"", NSStringFromRect(at), none.title.stringValue, none.waits, [cut componentsJoinedByString:@", "]]];
    }
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"empty state: a pane with nothing read has one, in the middle of its room, that says what it waits for, whole", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// What ⌘C copies with the list's table first in its window, as Edit › Copy reaches it; and its row's menu's Copy.
static NSString *copied(NSView *list, NSTableView *table) {
  [list.heightAnchor constraintEqualToConstant:200].active = YES;
  NSWindow *window = holding(list, 320);
  [window makeFirstResponder:table];
  [MVPlaceBoard() clearContents];
  BOOL sent = [window.firstResponder tryToPerform:@selector(copy:) with:nil];
  NSString *keyed = [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @"";
  NSMenuItem *item = table.menu.itemArray.firstObject;
  [MVPlaceBoard() clearContents];
  BOOL valid = [(id<NSMenuItemValidation>)item.target validateMenuItem:item];
  [NSApp sendAction:item.action to:item.target from:item];
  NSString *menu = [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @"";
  [window close];
  return [NSString stringWithFormat:@"%d %@ | %@ %d %@", sent, keyed, item.title, valid, menu];
}

/// Two apps' rows, with the list's Copy menu.
static MVList *twoApps(void) {
  MVList *list = [MVList new];
  MVRow *settings = [MVRow new], *photos = [MVRow new];
  settings.title = @"Settings";
  settings.detail = @"com.apple.Preferences";
  settings.key = @"a";
  photos.title = @"Photos";
  photos.detail = @"";
  photos.key = @"b";
  list.rows = @[settings, photos];
  list.rowMenu = MVCopyMenu(list);
  return list;
}

static void checkCopy(void) {
  NSString *lines = @"Settings  com.apple.Preferences\nPhotos";
  MVList *list = twoApps();
  NSTableView *table = (NSTableView *)list.documentView;
  [table selectRowIndexes:[NSIndexSet indexSetWithIndexesInRange:NSMakeRange(0, 2)] byExtendingSelection:NO];
  NSString *want = [NSString stringWithFormat:@"1 %@ | %@ 1 %@", lines, MVWord(@"Copy"), lines];
  NSString *got = copied(list, table);
  MVCheck(@"copy: ⌘C and a row's Copy copy a list's rows chosen, each as its line reads", [got isEqual:want], got);
  MVOutline *outline = [MVOutline new];
  MVOutlineRow *folder = [MVOutlineRow rowKeyed:@"f" title:@"Library" detail:@"20 MB" symbol:nil];
  folder.children = @[[MVOutlineRow rowKeyed:@"f/a" title:@"a.png" detail:@"10 KB" symbol:nil]];
  outline.rows = @[folder];
  outline.outlineView.menu = MVCopyMenu(outline);
  [outline selectKey:@"f/a"];
  got = copied(outline, outline.outlineView);
  MVCheck(@"copy: ⌘C and a row's Copy copy an outline's row chosen, as its line reads", [got isEqual:[NSString stringWithFormat:@"1 a.png  10 KB | %@ 1 a.png  10 KB", MVWord(@"Copy")]], got);
  MVDataGrid *grid = [MVDataGrid new];
  [grid showColumns:@[@"id", @"note"] rows:@[@[@"1", @"milk"], @[@"2", NSNull.null]]];
  [grid.tableView selectRowIndexes:[NSIndexSet indexSetWithIndex:1] byExtendingSelection:NO];
  got = copied(grid, grid.tableView);
  MVCheck(@"copy: ⌘C and a row's Copy copy a grid's rows chosen, a tab between their fields", [got isEqual:[NSString stringWithFormat:@"1 2\t | %@ 1 2\t", MVWord(@"Copy")]], got);
  [grid.tableView deselectAll:nil];
  NSMenuItem *item = grid.tableView.menu.itemArray.firstObject;
  MVCheck(@"copy: with no row chosen, Copy is not offered", ![(id<NSMenuItemValidation>)grid validateMenuItem:item], nil);
}

/// A row's menu opened on a row not chosen: its Copy copies that row; the menu put away, as AppKit puts it away, and
/// another chosen, ⌘C copies the one chosen. And an outline whose pane makes its own menu leaves Copy to that pane, as
/// Activity copies its runs.
static void checkCopyAfterMenu(void) {
  MVList *list = twoApps();
  NSTableView *table = (NSTableView *)list.documentView;
  [list.heightAnchor constraintEqualToConstant:200].active = YES;
  NSWindow *window = holding(list, 320);
  [window layoutIfNeeded];
  NSRect first = [table rectOfRow:0];
  NSPoint at = [table convertPoint:NSMakePoint(NSMidX(first), NSMidY(first)) toView:nil];
  NSMenu *menu = [table menuForEvent:[NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
  NSInteger opened = table.clickedRow;
  [MVPlaceBoard() clearContents];
  [NSApp sendAction:@selector(copy:) to:list from:menu.itemArray.firstObject];
  NSString *fromMenu = [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @"";
  [NSNotificationCenter.defaultCenter postNotificationName:NSMenuDidEndTrackingNotification object:menu];
  // AppKit forgets the row some 0.06 s after the menu is gone
  MVPumpUntil(1, ^BOOL {
    return table.clickedRow < 0;
  });
  NSInteger after = table.clickedRow;
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:1] byExtendingSelection:NO];
  [window makeFirstResponder:table];
  [MVPlaceBoard() clearContents];
  [window.firstResponder tryToPerform:@selector(copy:) with:nil];
  NSString *keyed = [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @"";
  [window close];
  MVCheck(@"copy: a row's menu copies the row it opened on, and put away leaves ⌘C to the row chosen", opened == 0 && [fromMenu isEqual:@"Settings  com.apple.Preferences"] && [keyed isEqual:@"Photos"], [NSString stringWithFormat:@"opened on %ld, menu %@; put away, clicked %ld, ⌘C %@", (long)opened, fromMenu, (long)after, keyed]);
  MVOutline *own = [MVOutline new], *theirs = [MVOutline new];
  own.outlineView.menu = MVCopyMenu(own);
  theirs.outlineView.menu = [NSMenu new];
  MVCheck(@"copy: an outline copies its rows where its menu is the Copy made for it, and leaves Copy to a pane with its own menu", [own respondsToSelector:@selector(copy:)] && ![theirs respondsToSelector:@selector(copy:)], nil);
}

/// The field that narrows a pane's list is one part: it says Filter in each, in the panes' own quiet ink, where two said
/// Search and the system's placeholder gave 3.64:1.
static void checkFilters(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  NSArray *fields = @[@[window.inspector.logs, @"_search"], @[window.inspector.data, @"_search"], @[window.inspector.views, @"_search"], @[window.inspector.apps, @"_filter"], @[window.inspector.device, @"_filter"], @[window.inspector.activity, @"_search"]];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray *one in fields) {
    NSSearchField *field = [one[0] valueForKey:one[1]];
    NSAttributedString *says = field.placeholderAttributedString;
    NSColor *ink = says.length ? [says attribute:NSForegroundColorAttributeName atIndex:0 effectiveRange:NULL] : nil;
    if (![says.string isEqual:MVWord(@"Filter")] || !ink || ![MVColorParts(ink) isEqual:MVColorParts(MVQuietColor())] || !field.accessibilityLabel.length) [wrong addObject:[NSString stringWithFormat:@"%@: %@ in %@", [one[0] className], says.string ?: field.placeholderString, ink]];
  }
  MVCheck(@"panes: each filter says Filter in the panes' quiet ink, and has words of its own to VoiceOver", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  // what is as wide as its words starts where the column does, in the column that stretches the rest
  NSView *box = [NSButton checkboxWithTitle:@"One" target:nil action:nil];
  NSView *column = MVPaneStack(@[MVText(@"A line over it", MVStyleSub), MVPaneOwnWidth(box)], 6);
  NSWindow *holder = holding(column, 300);
  NSRect at = [box convertRect:box.bounds toView:column];
  MVCheck(@"panes: a check box or a wait in a column starts at its leading edge, as wide as its words", NSMinX(at) < 3 && NSWidth(at) < 100, NSStringFromRect(at));
  [holder close];
  // the rows stand apart by lines, and none is drawn where no row is
  MVDataGrid *grid = [[MVDataGrid alloc] initWithFrame:NSMakeRect(0, 0, 200, 200)];
  [grid showColumns:@[@"id"] rows:@[@[@"1"], @[@"2"]]];
  [grid layoutSubtreeIfNeeded];
  NSTableView *table = grid.tableView;
  [table setFrameSize:NSMakeSize(200, 160)];
  // each row draws its own lines, and this the lines of the room no row takes
  NSBitmapImageRep *drawn = [table bitmapImageRepForCachingDisplayInRect:table.bounds];
  [NSGraphicsContext saveGraphicsState];
  NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:drawn];
  [table drawGridInClipRect:table.bounds];
  [NSGraphicsContext restoreGraphicsState];
  CGFloat under = 0;
  for (NSInteger x = 0; x < drawn.pixelsWide; x++)
    for (NSInteger y = 0; y < drawn.pixelsHigh; y++) under = MAX(under, [drawn colorAtX:x y:y].alphaComponent);
  BOOL lined = table.gridStyleMask & NSTableViewSolidHorizontalGridLineMask;
  MVCheck(@"data: the grid parts its rows by lines, and draws no line and no stripe in the empty room under the last", !table.usesAlternatingRowBackgroundColors && lined && under == 0, [NSString stringWithFormat:@"lined %d, %.2f under", lined, under]);
}

/// How bright a colour is, as WCAG weighs it for contrast.
static double brightness(NSColor *color) {
  NSColor *plain = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  double parts[3] = {plain.redComponent, plain.greenComponent, plain.blueComponent}, all = 0, weights[3] = {0.2126, 0.7152, 0.0722};
  for (int i = 0; i < 3; i++) all += weights[i] * (parts[i] <= 0.04045 ? parts[i] / 12.92 : pow((parts[i] + 0.055) / 1.055, 2.4));
  return all;
}

/// What holds a log, a crash report, a file or a view's lines, as any card, stands on one flat colour: on a film over a
/// window's glows a failed line read at 3.6:1 in the dark look.
static void checkReadGround(void) {
  NSView *card = nil;
  (void)MVReadText(@"selfTestRead", @"The app's log", &card);
  NSMutableArray<NSString *> *faint = [NSMutableArray array];
  for (NSAppearanceName name in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    card.appearance = [NSAppearance appearanceNamed:name];
    [card.effectiveAppearance performAsCurrentDrawingAppearance:^{
      [card updateLayer];
      NSColor *ground = [NSColor colorWithCGColor:card.layer.backgroundColor];
      if (ground.alphaComponent < 1) [faint addObject:[NSString stringWithFormat:@"%@: what is behind shows through, %.2f solid", name, ground.alphaComponent]];
      NSDictionary<NSString *, NSColor *> *inks = @{@"error": MVRed(), @"warning": MVOrange(), @"time": MVQuietColor(), @"words": MVInkColor()};
      for (NSString *ink in inks) {
        double a = brightness(inks[ink]), b = brightness(ground), ratio = (MAX(a, b) + 0.05) / (MIN(a, b) + 0.05);
        if (ratio < 4.5) [faint addObject:[NSString stringWithFormat:@"%@: %@ %.2f:1", name, ink, ratio]];
      }
    }];
  }
  MVCheck(@"read card: a log or a file stands on a solid ground, each of its inks at 4.5:1 or more in either look", !faint.count, [faint componentsJoinedByString:@"; "]);
}

/// Logs and Data offer their sections as every other pane does, in one band 24 points high, each section by its name and
/// its words whole: they stood as two and three buttons of their own.
static void checkSections(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSNumber *wide in @[@288, @272]) {
      NSRect frame = NSMakeRect(0, 0, wide.doubleValue, 700);
      NSDictionary<NSString *, NSView *> *panes = @{@"logShowLog logShowCrashes": [[MVLogPane alloc] initWithFrame:frame], @"dataShow_files dataShow_prefs dataShow_sql": [[MVDataPane alloc] initWithFrame:frame]};
      for (NSString *names in panes) {
        [panes[names] layoutSubtreeIfNeeded];
        NSView *band = nil;
        for (NSString *name in [names componentsSeparatedByString:@" "]) {
          NSButton *section = MVFindControl(panes[names], name);
          NSView *over = section;
          while (over && ![over isKindOfClass:MVSegments.class]) over = over.superview;
          if (!over || (band && over != band) || NSHeight(over.frame) != 24) [wrong addObject:[NSString stringWithFormat:@"%@ in no band with the rest", name]];
          else if (NSWidth(section.frame) < section.intrinsicContentSize.width - 1) [wrong addObject:[NSString stringWithFormat:@"%@ %.0f of %.0f at %@", section.title, NSWidth(section.frame), section.intrinsicContentSize.width, wide]];
          band = over;
        }
      }
    }
  }
  MVTestTurkish(NO);
  MVCheck(@"sections: Logs and Data offer theirs in one band, as the other panes do, each by its name and whole in either language", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// The list or outline a pane holds in its column, itself: none stands on a card.
static NSScrollView *_Nullable listIn(NSView *view) {
  for (NSView *sub in view.subviews) {
    if ([sub isKindOfClass:MVList.class] || [sub isKindOfClass:MVOutline.class]) return (NSScrollView *)sub;
    NSScrollView *found = listIn(sub);
    if (found) return found;
  }
  return nil;
}

/// A chosen row's ground, and so each list, is in line with what stands over and under it in every pane: one stood on a card
/// here and bare there, its rows 10 to 24 points further in than the filter over them.
static void checkListsInLine(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"lists",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1100, 800)];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *at in @[@(MVPanePerf), @(MVPaneNetwork), @(MVPaneData), @(MVPaneAccessibility), @(MVPaneViews), @(MVPaneDesign), @(MVPaneApps), @(MVPaneFlow), @(MVPaneActivity)]) {
    [window showPane:at.integerValue];
    // a pane stands in passes after its tab is clicked
    MVPumpUntil(5, ^BOOL {
      return window.inspector.settled;
    });
    NSView *pane = [window.inspector madePane:at.integerValue];
    NSScrollView *list = listIn(pane);
    // one with nothing to list is hidden, itself or what holds it, and takes the column's width as it comes
    NSMutableArray<NSView *> *hidden = [NSMutableArray array];
    for (NSView *over = list; over && over != pane; over = over.superview)
      if (over.hidden) [hidden addObject:over];
    for (NSView *view in hidden) view.hidden = NO;
    [window.nsWindow layoutIfNeeded];
    NSRect ground = NSInsetRect([list convertRect:list.bounds toView:pane], MVRowInset, 0);
    BOOL card = NO;
    for (NSView *over = list.superview; over && over != pane; over = over.superview) card = card || [over isKindOfClass:NSClassFromString(@"MVCardView")];
    if (!list || card || fabs(NSMinX(ground)) > 0.5 || fabs(NSMaxX(ground) - NSWidth(pane.bounds)) > 0.5) [wrong addObject:[NSString stringWithFormat:@"%@: %@ of %.0f%@", MVPaneTitle(at.integerValue), NSStringFromRect(ground), NSWidth(pane.bounds), card ? @", on a card" : @""]];
    for (NSView *view in hidden) view.hidden = YES;
  }
  MVCheck(@"lists: in each pane a chosen row's ground is in line with the filter over it, edge to edge of the column, and on no card", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [window.nsWindow orderOut:nil];
}

/// A heading over a list's rows is the pane's own heading: its size, and the column's edge, where the pane's other words
/// start. It was a size under it and 12 points further in, 22 in Design, over a row's ground with an edge of its own.
static void checkListHeadings(void) {
  MVRow *heading = [MVRow headerNamed:@"Differs · 2"], *row = [MVRow new];
  row.title = @"Sign up";
  row.detail = @"12 pt lower";
  row.key = @"a";
  MVList *list = [MVList new];
  list.inColumn = YES;
  list.rows = @[heading, row];
  [list.heightAnchor constraintEqualToConstant:200].active = YES;
  NSWindow *window = holding(list, 320);
  NSTableView *table = (NSTableView *)list.documentView;
  NSTextField *title = nil;
  NSView *cell = [table viewAtColumn:0 row:0 makeIfNecessary:YES];
  [window layoutIfNeeded];
  for (NSView *sub in cell.subviews)
    if ([sub isKindOfClass:NSTextField.class]) title = (NSTextField *)sub;
  // within its cell too: before macOS 14 a view draws nothing past its own edges
  NSRect words = [title alignmentRectForFrame:title.frame], at = [cell convertRect:words toView:window.contentView];
  BOOL whole = title && NSContainsRect(cell.bounds, words);
  MVCheck(@"lists: a heading over rows starts at the column's edge, in the size of the pane's own headings, and is whole", whole && fabs(NSMinX(at)) <= 0.5 && [title.font isEqual:MVPaneHeading(@"").font], [NSString stringWithFormat:@"%@ in %@, at %.1f, %@", NSStringFromRect(words), NSStringFromRect(cell.bounds), NSMinX(at), title.font]);
  [window close];
}

void MVCheckPaneParts(void) {
  checkListHeadings();
  MVCheckColumn();
  checkListsInLine();
  checkReadGround();
  checkSections();
  checkFilters();
  checkEmptyStates();
  checkMainActs();
  checkCopy();
  checkCopyAfterMenu();
}
