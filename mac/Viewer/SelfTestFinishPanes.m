// The finish of the panes: a card with no reading is a line, a measure's row answers the pointer, a finding's words come
// before its details, and no button is as wide as its pane.
#import "AuditPane.h"
#import "DataGrid.h"
#import "DataPane.h"
#import "FirstRun.h"
#import "HubParts.h"
#import "Inspector.h"
#import "Readings.h"
#import "SelfTestAudit.h"
#import "SelfTestFinish.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

/// A view in a window of its own, kept behind, laid out at `size`.
static NSWindow *windowOf(NSView *view, NSSize size) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:(NSRect){NSZeroPoint, size} styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  window.contentView.wantsLayer = YES;
  view.frame = (NSRect){NSZeroPoint, size};
  [window.contentView addSubview:view];
  [window layoutIfNeeded];
  return window;
}

static NSRect placeIn(NSView *view, NSView *in) {
  return [in convertRect:view.bounds fromView:view];
}

static BOOL same(NSColor *_Nullable one, NSColor *other) {
  return one && [MVColorParts(one) isEqual:MVColorParts(other)];
}

/// The same in a light window, where a mark's amber and its words' are two.
static BOOL isAmber(NSColor *_Nullable tint) {
  __block BOOL is = NO;
  [[NSAppearance appearanceNamed:NSAppearanceNameAqua] performAsCurrentDrawingAppearance:^{
    is = same(tint, MVMarkAmber()) && !same(tint, MVOrange());
  }];
  return is;
}

/// Every view of a kind in sight under `view`.
static NSArray *all(Class kind, NSView *view) {
  NSMutableArray *found = [NSMutableArray array];
  if (view.hidden) return found;
  if ([view isKindOfClass:kind]) [found addObject:view];
  for (NSView *inside in view.subviews) [found addObjectsFromArray:all(kind, inside)];
  return found;
}

/// Every Android device wears one symbol: the pool's had a keypad phone where the sidebar's has a phone of today.
static void checkPoolMark(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub goTo:@"Tests"];
  [hub.testsPane openPage:@"run"];
  [MVFindControl(hub.testsPane, @"on:several") performClick:nil];
  [hub showClients:@{@"pool": @{@"devices": @[@{@"serial": @"E1", @"name": @"appdyno-pool-a1", @"platform": @"android", @"state": @"stopped"}],
                                @"waiting": @[],
                                @"bases": @[],
                                @"running": @[]}}];
  MVPump(0.1);
  [hub.room.window layoutIfNeeded];
  MVInk *mark = [all(MVInk.class, hub.testsPane.poolPane.view) firstObject];
  MVInk *wants = [[MVInk alloc] initWithSymbol:@"smartphone" color:MVQuietColor() size:mark.size];
  // a symbol's own shape has its own size
  MVCheck(@"pool: an emulator of it wears the phone each Android device does", mark && NSEqualSizes(mark.intrinsicContentSize, wants.intrinsicContentSize), [NSString stringWithFormat:@"%@ for %@", NSStringFromSize(mark.intrinsicContentSize), NSStringFromSize(wants.intrinsicContentSize)]);
  [hub.room.window orderOut:nil];
}

/// A table's rows, and the room under them, stand on the pane's own ground: in a dark window they were a grey of their own.
static void checkGridGround(void) {
  MVDataGrid *grid = [[MVDataGrid alloc] initWithFrame:NSMakeRect(0, 0, 288, 200)];
  BOOL one = YES;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    __block BOOL here = NO;
    [[NSAppearance appearanceNamed:look] performAsCurrentDrawingAppearance:^{
      here = same(grid.backgroundColor, MVPageColor()) && same(grid.tableView.backgroundColor, MVPageColor());
    }];
    one = one && here;
  }
  MVCheck(@"data: a table's rows stand on the pane's own ground, light and dark", one, MVColorParts(grid.tableView.backgroundColor));
}

/// Links' last sentence begins where the others do.
static void checkLinksFoot(void) {
  MVLinkPane *pane = [[MVLinkPane alloc] initWithFrame:NSZeroRect];
  NSWindow *window = windowOf(pane, NSMakeSize(388, 420));
  NSString *words = MVWord(@"Links opened here stay, for this device.");
  // it comes with the first link: of none it said nothing
  NSTextField *before = nil;
  for (NSTextField *field in all(NSTextField.class, pane))
    if ([field.stringValue isEqual:words] && !field.isHiddenOrHasHiddenAncestor) before = field;
  [pane show:@{@"op": @"answer",
               @"name": @"links",
               @"recent": @[@"app://form"]}];
  [window layoutIfNeeded];
  NSTextField *last = nil;
  for (NSTextField *field in all(NSTextField.class, pane))
    if ([field.stringValue isEqual:words]) last = field;
  MVCheck(@"links: that they stay is said once there is one, from the pane's edge", !before && last && !last.isHiddenOrHasHiddenAncestor && NSMinX(placeIn(last, pane)) < 4 && last.alignment != NSTextAlignmentRight, NSStringFromRect(placeIn(last ?: pane, pane)));
  [window orderOut:nil];
}

/// A reading the device has not is one low row, its name and a dash in quiet ink; with one, its figure and its chart.
static void checkUnread(void) {
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSZeroRect target:NSNull.null];
  NSWindow *window = windowOf(pane, NSMakeSize(288, 900));
  NSArray<MVTrend *> *cards = [pane valueForKey:@"_trends"];
  MVTrend *cpu = cards[0];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  void (^low)(NSString *) = ^(NSString *when) {
    [window layoutIfNeeded];
    for (MVTrend *card in cards)
      if (NSHeight(card.view.frame) != 32 || !same(card.title.textColor, MVQuietColor()) || !same(card.now.textColor, MVQuietColor()) || card.now.font.pointSize != 13 || !card.reason.hidden) [wrong addObject:[NSString stringWithFormat:@"%@ %@: %.0f high", card.field, when, NSHeight(card.view.frame)]];
  };
  low(@"before any");
  [pane show:@{@"sample": @{@"at": @1}}];
  low(@"with none");
  BOOL said = [cpu.view.toolTip containsString:MVWord(@"Not measured")];
  [pane show:@{@"sample": @{@"at": @2, @"fps": @58, @"cpuPercent": @12, @"memoryMb": @212}}];
  [window layoutIfNeeded];
  for (MVTrend *card in cards)
    if (NSHeight(card.view.frame) < 80 || !same(card.title.textColor, MVInkColor()) || card.now.font.pointSize < 20 || card.line.hidden || ![card.view.toolTip isEqual:card.about]) [wrong addObject:[NSString stringWithFormat:@"%@ read: %.0f high", card.field, NSHeight(card.view.frame)]];
  [pane showMeasuring:@"Measuring launch 1 of 5"];
  low(@"as a measure runs");
  MVCheck(@"performance: a reading not there is one low row, its name and a dash in quiet ink, and stands large once read", !wrong.count && said, [wrong componentsJoinedByString:@"; "]);
  // what a device says of it is for a person to act on, and stays read
  [pane showMeasured:@{@"title": @"No measure", @"detail": @"stopped"}];
  [pane show:@{@"sample": @{@"at": @3, @"fps": @20, @"absent": @{@"cpuPercent": @"Too slow to read each second here"}}}];
  [window layoutIfNeeded];
  MVCheck(@"performance: why a device has no reading is still read under its name", !cpu.reason.hiddenOrHasHiddenAncestor && NSHeight(cpu.view.frame) > 40, cpu.why.stringValue);
  [window orderOut:nil];
}

/// A measure's row reads as something to press: one that begins at once ends in a button that says so and in no arrow,
/// and a journey's, which asks for its file first, answers the pointer inside its card and ends in one.
static void checkMeasureRows(void) {
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSZeroRect target:NSNull.null];
  NSWindow *window = windowOf(pane, NSMakeSize(288, 900));
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  // the row says what is measured, as Tests does, and its button that it is
  NSDictionary<NSString *, NSString *> *rows = @{@"measureLaunch": @"Launch Time",
                                                 @"measureScroll": @"Scrolling"};
  for (NSString *name in rows) {
    NSButton *button = MVFindControl(pane, name);
    NSRect at = placeIn(button, button.superview);
    BOOL ends = fabs(NSWidth(button.superview.bounds) - NSMaxX(at) - 6) < 1.5 && all(MVInk.class, button.superview).count == 1;
    if (!ends || ![[all(NSTextField.class, button.superview) valueForKey:@"stringValue"] containsObject:MVWord(rows[name])] || ![button.title isEqual:MVWord(@"Measure Now")] || ![button.accessibilityLabel isEqual:MVControlTitle(name)]) [wrong addObject:[NSString stringWithFormat:@"%@: “%@” at %@", name, button.title, NSStringFromRect(at)]];
  }
  for (NSString *name in @[@"journey"]) {
    MVBarButton *row = (MVBarButton *)MVFindControl(pane, name);
    NSArray<MVInk *> *marks = [row isKindOfClass:MVBarButton.class] ? all(MVInk.class, row) : @[];
    NSRect last = marks.count ? placeIn(marks.lastObject, row) : NSZeroRect;
    BOOL ends = marks.count == 2 && fabs(NSWidth(row.bounds) - NSMaxX(last) - 10) < 1.5 && !marks.lastObject.accessibilityElement;
    if (!ends || !row.answersPointer || !NSContainsRect(NSInsetRect(row.bounds, 1, 1), row.pointerPlate)) [wrong addObject:[NSString stringWithFormat:@"%@: %lu marks, the last at %@", name, (unsigned long)marks.count, NSStringFromRect(last)]];
  }
  MVCheck(@"performance: a measure that begins at once ends in a button that says so, and a journey's row answers the pointer and ends in an arrow", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [window orderOut:nil];
}

/// A finding's own words are the strongest of its row: what it fails is one quiet line under them, and how many say the
/// same stands at the row's end.
static void checkFindings(void) {
  MVAuditPane *pane = [[MVAuditPane alloc] initWithFrame:NSZeroRect];
  NSWindow *window = windowOf(pane, NSMakeSize(288, 700));
  [pane show:MVAuditOf(3)];
  [window layoutIfNeeded];
  MVRow *row = pane.rows.count > 1 ? pane.rows[1] : nil;
  MVCheck(@"audit: how many say the same is at a finding's end, not among its words", [row.ends isEqual:@"×2"] && ![row.detail containsString:@"×"], [NSString stringWithFormat:@"%@ | %@", row.detail, row.ends]);
  NSTableView *table = [[pane valueForKey:@"_list"] valueForKey:@"_table"];
  NSView *cell = [table viewAtColumn:0 row:1 makeIfNecessary:YES];
  // the title's cap, on the line it shares with the count at the row's end
  NSBitmapImageRep *rep = [cell bitmapImageRepForCachingDisplayInRect:cell.bounds];
  [cell cacheDisplayInRect:cell.bounds toBitmapImageRep:rep];
  double scale = rep.pixelsWide / NSWidth(cell.bounds);
  NSRect under = [[cell valueForKey:@"beneathRect"] rectValue];
  NSInteger inked = 0, filled = 0;
  for (NSInteger x = (NSInteger)((NSWidth(cell.bounds) - 24) * scale); x < rep.pixelsWide; x++)
    for (NSInteger y = 0; y < (NSInteger)(NSMinY(under) * scale); y++)
      if ([rep colorAtX:x y:y].alphaComponent > 0.3) inked++;
  for (NSInteger y = (NSInteger)(NSMinY(under) * scale); y < (NSInteger)(NSMaxY(under) * scale); y++) {
    double alpha = [rep colorAtX:(NSInteger)((NSMinX(under) + 1) * scale) y:y].alphaComponent;
    if (alpha > 0.03 && alpha < 0.12) filled++;
  }
  MVCheck(@"audit: its line under stands on no plates of its own, and the count is drawn at its end", inked > 4 && filled < 4, [NSString stringWithFormat:@"%ld inked at the end, %ld on a plate", (long)inked, (long)filled]);
  [window orderOut:nil];
}

/// A mark that asks for care is amber, not the brown that words of it need.
static void checkAmberMarks(void) {
  MVAuditPane *audit = [[MVAuditPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 700)];
  [audit show:MVAuditOf(3)];
  MVRow *found = audit.rows.count > 1 ? audit.rows[1] : nil;
  MVPerfPane *perf = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 900) target:NSNull.null];
  [perf showMeasured:@{@"title": @"No measure", @"detail": @"stopped"}];
  MVRow *undone = ((MVList *)[perf valueForKey:@"_results"]).rows.firstObject;
  MVCheck(@"marks: a finding to look at and a measure that did not come are amber, not the brown their words need", isAmber(found.tint) && isAmber(undone.tint), undone.symbol);
}

/// The Data pane's acts on a file, each as wide as its words: Save, the one a person came for, at the end.
static void checkFileActs(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVDataPane *pane = [[MVDataPane alloc] initWithFrame:NSZeroRect];
    NSWindow *window = windowOf(pane, NSMakeSize(288, 700));
    [pane show:@{@"op": @"answer",
                 @"name": @"data",
                 @"part": @"files",
                 @"app": @"dev.app",
                 @"reveal": @YES,
                 @"entries": @[@{@"path": @"notes.json", @"size": @"26 B"}]}];
    [window layoutIfNeeded];
    NSMutableArray<NSString *> *cut = [NSMutableArray array];
    for (NSString *name in @[@"dataPush", @"dataMore", @"dataPull"]) {
      NSButton *button = (NSButton *)MVFindControl(pane, name);
      NSRect at = button ? placeIn(button, pane) : NSZeroRect;
      if (!button || button.hiddenOrHasHiddenAncestor) [wrong addObject:[name stringByAppendingString:@" is not there"]];
      else if (NSWidth(at) > 200) [wrong addObject:[NSString stringWithFormat:@"%@ is %.0f wide", button.title, NSWidth(at)]];
      else if ([name isEqual:@"dataPull"] ? fabs(NSMaxX(at) - 288) > 1.5 : NSMinX(at) > 140) [wrong addObject:[NSString stringWithFormat:@"%@ at %@", button.title, NSStringFromRect(at)]];
      if (button) MVWordsCut(button, button, cut);
    }
    if (cut.count) [wrong addObject:[cut componentsJoinedByString:@", "]];
    [window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"data: what is done to a file stands in buttons as wide as their words, Save at the end, in both languages", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// A button with less room than its words, as Save has for a file of a long name, cuts them inside itself: drawn whole they
/// ran over the button beside it.
static void checkLongTitle(void) {
  NSView *row = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 400, 40)];
  NSButton *button = MVPlaceButton(@"Record", @"long", NSNull.null, @selector(description));
  button.title = @"Save “a file of a very long name indeed.json”";
  button.lineBreakMode = NSLineBreakByTruncatingMiddle;
  button.translatesAutoresizingMaskIntoConstraints = YES;
  button.frame = NSMakeRect(150, 8, 100, 24);
  [row addSubview:button];
  NSBitmapImageRep *rep = [row bitmapImageRepForCachingDisplayInRect:row.bounds];
  [row cacheDisplayInRect:row.bounds toBitmapImageRep:rep];
  double scale = rep.pixelsWide / NSWidth(row.bounds);
  NSInteger outside = 0, inside = 0;
  for (NSInteger x = 0; x < rep.pixelsWide; x++) {
    for (NSInteger y = 0; y < rep.pixelsHigh; y++) {
      if ([rep colorAtX:x y:y].alphaComponent < 0.3) continue;
      if (x < 150 * scale || x >= 250 * scale) outside++;
      else inside++;
    }
  }
  MVCheck(@"buttons: words longer than their button are cut inside it, and none is drawn over what stands beside it", !outside && inside > 50, [NSString stringWithFormat:@"%ld outside, %ld inside", (long)outside, (long)inside]);
}

/// The welcome: the step to do now begins something, and looks it; Skip is a plain button; and with no dragon beside it
/// the word has its own height, not the movie's.
static void checkWelcome(void) {
  MVResetFirstRun();
  MVWelcomeMovie(nil);
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(YES, YES)}];
  [hub openWelcome:nil];
  MVPump(0.3);
  [hub.room.window layoutIfNeeded];
  NSView *page = hub.welcomePage, *stage = [page valueForKey:@"_stage"];
  MVAccentButton *first = [page valueForKey:@"_first"], *later = [page valueForKey:@"_clients"];
  MVAccentButton *skip = [page valueForKey:@"_skip"];
  MVCheck(@"welcome: the step to do now looks as what begins something does, and the later ones have no button yet", first.begins && !first.quiet && !later.window, nil);
  MVCheck(@"welcome: Skip is a plain button, as tall to press as any", NSHeight(skip.frame) >= 24 && skip.quiet && !skip.begins, NSStringFromRect(skip.frame));
  MVCheck(@"welcome: with no dragon its word stands in room of its own height", fabs(NSHeight(stage.frame) - 96) < 1, NSStringFromRect(stage.frame));
  [hub skipWelcome:nil];
  [hub.room.window orderOut:nil];
  MVResetFirstRun();
}

void MVCheckFinishPanes(void) {
  checkPoolMark();
  checkGridGround();
  checkLinksFoot();
  checkUnread();
  checkMeasureRows();
  checkAmberMarks();
  checkFindings();
  checkFileActs();
  checkLongTitle();
  checkWelcome();
}
