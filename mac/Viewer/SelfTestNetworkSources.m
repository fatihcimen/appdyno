// The Network window's sidebar: its rows and what each counts, what choosing one narrows the list by and what narrowed
// elsewhere chooses, an iPhone's own services by themselves, a host hidden and shown, its rows by the keyboard and to a
// screen reader, and that a capture told again moves neither the choice nor the place it is scrolled to.
#import "NetworkSources.h"
#import "Place.h"
#import "Poke.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "WindowParts.h"
#import "Words.h"

/// Requests of every kind a row is for, to three hosts: failed, answered by a rule, held by one, and plain.
static NSArray<NSDictionary *> *mixed(void) {
  NSMutableDictionary *mocked = [MVNetworkRequest(3, @"POST", @"https://pay.test/pay", 201, 5) mutableCopy], *held = [MVNetworkRequest(4, @"PUT", @"https://pay.test/card", 0, 0) mutableCopy];
  mocked[@"how"] = @"mocked";
  held[@"holding"] = @{@"at": @"request"};
  held[@"inFlight"] = @YES;
  return @[MVNetworkRequest(1, @"GET", @"https://api.test/a", 200, 5), MVNetworkRequest(2, @"GET", @"https://api.test/b", 404, 5), mocked, held, MVNetworkRequest(5, @"GET", @"https://cdn.test/c.png", 503, 5)];
}

/// One request to each of these hosts, the first of them numbered 1; and the same told as an Android phone's or an iPhone's.
static NSArray<NSDictionary *> *to(NSArray<NSString *> *hosts) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSString *host in hosts) [all addObject:MVNetworkRequest((NSInteger)all.count + 1, @"GET", [NSString stringWithFormat:@"https://%@/x", host], 200, 5)];
  return all;
}

static NSDictionary *of(NSString *platform, NSArray<NSDictionary *> *entries) {
  NSMutableDictionary *told = [MVNetworkProbing(entries) mutableCopy];
  told[@"ways"] = @[@"probe"];
  told[@"platform"] = platform;
  return told;
}

static MVNetworkPane *opened(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 700)];
  return pane;
}

static MVNetworkSources *sources(MVNetworkPane *pane) {
  return [pane valueForKey:@"_sources"];
}

static NSString *said(MVNetworkPane *pane) {
  return [sources(pane).said componentsJoinedByString:@" | "];
}

static NSString *keys(MVNetworkPane *pane) {
  return [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
}

static NSInteger rowOf(MVNetworkPane *pane, NSString *words) {
  NSArray<NSString *> *all = sources(pane).said;
  for (NSUInteger at = 0; at < all.count; at++)
    if ([[all[at] componentsSeparatedByString:@", "].firstObject isEqual:words]) return (NSInteger)at;
  return -1;
}

/// A press of the pointer on a row, as the window gives it to the table: a test's window poses as key for it.
static void press(MVNetworkPane *pane, NSString *words) {
  NSTableView *table = sources(pane).tableView;
  [pane.home layoutIfNeeded];
  NSInteger at = rowOf(pane, words);
  if (at < 0 || at >= table.numberOfRows) return;
  [table scrollRowToVisible:at];
  NSRect row = [table rectOfRow:at];
  NSPoint point = [table convertPoint:NSMakePoint(NSMinX(row) + 60, NSMidY(row)) toView:nil];
  NSEvent * (^event)(NSEventType) = ^(NSEventType type) {
    return [NSEvent mouseEventWithType:type location:point modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:table.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  };
  id<MVKeptBehind> kept = (id<MVKeptBehind>)table.window;
  kept.poses = YES;
  [NSApp postEvent:event(NSEventTypeLeftMouseUp) atStart:YES];
  [table mouseDown:event(NSEventTypeLeftMouseDown)];
  kept.poses = NO;
}

static void key(MVNetworkPane *pane, unichar character) {
  NSString *characters = [NSString stringWithCharacters:&character length:1];
  NSEventModifierFlags flags = NSEventModifierFlagFunction | NSEventModifierFlagNumericPad;
  NSEvent *event = [NSEvent keyEventWithType:NSEventTypeKeyDown
                                    location:NSZeroPoint
                               modifierFlags:flags
                                   timestamp:NSProcessInfo.processInfo.systemUptime
                                windowNumber:pane.home.windowNumber
                                     context:nil
                                  characters:characters
                 charactersIgnoringModifiers:characters
                                   isARepeat:NO
                                     keyCode:character == NSDownArrowFunctionKey ? 125 : character == NSUpArrowFunctionKey ? 126
                                                                                     : character == NSLeftArrowFunctionKey ? 123
                                                                                                                           : 124];
  // through the app, which says what event a key chose by
  [pane.home makeFirstResponder:sources(pane).tableView];
  id<MVKeptBehind> kept = (id<MVKeptBehind>)pane.home;
  kept.poses = YES;
  [NSApp postEvent:event atStart:YES];
  NSEvent *next = [NSApp nextEventMatchingMask:NSEventMaskKeyDown untilDate:nil inMode:NSDefaultRunLoopMode dequeue:YES];
  if (next) [pane.home.firstResponder keyDown:next];
  kept.poses = NO;
}

/// The menu of a row, made as it opens on it: the titles of its items, and one of them chosen.
static NSArray<NSString *> *menuOf(MVNetworkPane *pane, NSString *words, NSString *_Nullable chosen) {
  NSTableView *table = sources(pane).tableView;
  NSInteger at = rowOf(pane, words);
  if (at < 0) return @[];
  [table selectRowIndexes:[NSIndexSet indexSet] byExtendingSelection:NO];
  NSRect row = [table convertRect:[table rectOfRow:at] toView:nil];
  NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:NSMakePoint(NSMidX(row), NSMidY(row)) modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:table.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  NSMenu *menu = [table menuForEvent:event];
  [menu.delegate menuNeedsUpdate:menu];
  NSInteger item = chosen ? [menu indexOfItemWithTitle:MVWord(chosen)] : -1;
  NSArray<NSString *> *titles = [menu.itemArray valueForKey:@"title"];
  if (item >= 0) [menu performActionForItemAtIndex:item];
  else [sources(pane) tell];
  return titles;
}

static void checkRows(void) {
  MVNetworkPane *pane = opened();
  [pane show:MVNetworkProbing(@[mixed()[0]])];
  NSString *one = said(pane);
  [pane show:MVNetworkProbing(mixed())];
  NSString *all = said(pane);
  MVCheck(@"sources: a row for all, for what failed, and for what is mocked, paused or pinned while there is any", [one isEqual:@"All Requests, 1 request | Failed, 0 requests | Hosts | api.test, 1 request"] && [all hasPrefix:@"All Requests, 5 requests | Failed, 2 requests | Mocked, 1 request | Paused, 1 request | Hosts | "], [NSString stringWithFormat:@"%@ ; %@", one, all]);
  MVCheck(@"sources: a row for each host with how many requests, the most first and those as many by name, and that one of them failed", [all hasSuffix:@"Hosts | api.test, 2 requests, 1 failed | pay.test, 2 requests | cdn.test, 1 request, 1 failed"], all);
  // the parent counts the whole capture, of which the list has the latest: with what is under way, which it does not count
  NSMutableDictionary *whole = [MVNetworkProbing(mixed()) mutableCopy];
  whole[@"total"] = @900;
  whole[@"counts"] = @{@"total": @900,
                       @"failed": @40,
                       @"hosts": @{@"api.test": @[@300, @0], @"pay.test": @[@500, @40], @"old.test:8443": @[@100, @0]},
                       @"endpoints": @{}};
  [pane show:whole];
  MVCheck(@"sources: the counts are the whole capture's where the parent gives them, with what is under way", [said(pane) isEqual:@"All Requests, 901 requests | Failed, 40 requests | Mocked, 1 request | Paused, 1 request | Hosts | pay.test, 501 requests, 40 failed | api.test, 300 requests | old.test:8443, 100 requests | cdn.test, 1 request, 1 failed"], said(pane));
  [pane show:MVNetworkProbing(mixed())];
  [pane show:@{@"op": @"network",
               @"pins": @[@2]}];
  NSString *pinned = said(pane);
  [pane show:@{@"op": @"network",
               @"pins": @[]}];
  MVCheck(@"sources: Pinned comes with the first request pinned and goes with the last", [pinned containsString:@"| Paused, 1 request | Pinned, 1 request | Hosts"] && ![said(pane) containsString:@"Pinned"], pinned);
  [pane leaveHome];
}

/// Each row chosen sets what the chips and the menus set, and nothing else stays on beside it.
static void checkChooses(void) {
  MVNetworkPane *pane = opened();
  [pane show:MVNetworkProbing(mixed())];
  MVNetworkNarrow *narrow = pane.filter.narrow;
  BOOL first = [sources(pane).chosen isEqual:@"All Requests"];
  press(pane, @"Failed");
  BOOL failed = narrow.failed && !narrow.mocked && !narrow.chosen.count && [keys(pane) isEqual:@"2 5"] && [sources(pane).chosen isEqual:@"Failed"];
  press(pane, @"Paused");
  BOOL paused = narrow.paused && !narrow.failed && [keys(pane) isEqual:@"4"];
  press(pane, @"pay.test");
  BOOL host = !narrow.paused && [narrow.chosen[@"host"] isEqual:@"pay.test"] && [keys(pane) isEqual:@"3 4"] && [sources(pane).chosen isEqual:@"pay.test"];
  press(pane, @"Mocked");
  BOOL mocked = narrow.mocked && !narrow.chosen.count && [keys(pane) isEqual:@"3"];
  narrow.chosen[@"method"] = @"GET";
  press(pane, @"All Requests");
  BOOL all = !narrow.failed && !narrow.mocked && [narrow.chosen isEqual:@{@"method": @"GET"}] && [keys(pane) isEqual:@"1 2 5"];
  [pane.filter clear];
  // by its name, as a test of a whole window presses it
  NSDictionary *clicked = MVClickControl(pane.home, MVViewNamed(MVNetworkTop(pane), @"networkSource.networkFailed"), @"failed");
  MVCheckRowClick(@"sources: a click finds a row by its name, apart from its chip's", [clicked[@"found"] boolValue] && [sources(pane).chosen isEqual:@"Failed"], clicked.description);
  [pane.filter clear];
  MVCheck(@"sources: a row chosen leaves its own requests in the list alone, and All Requests every one", first && failed && paused && host && mocked && all && [keys(pane) isEqual:@"1 2 3 4 5"], [NSString stringWithFormat:@"%d %d %d %d %d %d", first, failed, paused, host, mocked, all]);

  // from elsewhere: the menu bar's deed, the Filter menu, a search's Clear
  narrow.chosen[@"host"] = @"cdn.test";
  [pane.filter changed:nil];
  NSString *menu = sources(pane).chosen;
  pane.filter.failedOnly = YES;
  NSString *mix = sources(pane).chosen;
  // told again, as a capture that runs is: what is on stays on, though the row chosen says the host alone
  [pane show:MVNetworkProbing(mixed())];
  BOOL stays = narrow.failed && [narrow.chosen[@"host"] isEqual:@"cdn.test"] && [sources(pane).chosen isEqual:@"cdn.test"];
  press(pane, @"cdn.test");
  BOOL alone = !narrow.failed && [narrow.chosen[@"host"] isEqual:@"cdn.test"];
  narrow.chosen[@"host"] = nil;
  narrow.failed = narrow.mocked = YES;
  [pane.filter changed:nil];
  NSString *two = sources(pane).chosen;
  [pane.filter clear];
  MVCheck(@"sources: what is narrowed elsewhere is the row chosen; of a mix it is the host's, else none, and showing it changes nothing", [menu isEqual:@"cdn.test"] && [mix isEqual:@"cdn.test"] && stays && !two && [sources(pane).chosen isEqual:@"All Requests"], [NSString stringWithFormat:@"%@, %@, stays %d, %@, %@", menu, mix, stays, two, sources(pane).chosen]);
  MVCheck(@"sources: the host's row pressed where more than it narrows leaves it alone", alone, nil);

  // a row that holds nothing stays while it is what narrows the list, a host's as well
  narrow.kept = YES;
  [pane.filter changed:nil];
  NSString *kept = sources(pane).chosen;
  press(pane, @"cdn.test");
  [pane show:MVNetworkProbing(@[mixed()[0]])];
  NSString *gone = said(pane);
  MVCheck(@"sources: a row with nothing to count stands while it narrows the list", [kept isEqual:@"Pinned"] && [sources(pane).chosen isEqual:@"cdn.test"] && [gone hasSuffix:@"Hosts | api.test, 1 request | cdn.test, 0 requests"], [NSString stringWithFormat:@"%@ ; %@", kept, gone]);
  [pane leaveHome];
}

/// The hosts an iPhone's own services come to: folded under a heading, hidden and shown together.
static void checkServices(void) {
  MVNetworkPane *pane = opened();
  NSArray<NSString *> *hosts = @[@"api.test", @"gateway.icloud.com", @"17-courier.push.apple.com:5223", @"notapple.com", @"ocsp.digicert.com", @"crl3.digicert.com", @"apple.com", @"ocsp-shop.test"];
  [pane show:of(@"ios", to(hosts))];
  NSString *folded = said(pane);
  MVCheck(@"sources: an iPhone's own services stand apart, folded, with their count, and what only looks like one does not", [folded isEqual:@"All Requests, 8 requests | Failed, 0 requests | Hosts | api.test, 1 request | notapple.com, 1 request | ocsp-shop.test, 1 request | iOS Services, 5 requests, closed"], folded);
  press(pane, @"iOS Services");
  NSString *open = said(pane);
  press(pane, @"iOS Services");
  BOOL again = [said(pane) isEqual:folded] && [sources(pane).chosen isEqual:@"All Requests"];
  MVCheck(@"sources: a press on their heading opens them under it and folds them again, and chooses nothing", again && [open hasSuffix:@"iOS Services, 5 requests, open | 17-courier.push.apple.com:5223, 1 request | apple.com, 1 request | crl3.digicert.com, 1 request | gateway.icloud.com, 1 request | ocsp.digicert.com, 1 request"], open);
  NSButton *hides = MVFindControl(sources(pane), @"networkHideServices");
  NSString *offers = hides.toolTip;
  [hides performClick:nil];
  NSMutableOrderedSet<NSString *> *hidden = pane.filter.narrow.hidden;
  BOOL all = hidden.count == 5 && [keys(pane) isEqual:@"1 4 8"] && [said(pane) containsString:@"iOS Services, 5 requests, hidden, closed"] && [MVFindControl(sources(pane), @"networkHideServices").toolTip isEqual:@"Show iOS Services"];
  // another of them comes as the capture runs
  [pane show:of(@"ios", to([hosts arrayByAddingObject:@"init.itunes.apple.com"]))];
  BOOL next = hidden.count == 6 && [keys(pane) isEqual:@"1 4 8"];
  // all shown by the scope bar's Show: one that comes then is not hidden
  [hidden removeAllObjects];
  [pane.filter changed:nil];
  [pane show:of(@"ios", to([hosts arrayByAddingObjectsFromArray:@[@"init.itunes.apple.com", @"gs-loc.apple.com"]]))];
  BOOL shown = !hidden.count && pane.rows.count == 10;
  MVCheck(@"sources: one button on their heading hides them all, one that comes later too, until a person shows them", [offers isEqual:@"Hide iOS Services"] && all && next && shown, [NSString stringWithFormat:@"%@, all %d, next %d, shown %d: %@", offers, all, next, shown, said(pane)]);
  NSArray<NSString *> *menu = menuOf(pane, @"iOS Services", @"Hide iOS Services");
  BOOL byMenu = [menu isEqual:@[@"Hide iOS Services"]] && hidden.count == 7;
  BOOL back = [menuOf(pane, @"iOS Services", @"Show iOS Services") isEqual:@[@"Show iOS Services"]] && !hidden.count;
  MVCheck(@"sources: and so does its menu", byMenu && back, menu.description);
  // one chosen from elsewhere is in sight
  pane.filter.narrow.chosen[@"host"] = @"apple.com";
  [pane.filter changed:nil];
  MVCheck(@"sources: a service chosen elsewhere opens them, and is the row chosen", [sources(pane).chosen isEqual:@"apple.com"] && [said(pane) containsString:@"iOS Services, 7 requests, open"], said(pane));
  [pane.filter clear];
  [pane show:of(@"android", to(hosts))];
  NSString *android = said(pane);
  [pane show:of(@"ios", to(@[@"api.test"]))];
  NSString *none = said(pane);
  [pane show:of(@"ios", to(hosts))];
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": to(hosts)}];
  MVCheck(@"sources: an Android phone's, a file's, and a capture with none of them have no such heading", ![android containsString:@"iOS"] && [android containsString:@"| apple.com, 1 request"] && ![none containsString:@"iOS"] && ![said(pane) containsString:@"iOS"], [NSString stringWithFormat:@"%@ ; %@ ; %@", android, none, said(pane)]);
  [pane leaveHome];
  // a capture an agent began before the window was opened is told with no ways
  MVNetworkPane *late = opened();
  [late show:@{@"op": @"network", @"capturing": @"probe", @"platform": @"android"}];
  [late show:MVNetworkProbing(to(hosts))];
  MVCheck(@"sources: an Android phone's capture that ran before the window was opened has none either", [said(late) containsString:@"| apple.com, 1 request"] && ![said(late) containsString:@"iOS"], said(late));
  [late leaveHome];
}

/// A host hidden stays in the sidebar, where it is shown again; and what its menu offers.
static void checkHides(void) {
  MVNetworkPane *pane = opened();
  [pane show:MVNetworkProbing(mixed())];
  NSArray<NSString *> *menu = menuOf(pane, @"pay.test", @"Hide This Host");
  NSString *one = keys(pane);
  BOOL marked = [said(pane) containsString:@"pay.test, 2 requests, hidden"];
  NSArray<NSString *> *other = menuOf(pane, @"pay.test", @"Show This Host");
  BOOL back = [keys(pane) isEqual:@"1 2 3 4 5"];
  MVCheck(@"sources: a host's menu hides it, its row saying so, and shows it again", [menu isEqual:(@[@"Show Only This Host", @"Hide This Host"])] && [one isEqual:@"1 2 5"] && marked && [other isEqual:(@[@"Show Only This Host", @"Show This Host"])] && back, [NSString stringWithFormat:@"%@ | %@ | %d | %@ | %d", menu, one, marked, other, back]);
  press(pane, @"pay.test");
  [pane act:@"networkHideHost" on:@"3"];
  BOOL all = [keys(pane) isEqual:@"1 2 5"] && [sources(pane).chosen isEqual:@"All Requests"];
  press(pane, @"pay.test");
  MVCheck(@"sources: the host chosen, hidden, leaves the rest in the list and not nothing; pressed, a hidden one shows again", all && [keys(pane) isEqual:@"3 4"] && !pane.filter.narrow.hidden.count, [NSString stringWithFormat:@"%d, %@", all, keys(pane)]);
  press(pane, @"All Requests");
  [pane act:@"networkHideHost" on:@"3"];
  menuOf(pane, @"cdn.test", @"Show Only This Host");
  MVCheck(@"sources: Show Only This Host chooses its row", [sources(pane).chosen isEqual:@"cdn.test"] && [keys(pane) isEqual:@"5"], keys(pane));
  [pane leaveHome];
}

/// Its rows by the arrow keys, over the headings and the hosts hidden, and as a screen reader has them.
static void checkKeys(void) {
  MVNetworkPane *pane = opened();
  [pane show:of(@"ios", to(@[@"a.test", @"b.test", @"c.test", @"apple.com"]))];
  [pane act:@"networkHideHost" on:@"2"];
  NSMutableArray<NSString *> *walked = [NSMutableArray array];
  for (int i = 0; i < 5; i++) {
    key(pane, NSDownArrowFunctionKey);
    [walked addObject:sources(pane).chosen ?: @"none"];
  }
  BOOL hidden = [pane.filter.narrow.hidden.array isEqual:@[@"b.test"]];
  key(pane, NSRightArrowFunctionKey);
  BOOL open = [said(pane) containsString:@"iOS Services, 1 request, open"];
  key(pane, NSDownArrowFunctionKey);
  NSString *service = sources(pane).chosen;
  key(pane, NSUpArrowFunctionKey);
  key(pane, NSLeftArrowFunctionKey);
  BOOL closed = [said(pane) containsString:@"iOS Services, 1 request, closed"];
  MVCheck(@"sources: the arrows choose the rows one after another, past the headings and a host hidden, which stays so", [[walked componentsJoinedByString:@" "] isEqual:@"Failed a.test c.test c.test c.test"] && hidden, [walked componentsJoinedByString:@" "]);
  MVCheck(@"sources: right opens the phone's own services and left folds them", open && [service isEqual:@"apple.com"] && closed, [NSString stringWithFormat:@"%d %@ %d", open, service, closed]);
  NSTableView *table = sources(pane).tableView;
  [pane.home layoutIfNeeded];
  NSView *cell = [table viewAtColumn:0 row:rowOf(pane, @"b.test") makeIfNecessary:YES], *heading = [table viewAtColumn:0 row:rowOf(pane, @"iOS Services") makeIfNecessary:YES];
  NSArray<NSString *> *acts = [[table rowViewAtRow:rowOf(pane, @"b.test") makeIfNecessary:YES].accessibilityCustomActions valueForKey:@"name"];
  BOOL pressed = [heading accessibilityPerformPress] && [said(pane) containsString:@"iOS Services, 1 request, open"];
  MVCheck(@"sources: a screen reader has each row's words and what its menu does, and opens the heading", table.accessibilityLabel.length && [cell.accessibilityValue isEqual:@"b.test, 1 request, hidden"] && [acts isEqual:(@[@"Show Only This Host", @"Show This Host"])] && pressed && table.canBecomeKeyView, [NSString stringWithFormat:@"%@, %@, %@, %d", table.accessibilityLabel, cell.accessibilityValue, acts, pressed]);
  [pane leaveHome];
}

/// A capture that runs is told again every few seconds: the row chosen, the place and the rows that say the same stay.
static void checkLive(void) {
  MVNetworkPane *pane = opened();
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 0; i < 5000; i++) [many addObject:MVNetworkRequest(i, @"GET", [NSString stringWithFormat:@"https://h%03ld.test/v1/%ld", (long)(i % 300), (long)i], i % 97 ? 200 : 503, 5)];
  [pane show:MVNetworkProbing(many)];
  MVPumpUntil(5, ^BOOL { return pane.rows.count == many.count; });
  NSTableView *table = sources(pane).tableView;
  press(pane, @"h150.test");
  NSScrollView *scroll = table.enclosingScrollView;
  [scroll.contentView scrollToPoint:NSMakePoint(0, 2000)];
  [scroll reflectScrolledClipView:scroll.contentView];
  [pane.home layoutIfNeeded];
  CGFloat place = NSMinY(scroll.contentView.bounds);
  NSInteger in = [table rowAtPoint:NSMakePoint(40, place + 200)];
  NSView *row = [table rowViewAtRow:in makeIfNecessary:YES];
  // a host of its own, and one that is the most asked now
  for (NSInteger i = 0; i < 40; i++) [many addObject:MVNetworkRequest(5000 + i, @"GET", i ? @"https://h299.test/more" : @"https://new.test/", 200, 5)];
  MVNetworkPane *held = pane;
  __block double took = 0;
  took = MVLongestHold(0.3, ^{ [held show:MVNetworkProbing(many)]; }, nil);
  MVPumpUntil(5, ^BOOL { return [sources(held).said containsObject:@"new.test, 1 request"]; });
  [pane.home layoutIfNeeded];
  NSArray<NSString *> *now = sources(pane).said;
  NSString *top = now.count > 3 ? now[3] : @"";
  BOOL stays = [sources(pane).chosen isEqual:@"h150.test"] && fabs(NSMinY(scroll.contentView.bounds) - place) < 0.5 && [top isEqual:@"h299.test, 55 requests"];
  MVCheck(@"sources: a capture told again leaves the row chosen and the place, the host asked the most first", stays, [NSString stringWithFormat:@"%@, %.0f of %.0f, %@", sources(pane).chosen, NSMinY(scroll.contentView.bounds), place, top]);
  MVCheck(@"sources: and a row that says the same is not made again", row && [table rowForView:row] >= 0, nil);
  double again = MVNetworkTimed(pane.home, ^{
    [sources(held) tell];
  });
  MVJudgeTime(@"speed: with 5,000 requests to 300 hosts, the capture told again, the sidebar in it", took < kStallMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (at most %.0f ms); the sidebar's rows with nothing new %.2f ms", took, kStallMs, again]);
  [pane leaveHome];
}

void MVCheckNetworkSources(void) {
  checkRows();
  checkChooses();
  checkServices();
  checkHides();
  checkKeys();
  checkLive();
  MVCheckNetworkSourcesRoom();
}
