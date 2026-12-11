// The Activity pane as a person reads it: runs of work and their calls in a person's words, thousands of them listed with
// the main thread free, found by a search, and reached by the keyboard and a screen reader.
#import "Activity.h"
#import "List.h"
#import "SelfTest.h"
#import "Words.h"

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

/// A row's words as it is drawn.
static NSString *rowWords(MVActivityPane *pane, NSInteger row) {
  NSTableView *table = [pane valueForKey:@"_table"];
  return row < table.numberOfRows ? ((MVActivityCell *)[table viewAtColumn:0 row:row makeIfNecessary:YES]).shownWords : @"";
}

/// The longest pass of the main thread while `seconds` run or `done` comes, each pass from its wake to its sleep.
static double gWoke, gLongest;

static void woke(__unused CFRunLoopObserverRef o, __unused CFRunLoopActivity a, __unused void *i) {
  gWoke = MVNowMs();
}

static void slept(__unused CFRunLoopObserverRef o, __unused CFRunLoopActivity a, __unused void *i) {
  if (gWoke > 0) gLongest = MAX(gLongest, MVNowMs() - gWoke);
  gWoke = 0;
}

static double longestPass(double seconds, BOOL (^done)(void)) {
  CFRunLoopObserverRef wakes = CFRunLoopObserverCreate(NULL, kCFRunLoopAfterWaiting, YES, 0, woke, NULL);
  CFRunLoopObserverRef sleeps = CFRunLoopObserverCreate(NULL, kCFRunLoopBeforeWaiting, YES, 0, slept, NULL);
  CFRunLoopAddObserver(CFRunLoopGetMain(), wakes, kCFRunLoopCommonModes);
  CFRunLoopAddObserver(CFRunLoopGetMain(), sleeps, kCFRunLoopCommonModes);
  gLongest = 0;
  gWoke = MVNowMs();
  MVPumpUntil(seconds, done);
  slept(NULL, 0, NULL);
  CFRunLoopRemoveObserver(CFRunLoopGetMain(), wakes, kCFRunLoopCommonModes);
  CFRunLoopRemoveObserver(CFRunLoopGetMain(), sleeps, kCFRunLoopCommonModes);
  CFRelease(wakes);
  CFRelease(sleeps);
  return gLongest;
}

/// Runs by their gaps and clients, and the words of a call: what it did, at what, why it failed, never a ref or a tool's name.
static void checkWords(void) {
  NSWindow *window;
  MVActivityPane *pane = paneShown(&window);
  MVCheck(@"activity: an empty pane says what to do, and shows no search", [MVWindowParts(window) indexOfObjectPassingTest:^BOOL(NSDictionary *part, __unused NSUInteger at, __unused BOOL *stop) {
                                                                             return [part[@"text"] hasPrefix:@"Nothing yet. Ask an AI client to use this device"];
                                                                           }] != NSNotFound &&
                                                                               ((NSView *)[pane valueForKey:@"_search"]).hidden,
          nil);
  double at = 1700000000000;
  NSMutableArray *calls = [NSMutableArray array];
  // a screenshot of 30 s, then a call 25 s after it began: 5 s after it ended, one run
  [calls addObject:call(at, 30000, YES, @"Take a screenshot", @{})];
  [calls addObject:call(at + 25000, 1322, YES, @"Tapped List", @{})];
  [calls addObject:call(at + 27000, 2001, NO, @"Tap", @{@"on": @"Nothing here", @"failure": @"Not found on the screen"})];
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
  MVActivityCell *heading = [[pane valueForKey:@"_table"] viewAtColumn:0 row:3 makeIfNecessary:YES];
  BOOL pressed = heading.accessibilityRole == NSAccessibilityButtonRole && [heading accessibilityPerformPress];
  heading = [[pane valueForKey:@"_table"] viewAtColumn:0 row:3 makeIfNecessary:YES];
  rows = pane.rowsSeen;
  all = [rows componentsJoinedByString:@" | "];
  NSString *failed = rows.count == 7 ? rows[4] : @"";
  NSString *clock = [NSDateFormatter localizedStringFromDate:[NSDate dateWithTimeIntervalSince1970:(at + 27000) / 1000] dateStyle:NSDateFormatterNoStyle timeStyle:NSDateFormatterMediumStyle];
  MVCheck(@"activity: a screen reader opens a run, a heading being a button, and the run of a long call holds the calls after it", pressed && rows.count == 7 && [heading.accessibilityLabel containsString:@"3 calls"] && [heading.accessibilityLabel hasSuffix:@"open"], all);
  MVCheck(@"activity: a failed call says what it tried, at what and why, at the Mac's time", [failed isEqual:[NSString stringWithFormat:@"Failed: Tap “Nothing here”\nNot found on the screen · %@", clock]], failed);
  MVCheck(@"activity: no ref, tool name or args stands in a row", ![all containsString:@"@"] && ![all containsString:@"_"] && ![all containsString:@"{"], all);
  MVActivityCell *row = [[pane valueForKey:@"_table"] viewAtColumn:0 row:5 makeIfNecessary:YES];
  MVCheck(@"activity: a screen reader hears a call whole, with how long it took", row.accessibilityRole == NSAccessibilityStaticTextRole && [row.accessibilityLabel hasPrefix:@"Tapped List, "] && [row.accessibilityLabel hasSuffix:MVFormat(@"Took %@", @[MVFormat(@"%@ s", @[MVFigure(1.322, 1)])])], row.accessibilityLabel);
  MVCheck(@"activity: the list is named for a screen reader", [[[pane valueForKey:@"_table"] accessibilityLabel] isEqual:@"AI Client"], nil);
  // the keyboard: the heading chosen, Space closes its run
  MVKeyTable *table = [pane valueForKey:@"_table"];
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:3] byExtendingSelection:NO];
  BOOL took = table.onKey(@"open");
  MVPump(0.05);
  MVCheck(@"activity: Space or Return on a chosen heading closes its run, and the row stays chosen", took && pane.lines == 4 && table.selectedRow == 3, [NSString stringWithFormat:@"%lu rows, row %ld", (unsigned long)pane.lines, (long)table.selectedRow]);
  // a search finds a call by its words, in any case and with no marks, and opens the run it is in
  NSSearchField *search = [pane valueForKey:@"_search"];
  search.stringValue = @"NOT FOUND";
  [search sendAction:search.action to:search.target];
  rows = pane.rowsSeen;
  MVCheck(@"activity: a search keeps the calls whose words hold it, under their run", rows.count == 2 && [rows[1] hasPrefix:@"Failed: Tap"], [rows componentsJoinedByString:@" | "]);
  search.stringValue = @"zebra";
  [search sendAction:search.action to:search.target];
  NSTextField *none = [pane valueForKey:@"_noMatch"];
  MVCheck(@"activity: a search that finds nothing says so", pane.lines == 0 && !none.hidden && [none.stringValue isEqual:@"No call matches “zebra”."], none.stringValue);
  search.stringValue = @"";
  [search sendAction:search.action to:search.target];
  // in Turkish: the call's words, the failure's, a client's name kept
  MVTestTurkish(YES);
  [pane add:@{@"calls": @[call(at + 90000, 12, NO, @"Type text", @{@"failure": @"No field had the keyboard"}), call(at + 90100, 5, YES, @"Tapped Settings", @{})]}];
  MVPumpUntil(1, ^BOOL {
    return pane.lines == 6;
  });
  rows = pane.rowsSeen;
  MVTestTurkish(NO);
  all = [rows componentsJoinedByString:@" | "];
  MVCheck(@"activity: in Turkish a call, why it failed and a run's heading are said, and what it touched kept", [all containsString:@"Settings öğesine dokunuldu"] && [all containsString:@"Başarısız: Metin yaz\nKlavye hiçbir alanda değildi"] && [all containsString:@"Test Client\n"], all);
  // an app by the name the device lists it under, in a call listed before the list came and in one after
  [pane add:@{@"calls": @[call(at + 120000, 900, YES, @"Launched dev.appdyno.fixture", @{})]}];
  MVPumpUntil(1, ^BOOL {
    return [pane.rowsSeen componentsJoinedByString:@"|"].length && [[pane.rowsSeen componentsJoinedByString:@"|"] containsString:@"Launched"];
  });
  [pane showApps:@{@"apps": @[@{@"id": @"dev.appdyno.fixture", @"name": @"appdyno fixture"}, @{@"id": @"com.apple.Preferences"}]}];
  NSUInteger listed = pane.lines;
  [pane add:@{@"calls": @[call(at + 121000, 900, YES, @"Launch an app", @{@"on": @"dev.appdyno.fixture"})]}];
  MVPumpUntilLines(pane, listed + 1);
  all = [pane.rowsSeen componentsJoinedByString:@" | "];
  MVCheck(@"activity: an app is named by the name the device lists it under, in the calls before the list came and after", [all containsString:@"Launched appdyno fixture\n"] && [all containsString:@"Launch an app “appdyno fixture”\n"] && ![all containsString:@"dev.appdyno.fixture"], all);
  [window close];
}

/// What the device kept before comes in one telling of thousands, and calls one by one after it: each listed, in order, the
/// main thread never held as long as a person sees.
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
  MVActivityCell *heading = [[pane valueForKey:@"_table"] viewAtColumn:0 row:0 makeIfNecessary:YES];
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
  double slowest = 0;
  for (int i = 1; i <= 100; i++) {
    double one = MVNowMs();
    NSString *said = [NSString stringWithFormat:@"Tapped Next %d", i];
    [pane add:@{@"calls": @[call(at + (6000 + i) * 1000, 3, YES, said, @{})]}];
    // the main thread's own time: the pass that lists it, run as soon as it is due, and the drawing after it
    while (![rowWords(pane, 1) hasPrefix:[said stringByAppendingString:@"\n"]] && MVNowMs() - one < 1000) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true);
    [window displayIfNeeded];
    slowest = MAX(slowest, MVNowMs() - one);
  }
  NSString *each = [NSString stringWithFormat:@"slowest %.1f ms, %lu rows, %@", slowest, (unsigned long)pane.lines, rowWords(pane, 1)];
  MVCheck(@"activity: a call comes in a pass, the list of 5,000 kept", pane.lines == 5001 && [rowWords(pane, 1) hasPrefix:@"Tapped Next 100\n"], each);
  MVJudgeTime(@"activity: a call that comes is listed and drawn within a frame's 16 ms", slowest < 16, each);
  [window close];
}

void MVCheckActivity(void) {
  checkWords();
  checkMany();
}
