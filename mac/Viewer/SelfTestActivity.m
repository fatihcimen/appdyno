// The Activity pane as a person reads it: runs of work and their calls in a person's words, thousands of them listed with
// the main thread free, found by a search, and reached by the keyboard and a screen reader.
#import "Activity.h"
#import "Choices.h"
#import "EmptyState.h"
#import "Outline.h"
#import "Place.h"
#import "Poke.h"
#import "Present.h"
#import "SelfTest.h"
#import "Window.h"
#import "Words.h"
#import <Carbon/Carbon.h>
#import <objc/runtime.h>

/// A call as the parent tells one.
static NSDictionary *call(double at, double ms, BOOL ok, NSString *said, NSDictionary *more) {
  NSMutableDictionary *told = [@{@"at": @(at),
                                 @"ms": @(ms),
                                 @"ok": @(ok),
                                 @"said": said} mutableCopy];
  [told addEntriesFromDictionary:more];
  return told;
}

/// The pane in a window of its own, as wide as the Inspector, its rows drawn.
static MVActivityPane *paneShown(NSWindow **window) {
  MVActivityPane *pane = [[MVActivityPane alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorWidth - 32, 600)];
  *window = [[NSWindow alloc] initWithContentRect:pane.frame styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  (*window).releasedWhenClosed = NO;
  (*window).contentView = pane;
  return pane;
}

/// The pane's outline, where its rows stand.
static NSOutlineView *outlineOf(MVActivityPane *pane) {
  return ((MVOutline *)[pane valueForKey:@"_outline"]).outlineView;
}

/// A row's words as it is drawn.
static NSString *rowWords(MVActivityPane *pane, NSInteger row) {
  NSOutlineView *table = outlineOf(pane);
  return row < table.numberOfRows ? ((MVActivityCell *)[table viewAtColumn:0 row:row makeIfNecessary:YES]).shownWords : @"";
}

/// An arrow key as AppKit gives it to what has the keyboard, ⌥ held where `all`.
static void pressArrow(NSWindow *window, unichar arrow, BOOL all) {
  NSString *key = [NSString stringWithCharacters:&arrow length:1];
  NSEventModifierFlags flags = NSEventModifierFlagFunction | NSEventModifierFlagNumericPad | (all ? NSEventModifierFlagOption : 0);
  unsigned short code = arrow == NSLeftArrowFunctionKey ? kVK_LeftArrow : kVK_RightArrow;
  [window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:flags timestamp:0 windowNumber:window.windowNumber context:nil characters:key charactersIgnoringModifiers:key isARepeat:NO keyCode:code]];
  MVPump(0.05);
}

/// The longest pass of the main thread while `seconds` run or `done` comes, each pass from its wake to its sleep.
static double longestPass(double seconds, BOOL (^done)(void)) {
  return MVLongestPassMs(NULL, ^{}, ^{
    MVPumpUntil(seconds, done);
  });
}

/// Runs by their gaps and clients, and the words of a call: what it did, at what, why it failed, never a ref or a tool's name.
static void checkWords(void) {
  NSWindow *window;
  MVActivityPane *pane = paneShown(&window);
  MVCheck(@"activity: an empty pane says what to do, and shows no search", [MVWindowParts(window) indexOfObjectPassingTest:^BOOL(NSDictionary *part, __unused NSUInteger at, __unused BOOL *stop) {
                                                                             return [part[@"text"] hasPrefix:@"Ask an AI client to use this device"];
                                                                           }] != NSNotFound &&
                                                                               ((NSView *)[pane valueForKey:@"_search"]).isHiddenOrHasHiddenAncestor,
          nil);
  double at = 1700000000000;
  NSMutableArray *calls = [NSMutableArray array];
  // a screenshot of 30 s, then a call 25 s after it began: 5 s after it ended, one run
  [calls addObject:call(at, 30000, YES, @"Take a screenshot", @{})];
  [calls addObject:call(at + 25000, 1322, YES, @"Tapped List", @{})];
  [calls addObject:call(at + 27000, 2001, NO, @"Could not tap “%@”", @{@"on": @"Nothing here", @"failure": @"Not on the screen"})];
  // a pause of 20 s from the end of the one before begins a run, as another client does
  [calls addObject:call(at + 60000, 40, YES, @"Read the screen", @{@"client": @"Test Client"})];
  [calls addObject:call(at + 61000, 30, YES, @"Swiped up", @{})];
  [pane add:@{@"calls": calls}];
  MVPumpUntil(1, ^BOOL {
    return pane.lines > 0;
  });
  NSArray<NSString *> *rows = pane.rowsSeen;
  NSString *all = [rows componentsJoinedByString:@" | "];
  // newest first, the newest run open
  BOOL runs = rows.count == 4 && [rows[0] hasPrefix:@"An AI client\n"] && [rows[1] hasPrefix:@"Swiped up\n"] && [rows[2] hasPrefix:@"Test Client\n"] && [rows[3] hasPrefix:@"An AI client\n"];
  MVCheck(@"activity: calls are runs by the pause from the end of the one before, and by client, newest first and open", runs, all);
  NSOutlineView *table = outlineOf(pane);
  MVActivityCell *heading = [table viewAtColumn:0 row:3 makeIfNecessary:YES];
  BOOL pressed = heading.accessibilityRole == NSAccessibilityButtonRole && [heading accessibilityPerformPress];
  heading = [table viewAtColumn:0 row:3 makeIfNecessary:YES];
  rows = pane.rowsSeen;
  all = [rows componentsJoinedByString:@" | "];
  NSString *failed = rows.count == 7 ? rows[4] : @"";
  NSString *clock = [NSDateFormatter localizedStringFromDate:[NSDate dateWithTimeIntervalSince1970:(at + 27000) / 1000] dateStyle:NSDateFormatterNoStyle timeStyle:NSDateFormatterMediumStyle];
  MVCheck(@"activity: a screen reader opens a run, a heading being a button, and the run of a long call holds the calls after it", pressed && rows.count == 7 && [heading.accessibilityLabel containsString:@"3 calls"] && [table isItemExpanded:[table itemAtRow:3]], all);
  MVCheck(@"activity: a failed call says what it tried, at what and why, at the Mac's time", [failed isEqual:[NSString stringWithFormat:@"Could not tap “Nothing here”\nNot on the screen · %@", clock]], failed);
  MVCheck(@"activity: no ref, tool name or args stands in a row", ![all containsString:@"@"] && ![all containsString:@"_"] && ![all containsString:@"{"], all);
  MVActivityCell *row = [table viewAtColumn:0 row:5 makeIfNecessary:YES];
  MVCheck(@"activity: a screen reader hears a call whole, with how long it took", row.accessibilityRole == NSAccessibilityStaticTextRole && [row.accessibilityLabel hasPrefix:@"Tapped List, "] && [row.accessibilityLabel hasSuffix:MVFormat(@"Took %@", @[MVFormat(@"%@ s", @[MVFigure(1.322, 1)])])], row.accessibilityLabel);
  MVCheck(@"activity: the list is named for a screen reader", [table.accessibilityLabel isEqual:@"AI Client"], nil);
  // the keyboard, as in any outline on a Mac: the heading chosen, ← closes its run and → opens it
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:3] byExtendingSelection:NO];
  [window makeFirstResponder:table];
  pressArrow(window, NSLeftArrowFunctionKey, NO);
  NSUInteger closed = pane.lines;
  pressArrow(window, NSRightArrowFunctionKey, NO);
  MVCheck(@"activity: ← on a chosen heading closes its run and → opens it, the row chosen still", closed == 4 && pane.lines == 7 && table.selectedRow == 3, [NSString stringWithFormat:@"%lu then %lu rows, row %ld", (unsigned long)closed, (unsigned long)pane.lines, (long)table.selectedRow]);
  // a search finds a call by its words, in any case and with no marks, and opens the run it is in
  NSSearchField *search = [pane valueForKey:@"_search"];
  search.stringValue = @"NOT ON THE";
  [search sendAction:search.action to:search.target];
  rows = pane.rowsSeen;
  MVCheck(@"activity: a search keeps the calls whose words hold it, under their run", rows.count == 2 && [rows[1] hasPrefix:@"Could not tap"], [rows componentsJoinedByString:@" | "]);
  search.stringValue = @"test client";
  [search sendAction:search.action to:search.target];
  rows = pane.rowsSeen;
  MVCheck(@"activity: a search for a client keeps its runs whole", rows.count == 2 && [rows[0] hasPrefix:@"Test Client\n"] && [rows[1] hasPrefix:@"Read the screen\n"], [rows componentsJoinedByString:@" | "]);
  search.stringValue = @"zebra";
  [search sendAction:search.action to:search.target];
  MVEmptyState *none = [pane valueForKey:@"_none"];
  MVCheck(@"activity: a search that finds nothing says so", pane.lines == 0 && !none.isHiddenOrHasHiddenAncestor && [none.title.stringValue isEqual:@"No call matches “zebra”"], none.title.stringValue);
  search.stringValue = @"";
  [search sendAction:search.action to:search.target];
  // in Turkish: the call's words, the failure's, a client's name kept
  MVTestTurkish(YES);
  [pane add:@{@"calls": @[call(at + 90000, 12, NO, @"Could not type", @{@"failure": @"No field had the keyboard"}), call(at + 90100, 5, YES, @"Tapped Settings", @{})]}];
  // the run the pane opened as the newest closes as this one comes; the one a person opened stays open
  MVPumpUntil(1, ^BOOL {
    return pane.lines == 9;
  });
  rows = pane.rowsSeen;
  MVTestTurkish(NO);
  all = [rows componentsJoinedByString:@" | "];
  MVCheck(@"activity: in Turkish a call, why it failed and a run's heading are said, and what it touched kept", [all containsString:@"Settings öğesine dokunuldu"] && [all containsString:@"Metni yazamadı\nKlavye hiçbir alanda değildi"] && [all containsString:@"Test Client\n"], all);
  // an app by the name the device lists it under, in a call listed before the list came and in one after
  [pane add:@{@"calls": @[call(at + 120000, 900, YES, @"Launched dev.appdyno.fixture", @{})]}];
  MVPumpUntil(1, ^BOOL {
    return [pane.rowsSeen componentsJoinedByString:@"|"].length && [[pane.rowsSeen componentsJoinedByString:@"|"] containsString:@"Launched"];
  });
  [pane showApps:@{@"apps": @[@{@"id": @"dev.appdyno.fixture", @"name": @"appdyno fixture"}, @{@"id": @"com.apple.Preferences"}]}];
  NSUInteger listed = pane.lines;
  [pane add:@{@"calls": @[call(at + 121000, 900, NO, @"Could not open %@", @{@"on": @"dev.appdyno.fixture"})]}];
  MVPumpUntilLines(pane, listed + 1);
  all = [pane.rowsSeen componentsJoinedByString:@" | "];
  MVCheck(@"activity: an app is named by the name the device lists it under, in the calls before the list came and after", [all containsString:@"Launched appdyno fixture\n"] && [all containsString:@"Could not open appdyno fixture\n"] && ![all containsString:@"dev.appdyno.fixture"], all);
  [window close];
}

/// What the device kept before comes in one telling of thousands, and calls one by one after it: each listed, in order, the
/// main thread never held as long as a person sees.
/// Calls as an agent makes them, one a turn a second apart, each to the newest run: the slowest a call held the main
/// thread, the pass that lists it, run as soon as it is due, and the drawing after it.
static double arrivals(MVActivityPane *pane, NSWindow *window, double from, int count, NSDictionary *more) {
  double slowest = 0;
  for (int i = 1; i <= count; i++) {
    double one = MVNowMs();
    NSString *said = [NSString stringWithFormat:@"Tapped Next %d", i];
    [pane add:@{@"calls": @[call(from + i * 1000, 3, YES, said, more)]}];
    while (![rowWords(pane, 1) hasPrefix:[said stringByAppendingString:@"\n"]] && MVNowMs() - one < 1000) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true);
    [window displayIfNeeded];
    slowest = MAX(slowest, MVNowMs() - one);
  }
  return slowest;
}

/// The pane in a window kept behind, as wide as the Inspector, drawn as one on screen is.
static MVActivityPane *paneBehind(MVOffscreenWindow *__strong *window) {
  *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, MVInspectorWidth - 32, 600) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  (*window).releasedWhenClosed = NO;
  MVActivityPane *pane = [[MVActivityPane alloc] initWithFrame:(*window).contentView.bounds];
  (*window).contentView = pane;
  MVPresent(*window, MVShowBehind);
  return pane;
}

/// A day of an agent's work told at once: 200 runs of 25 calls by three clients a minute apart, one call in ten failed;
/// then listed, the newest open, and drawn. Its rows, its longest pass and its drawing, the two together in `took`.
static NSString *listedRuns(MVActivityPane *pane, NSWindow *window, double at, double *took) {
  NSMutableArray *told = [NSMutableArray arrayWithCapacity:5000];
  for (int r = 0; r < 200; r++)
    for (int i = 0; i < 25; i++) [told addObject:call(at + r * 60000.0 + i * 1000, 40, i % 10, i % 2 ? @"Read the screen" : [NSString stringWithFormat:@"Tapped Item %d", i], @{@"client": [NSString stringWithFormat:@"Client %d", r % 3]})];
  [pane add:@{@"calls": told}];
  __block double drawn = 0;
  double longest = longestPass(5, ^BOOL {
    double draws = MVNowMs();
    [window displayIfNeeded];
    drawn = MAX(drawn, MVNowMs() - draws);
    return pane.lines == 225;
  });
  *took = longest + drawn;
  return [NSString stringWithFormat:@"%lu rows, longest pass %.0f ms, drawn in %.0f ms", (unsigned long)pane.lines, longest, drawn];
}

/// A search over them as a person types it, a few then most, each in a pass, and then none: the slowest.
static double searchedRuns(MVActivityPane *pane, NSWindow *window, NSMutableArray<NSString *> *searched) {
  NSSearchField *search = [pane valueForKey:@"_search"];
  double slowest = 0;
  for (NSString *words in @[@"Item 8", @"Read"]) {
    double began = MVNowMs();
    search.stringValue = words;
    [search sendAction:search.action to:search.target];
    [window displayIfNeeded];
    slowest = MAX(slowest, MVNowMs() - began);
    [searched addObject:[NSString stringWithFormat:@"“%@” %lu rows in %.0f ms", words, (unsigned long)pane.lines, MVNowMs() - began]];
  }
  search.stringValue = @"";
  [search sendAction:search.action to:search.target];
  return slowest;
}

static void checkMany(void) {
  NSWindow *window;
  MVActivityPane *pane = paneShown(&window);
  double at = 1700000000000;
  NSMutableArray *past = [NSMutableArray array];
  for (int i = 0; i < 6000; i++) [past addObject:call(at + i * 1000, 40, i % 50, i % 2 ? @"Read the screen" : @"Tapped Sign in", @{})];
  double began = MVNowMs();
  [pane add:@{@"calls": past}];
  double told = MVNowMs() - began;
  // and one call right after, which must stand after them
  [pane add:@{@"calls": @[call(at + 6000 * 1000, 3, YES, @"Swiped left", @{})]}];
  __block double drawn = 0;
  double longest = longestPass(5, ^BOOL {
    double draws = MVNowMs();
    [window displayIfNeeded];
    drawn = MAX(drawn, MVNowMs() - draws);
    return [rowWords(pane, 1) hasPrefix:@"Swiped left\n"];
  });
  double listed = MVNowMs() - began;
  NSString *count = MVFormat(@"%@ calls", @[MVCount(5000)]);
  MVCheck(@"activity: 6,000 calls told at once keep their newest 5,000, in the order told", pane.lines == 5001 && [rowWords(pane, 1) hasPrefix:@"Swiped left\n"], [NSString stringWithFormat:@"%lu rows, %@", (unsigned long)pane.lines, rowWords(pane, 1)]);
  MVActivityCell *heading = [outlineOf(pane) viewAtColumn:0 row:0 makeIfNecessary:YES];
  // one in 50 failed, of those from 1,001 on
  MVCheck(@"activity: a run counts its calls, and how many failed", [heading.accessibilityLabel containsString:count] && [heading.accessibilityLabel containsString:MVFormat(@"%@ failed", @[MVCount(99)])], heading.accessibilityLabel);
  NSString *times = [NSString stringWithFormat:@"told in %.1f ms, listed in %.0f ms, longest pass %.0f ms, drawn in %.0f ms", told, listed, longest, drawn];
  MVCheck(@"activity: thousands of calls are said off the main thread, which takes them at once", told < 20, times);
  MVJudgeTime(@"activity: 6,000 calls listed with no pass of the main thread over 100 ms", longest + drawn < 100, times);
  // the device names its apps after thousands came: each kept is said again by them, in a pass a person does not see
  double naming = MVNowMs();
  [pane showApps:@{@"apps": @[@{@"id": @"dev.appdyno.fixture", @"name": @"appdyno fixture"}]}];
  [window displayIfNeeded];
  naming = MVNowMs() - naming;
  MVJudgeTime(@"activity: the device's apps named over 5,000 calls kept, in a pass under 50 ms", naming < 50, [NSString stringWithFormat:@"%.1f ms", naming]);
  // calls as an agent makes them, one a turn
  id newest = [outlineOf(pane) itemAtRow:1];
  NSUInteger reloads = [[outlineOf(pane) valueForKey:@"reloads"] unsignedIntegerValue];
  double slowest = arrivals(pane, window, at + 6000 * 1000, 100, @{});
  NSString *each = [NSString stringWithFormat:@"slowest %.1f ms, %lu rows, %@", slowest, (unsigned long)pane.lines, rowWords(pane, 1)];
  MVCheck(@"activity: a call comes in a pass, the list of 5,000 kept", pane.lines == 5001 && [rowWords(pane, 1) hasPrefix:@"Tapped Next 100\n"], each);
  // each put on the list where it goes and the oldest taken off, no row made again: told again, the rows would be new
  NSUInteger read = [[outlineOf(pane) valueForKey:@"reloads"] unsignedIntegerValue] - reloads;
  MVCheck(@"activity: a call that comes goes on the list, the rows there before it as they were", [outlineOf(pane) itemAtRow:101] == newest && !read, [NSString stringWithFormat:@"all read again %lu times; row 101: %@", (unsigned long)read, rowWords(pane, 101)]);
  MVJudgeTime(@"activity: a call that comes is listed and drawn within a frame's 16 ms", slowest < 16, each);
  [window close];
}

/// How many of its rows' cells the pane draws in all for `count` calls that come one after another.
static NSUInteger drawnFor(MVActivityPane *pane, NSWindow *window, double from, int count) {
  __block NSUInteger drawn = 0;
  Method draw = class_getInstanceMethod(MVActivityCell.class, @selector(drawRect:));
  void (*was)(id, SEL, NSRect) = (void (*)(id, SEL, NSRect))method_getImplementation(draw);
  IMP counts = imp_implementationWithBlock(^(MVActivityCell *cell, NSRect dirty) {
    drawn++;
    was(cell, @selector(drawRect:), dirty);
  });
  method_setImplementation(draw, counts);
  (void)arrivals(pane, window, from, count, @{});
  method_setImplementation(draw, (IMP)was);
  imp_removeBlock(counts);
  return drawn;
}

/// A call that comes draws itself and the run it goes under. The rows in sight were one picture each with their cells,
/// and every one of them was drawn again with each row that came.
static void checkDrawnAlone(void) {
  MVOffscreenWindow *window = nil;
  MVActivityPane *pane = paneBehind(&window);
  double at = 1793000000000;
  NSMutableArray *told = [NSMutableArray array];
  for (int i = 0; i < 40; i++) [told addObject:call(at + i * 1000, 40, YES, [NSString stringWithFormat:@"Read %d", i], @{})];
  [pane add:@{@"calls": told}];
  MVPump(0.1);
  [window displayIfNeeded];
  // the run open, as the first call after them leaves it
  (void)arrivals(pane, window, at + 40000, 1, @{});
  NSUInteger sight = [outlineOf(pane) rowsInRect:outlineOf(pane).visibleRect].length, drawn = drawnFor(pane, window, at + 50000, 10);
  MVCheck(@"activity: a call that comes is drawn with its run, and no other row in sight again", sight > 8 && drawn >= 10 && drawn <= 40, [NSString stringWithFormat:@"%lu cells drawn for 10 calls, %lu rows in sight", (unsigned long)drawn, (unsigned long)sight]);
  [window close];
}

/// The menu bar's item for an action, wherever it stands.
static NSMenuItem *_Nullable barItem(NSMenu *menu, SEL action) {
  for (NSMenuItem *item in menu.itemArray) {
    if (item.action == action) return item;
    NSMenuItem *under = item.submenu ? barItem(item.submenu, action) : nil;
    if (under) return under;
  }
  return nil;
}

/// What a row's menu offers, its menu opened by a right click on it, and what its item puts on the pasteboard.
static NSString *copiedByMenu(NSWindow *window, NSOutlineView *table, NSInteger row, NSMenuItem *_Nullable *_Nonnull offered) {
  NSPasteboard *board = MVPlaceBoard();
  [board clearContents];
  NSRect rect = [table rectOfRow:row];
  NSPoint point = [table convertPoint:NSMakePoint(NSMidX(rect), NSMidY(rect)) toView:nil];
  NSEvent *right = [NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:point modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  NSMenu *menu = [table menuForEvent:right];
  [menu.delegate menuNeedsUpdate:menu];
  *offered = menu.numberOfItems == 1 ? [menu itemAtIndex:0] : nil;
  if (*offered) [menu performActionForItemAtIndex:0];
  [table didCloseMenu:menu withEvent:right];
  return [board stringForType:NSPasteboardTypeString] ?: @"";
}

/// A run copied whole by its heading's menu, a call by its own, and the row chosen by Edit › Copy, each as its rows say it.
static void checkCopy(void) {
  NSWindow *window;
  MVActivityPane *pane = paneShown(&window);
  double at = 1700000000000;
  [pane add:@{@"calls": @[call(at, 12, YES, @"Tapped Sign in", @{@"client": @"Test Client"}), call(at + 2000, 30, NO, @"Could not tap “%@”", @{@"client": @"Test Client", @"on": @"Pay", @"failure": @"Not on the screen"})]}];
  MVPumpUntilLines(pane, 3);
  NSOutlineView *table = outlineOf(pane);
  NSMenuItem *item;
  NSString *run = copiedByMenu(window, table, 0, &item);
  NSArray<NSString *> *lines = [run componentsSeparatedByString:@"\n"];
  BOOL whole = lines.count == 3 && [lines[0] hasPrefix:@"Test Client · 2 calls · "] && [lines[0] hasSuffix:@" · 1 failed"] && [lines[1] hasPrefix:@"Tapped Sign in · "] && [lines[2] hasPrefix:@"Could not tap “Pay” · Not on the screen · "];
  MVCheck(@"activity: Copy Run on a heading's menu copies the run, its heading then its calls oldest first", [item.title isEqual:@"Copy Run"] && whole, run);
  NSMenuItem *edit = barItem(MVMainMenu(nil), @selector(copy:));
  MVCheck(@"activity: a row's Copy is Edit › Copy's twin, by action and key", item.action == @selector(copy:) && [item.keyEquivalent isEqual:edit.keyEquivalent] && item.keyEquivalentModifierMask == edit.keyEquivalentModifierMask && [edit.keyEquivalent isEqual:@"c"], [NSString stringWithFormat:@"%@ %lu, the bar's %@ %lu", item.keyEquivalent, (unsigned long)item.keyEquivalentModifierMask, edit.keyEquivalent, (unsigned long)edit.keyEquivalentModifierMask]);
  NSString *one = copiedByMenu(window, table, 1, &item);
  MVCheck(@"activity: Copy Call on a call's menu copies its two lines as one", [item.title isEqual:@"Copy Call"] && [one hasPrefix:@"Could not tap “Pay” · Not on the screen · "] && ![one containsString:@"\n"], one);
  // Edit › Copy, as ⌘C sends it up from the list: the row chosen, and nothing where none is
  [table deselectAll:nil];
  BOOL none = ![(id<NSMenuItemValidation>)pane validateMenuItem:edit];
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:2] byExtendingSelection:NO];
  [window makeFirstResponder:table];
  [MVPlaceBoard() clearContents];
  BOOL sent = [table tryToPerform:@selector(copy:) with:edit];
  NSString *chosen = [MVPlaceBoard() stringForType:NSPasteboardTypeString] ?: @"";
  MVCheck(@"activity: Edit › Copy copies the row chosen, and is dimmed with none", none && sent && [(id<NSMenuItemValidation>)pane validateMenuItem:edit] && [chosen hasPrefix:@"Tapped Sign in · "], chosen);
  MVTestTurkish(YES);
  copiedByMenu(window, table, 0, &item);
  MVTestTurkish(NO);
  MVCheck(@"activity: in Turkish the menu says Copy Run in its words", [item.title isEqual:@"Çalıştırmayı Kopyala"], item.title);
  [window close];
}

/// A long history, 200 runs of 25 calls by three clients: listed, searched and opened whole with no pass of the main thread
/// over 100 ms; calls that come stand above the row a person scrolled to, and the run before the newest closes.
static void checkRuns(void) {
  MVOffscreenWindow *window;
  MVActivityPane *pane = paneBehind(&window);
  double at = 1700000000000, listed = 0;
  NSString *times = listedRuns(pane, window, at, &listed);
  MVJudgeTime(@"activity: 200 runs of 5,000 calls listed, the newest open, with no pass of the main thread over 100 ms", pane.lines == 225 && listed < 100, times);
  // a search over all of them, as a person types it: a few, then most
  NSMutableArray<NSString *> *searched = [NSMutableArray array];
  double slowest = searchedRuns(pane, window, searched);
  MVJudgeTime(@"activity: a search over 5,000 calls shows its runs open on what matches, in a pass under 100 ms", [searched[0] hasPrefix:@"“Item 8” 400 rows"] && [searched[1] hasPrefix:@"“Read” 2600 rows"] && slowest < 100, [searched componentsJoinedByString:@", "]);
  // ⌥ with a closed run's triangle, by a real click
  NSOutlineView *table = outlineOf(pane);
  [table scrollRowToVisible:26];
  [window displayIfNeeded];
  NSRect triangle = [table frameOfOutlineCellAtRow:26];
  double began = MVNowMs();
  MVRealClickHolding(window, [table convertPoint:NSMakePoint(NSMidX(triangle), NSMidY(triangle)) toView:nil], kCGEventFlagMaskAlternate);
  MVPumpUntilLines(pane, 250);
  [window displayIfNeeded];
  MVCheckRowButtonClick(@"activity: a real click with ⌥ on a run's triangle opens it", pane.lines == 250, [NSString stringWithFormat:@"%lu rows in %.0f ms", (unsigned long)pane.lines, MVNowMs() - began]);
  // what that click asks of the outline, where this test's click reaches no table: the run opened whole
  [table expandItem:[table itemAtRow:26] expandChildren:YES];
  // scrolled down to the second run: a call that comes to the newest stands above, and what a person reads stays put
  [table scrollPoint:NSMakePoint(0, NSMinY([table rectOfRow:26]))];
  NSString *read = rowWords(pane, 26);
  [pane add:@{@"calls": @[call(at + 199 * 60000.0 + 26000, 5, YES, @"Swiped up", @{@"client": @"Client 1"})]}];
  MVPumpUntilLines(pane, 251);
  NSInteger top = [table rowAtPoint:NSMakePoint(NSMidX(table.visibleRect), NSMinY(table.visibleRect) + 1)];
  MVCheck(@"activity: a run opened whole stays open as calls come", pane.lines == 251 && [table isItemExpanded:[table itemAtRow:27]], [NSString stringWithFormat:@"%lu rows", (unsigned long)pane.lines]);
  MVCheck(@"activity: a call that comes stands above the row scrolled to, which stays where it was", top == 27 && [rowWords(pane, top) isEqual:read], [NSString stringWithFormat:@"row %ld: %@", (long)top, rowWords(pane, top)]);
  // another client begins a run: it opens, and the one the pane opened before it closes
  [pane add:@{@"calls": @[call(at + 199 * 60000.0 + 27000, 5, YES, @"Swiped down", @{@"client": @"Client 9"})]}];
  // 201 runs, two of them open: the new one's call and the 25 of the one opened by a click
  MVPumpUntil(5, ^BOOL {
    return [rowWords(pane, 0) hasPrefix:@"Client 9\n"];
  });
  MVCheck(@"activity: a new run opens, and the one opened as the newest before it closes", pane.lines == 227 && [rowWords(pane, 0) hasPrefix:@"Client 9\n"] && [rowWords(pane, 1) hasPrefix:@"Swiped down\n"], [NSString stringWithFormat:@"%lu rows", (unsigned long)pane.lines]);
  // a search standing: a call that comes is listed where its words match, over the run's others
  NSSearchField *search = [pane valueForKey:@"_search"];
  search.stringValue = @"Swiped";
  [search sendAction:search.action to:search.target];
  NSUInteger matched = pane.lines;
  [pane add:@{@"calls": @[call(at + 199 * 60000.0 + 28000, 5, YES, @"Swiped left", @{@"client": @"Client 9"})]}];
  MVPumpUntil(5, ^BOOL {
    return pane.lines > matched;
  });
  MVCheck(@"activity: a call that comes as a search stands is listed where its words match", matched == 4 && pane.lines == 5 && [rowWords(pane, 1) hasPrefix:@"Swiped left\n"], [NSString stringWithFormat:@"%lu rows, then %lu: %@", (unsigned long)matched, (unsigned long)pane.lines, rowWords(pane, 1)]);
  [window close];
}

void MVCheckActivitySpeed(void) {
  // the slowest of three runs at -O2 on this Mac and a fifth, rounded up (21, 26.5, 5.0 ms); a frame's for a call. The
  // text's size is 6.0 to 6.8 ms in 15 runs over three commits, which three runs at 5.0 had not held: its slowest and a
  // fifth
  const double listedMs = 26, searchedMs = 32, cameMs = 16, sizedMs = 8.2;
  MVOffscreenWindow *window;
  MVActivityPane *pane = paneBehind(&window);
  double at = 1700000000000, listed = 0;
  NSString *times = listedRuns(pane, window, at, &listed);
  NSMutableArray<NSString *> *searched = [NSMutableArray array];
  double search = searchedRuns(pane, window, searched);
  // 50 to the newest run, the 50 oldest calls going with the two oldest runs
  double came = arrivals(pane, window, at + 199 * 60000.0 + 25000, 50, @{@"client": @"Client 1"});
  MVJudgeTime(@"speed: the AI Client lists 200 runs of 5,000 calls, the newest open", [times hasPrefix:@"225 rows"] && listed < listedMs, [NSString stringWithFormat:@"%@ (budget %.0f ms)", times, listedMs]);
  MVJudgeTime(@"speed: the AI Client searches 5,000 calls as a person types", search < searchedMs, [NSString stringWithFormat:@"%.1f ms, its slowest pass (budget %.0f ms): %@", search, searchedMs, [searched componentsJoinedByString:@", "]]);
  MVJudgeTime(@"speed: a call that comes to the AI Client over 5,000 is listed and drawn", pane.lines == 273 && came < cameMs, [NSString stringWithFormat:@"%.1f ms, the slowest of 50 (budget %.0f ms); %lu rows", came, cameMs, (unsigned long)pane.lines]);
  // the text's size a person chose, Large and back, over 5,000 calls: each row as tall as its lines, and drawn
  double sized = MAX(MVShownMs(window, ^{
                       MVSetPaneText(MVPaneTextLarge);
                     }),
                     MVShownMs(window, ^{
                       MVSetPaneText(MVPaneTextSmall);
                     }));
  MVJudgeTime(@"speed: the AI Client's text size changed over 5,000 calls", sized < sizedMs, [NSString stringWithFormat:@"%.1f ms, the slower of Large and back (budget %.1f ms)", sized, sizedMs]);
  [window close];
}

void MVCheckActivity(void) {
  checkWords();
  checkMany();
  checkDrawnAlone();
  checkCopy();
  checkRuns();
  MVCheckActivityRecord();
  MVCheckActivitySize();
}
