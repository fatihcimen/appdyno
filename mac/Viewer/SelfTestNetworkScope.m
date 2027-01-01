// The scope bar over the Network window's list: what each of its chips and menus leaves in the list, what it says of how
// many that is, the hosts hidden, and that all of it fits in either language at every width the window takes.
#import "Choices.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

/// Requests of every kind the bar tells apart: failed, answered by a rule, held by one, and plain, to three hosts.
static NSArray<NSDictionary *> *mixed(void) {
  NSMutableDictionary *mocked = [MVNetworkRequest(3, @"POST", @"https://pay.test/pay", 201, 5) mutableCopy], *held = [MVNetworkRequest(4, @"PUT", @"https://pay.test/card", 0, 0) mutableCopy];
  mocked[@"how"] = @"mocked";
  held[@"holding"] = @{@"at": @"request"};
  held[@"inFlight"] = @YES;
  return @[MVNetworkRequest(1, @"GET", @"https://api.test/a", 200, 5), MVNetworkRequest(2, @"GET", @"https://api.test/b", 404, 5), mocked, held, MVNetworkRequest(5, @"GET", @"https://cdn.test/c.png", 503, 5)];
}

static NSString *keys(MVNetworkPane *pane) {
  return [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
}

/// The whole bar, as it is in a window with no room for the sidebar, which has a row for each chip.
static void narrow(MVNetworkPane *pane) {
  [pane.home setContentSize:NSMakeSize(1040, 760)];
}

/// A press of a chip with a key held, as a person adds one to another.
static void press(MVNetworkPane *pane, NSString *name, NSEventModifierFlags with) {
  NSButton *chip = MVFindControl(pane, name);
  [pane.home layoutIfNeeded];
  NSPoint at = [chip convertPoint:NSMakePoint(NSMidX(chip.bounds), NSMidY(chip.bounds)) toView:nil];
  for (NSNumber *type in @[@(NSEventTypeLeftMouseUp), @(NSEventTypeLeftMouseDown)])
    [NSApp postEvent:[NSEvent mouseEventWithType:type.unsignedIntegerValue location:at modifierFlags:with timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:pane.home.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1] atStart:YES];
  NSEvent *event;
  while ((event = [NSApp nextEventMatchingMask:NSEventMaskLeftMouseDown | NSEventMaskLeftMouseUp untilDate:nil inMode:NSDefaultRunLoopMode dequeue:YES])) [NSApp sendEvent:event];
  MVPump(0.02);
}

/// The items of one of the bar's menus, made as it opens, each with how many it says; and one of them chosen.
static NSArray<NSString *> *items(NSMenu *menu) {
  [menu.delegate menuNeedsUpdate:menu];
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  for (NSMenuItem *item in menu.itemArray)
    if (!item.separatorItem) [all addObject:[item.attributedTitle.string ?: item.title stringByReplacingOccurrencesOfString:@"\t" withString:@" "]];
  return all;
}

static void choose(NSMenu *menu, NSString *title) {
  items(menu);
  NSInteger at = [menu indexOfItemWithRepresentedObject:title];
  if (at >= 0) [menu performActionForItemAtIndex:at];
}

static void checkChips(MVNetworkPane *pane) {
  [pane show:MVNetworkProbing(@[mixed()[0]])];
  NSView *mocked = MVViewNamed(pane, @"networkMocked"), *paused = MVViewNamed(pane, @"networkPaused");
  BOOL none = mocked.hidden && paused.hidden && MVStands(MVFindControl(pane, @"networkAll"), pane) && MVStands(MVFindControl(pane, @"networkFailed"), pane);
  [pane show:MVNetworkProbing(mixed())];
  MVCheck(@"scope: All and Failed always stand over the list, and Mocked and Paused while there are any, each with how many", none && MVStands(mocked, pane) && MVStands(paused, pane) && [mocked.accessibilityLabel hasSuffix:@", 1"] && [paused.accessibilityLabel hasSuffix:@", 1"], [NSString stringWithFormat:@"%@, %@", mocked.accessibilityLabel, paused.accessibilityLabel]);
  press(pane, @"networkMocked", 0);
  NSString *one = keys(pane);
  press(pane, @"networkPaused", 0);
  NSString *other = keys(pane);
  press(pane, @"networkFailed", NSEventModifierFlagCommand);
  NSString *both = keys(pane);
  BOOL two = MVFindControl(pane, @"networkFailed").state == NSControlStateValueOn && MVFindControl(pane, @"networkPaused").state == NSControlStateValueOn && MVFindControl(pane, @"networkAll").state == NSControlStateValueOff;
  press(pane, @"networkPaused", NSEventModifierFlagCommand);
  NSString *left = keys(pane);
  press(pane, @"networkAll", 0);
  MVCheck(@"scope: a click leaves one chip on, a click with \u2318 adds one or takes it away, and All brings every request back", [one isEqual:@"3"] && [other isEqual:@"4"] && [both isEqual:@"2 4 5"] && two && [left isEqual:@"2 5"] && [keys(pane) isEqual:@"1 2 3 4 5"], [@[one, other, both, left, keys(pane)] componentsJoinedByString:@" | "]);
}

static void checkMenus(MVNetworkPane *pane) {
  MVScopeMenu *status = (MVScopeMenu *)MVFindControl(pane, @"networkStatusOf"), *host = (MVScopeMenu *)MVFindControl(pane, @"networkHostOf");
  NSArray<NSString *> *said = items(status.list), *hosts = items(host.list);
  MVCheck(@"scope: each menu lists what there is of its kind with how many, statuses by their class first, and a condition last", [said isEqual:(@[@"Any Status", @"2xx 2", @"4xx 1", @"5xx 1", @"200 1", @"201 1", @"404 1", @"503 1", @"Add Condition…"])] && [hosts isEqual:(@[@"Any Host", @"api.test 2", @"pay.test 2", @"cdn.test 1", @"Add Condition…"])], [[said arrayByAddingObjectsFromArray:hosts] componentsJoinedByString:@", "]);
  choose(status.list, @"4xx");
  BOOL shows = [status.title isEqual:@"Status 4xx"] && status.state == NSControlStateValueOn && [keys(pane) isEqual:@"2"];
  NSString *count = pane.note;
  choose(host.list, @"cdn.test");
  BOOL together = !pane.rows.count && MVStands(status, pane) && MVStands(host, pane);
  [host clear];
  BOOL again = [keys(pane) isEqual:@"2"];
  [status clear];
  MVCheck(@"scope: a choice stands in its menu's own words with a way to clear it, narrows with the others, and the count follows", shows && together && again && [count isEqual:@"1 of 5 match"] && [status.title isEqual:@"Status"] && [keys(pane) isEqual:@"1 2 3 4 5"], [NSString stringWithFormat:@"%d %d %d %@ %@", shows, together, again, count, keys(pane)]);
}

static void checkHidden(MVNetworkPane *pane) {
  [pane act:@"networkHideHost" on:@"1"];
  MVScopeChip *hidden = (MVScopeChip *)MVViewNamed(pane, @"networkShowHidden");
  NSString *one = keys(pane), *says = [NSString stringWithFormat:@"%@ %@", hidden.title, hidden.does];
  BOOL stands = MVStands(hidden, pane);
  [pane act:@"networkHideHost" on:@"3"];
  NSString *two = keys(pane), *more = hidden.title;
  press(pane, @"networkShowHidden", 0);
  MVCheck(@"scope: a host hidden leaves the list, the bar says how many are, and Show brings them back", [one isEqual:@"3 4 5"] && [says isEqual:@"1 host hidden Show"] && stands && [two isEqual:@"5"] && [more isEqual:@"2 hosts hidden"] && [keys(pane) isEqual:@"1 2 3 4 5"] && hidden.hidden, [@[one, says, two, more, keys(pane)] componentsJoinedByString:@" | "]);
}

/// At every width of the window, in each language and at each size of its text, with all of the bar's parts there: none
/// past its edge, none over another, and every one that is gone from it in its Filter menu.
static void checkFits(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVNetworkPane *pane = [MVNetworkPane new];
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [pane openWindow:YES];
    narrow(pane);
    [pane show:MVNetworkProbing(mixed())];
    [pane act:@"networkHideHost" on:@"5"];
    // the longest it says of the groups
    [pane choose:@"networkByEndpoint"];
    [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKeys:@[@"1", @"2"]];
    pane.filter.words = @"test";
    NSView *scope = [pane valueForKey:@"_scope"];
    NSMutableArray<NSString *> *wrong = [NSMutableArray array];
    for (NSNumber *size in @[@(MVPaneTextSmall), @(MVPaneTextMedium), @(MVPaneTextLarge)]) {
      MVSetPaneText((MVPaneText)size.integerValue);
      for (NSNumber *wide in @[@700, @760, @839, @841, @900, @1240, @1600]) {
        [scope setFrameSize:NSMakeSize(wide.doubleValue, NSHeight(scope.frame))];
        scope.needsLayout = YES;
        [scope layout];
        double end = 0;
        NSUInteger menus = 0;
        for (NSView *part in [scope.subviews sortedArrayUsingComparator:^NSComparisonResult(NSView *a, NSView *b) {
               return [@(NSMinX(a.frame)) compare:@(NSMinX(b.frame))];
             }]) {
          if (part.hidden) continue;
          if ([part isKindOfClass:MVScopeMenu.class] && ![part.identifier isEqual:@"networkGroupOf"]) menus++;
          BOOL cut = [part isKindOfClass:NSButton.class] && NSWidth(part.frame) < part.intrinsicContentSize.width - 0.5;
          if (cut || NSMinX(part.frame) < end || NSMaxX(part.frame) > wide.doubleValue) [wrong addObject:[NSString stringWithFormat:@"%@ at %@, text %@: %@", part.identifier ?: part.className, wide, size, NSStringFromRect(part.frame)]];
          end = NSMaxX(part.frame);
        }
        // the four of them stand in a wide window even with all of it there
        if (menus != 4 && (menus != 1 || (wide.doubleValue >= 1240 && size.integerValue == MVPaneTextSmall))) [wrong addObject:[NSString stringWithFormat:@"%lu menus at %@, text %@", menus, wide, size]];
      }
    }
    MVSetPaneText(MVPaneTextSmall);
    // as it stands for most, with nothing hidden and none to compare: four menus from 840 pt on, and one under it
    pane.filter.words = @"";
    [pane.filter clear];
    [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKey:nil];
    NSMutableArray<NSNumber *> *turns = [NSMutableArray array];
    for (NSNumber *wide in @[@839, @840]) {
      [scope setFrameSize:NSMakeSize(wide.doubleValue, 32)];
      [scope layout];
      [turns addObject:@(MVViewNamed(scope, @"networkFilterOf").hidden)];
    }
    if (![turns isEqual:(@[@NO, @YES])]) [wrong addObject:[NSString stringWithFormat:@"one menu gone at 839 and 840: %@", turns]];
    MVCheck([NSString stringWithFormat:@"scope: all of the bar fits at every width and text size, its menus one under 840 pt, in %@", turkish.boolValue ? @"Turkish" : @"English"], !wrong.count, [wrong componentsJoinedByString:@"; "]);
    [pane leaveHome];
  }
  MVTestTurkish(NO);
}

/// What stood each time the main thread went to sleep, as a file of 600 requests was listed where nothing was: the list's
/// place, what the bar counts, the rows, and whether none was said to match.
static void checkLong(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  MVPump(0.05);
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (int i = 0; i < 600; i++) [many addObject:MVNetworkRequest(i, @"GET", [NSString stringWithFormat:@"https://api.test/items/%d", i], 200, 5)];
  NSView *split = [pane valueForKey:@"_split"], *none = [pane valueForKey:@"_none"];
  NSMutableArray<NSString *> *stood = [NSMutableArray array];
  CFRunLoopObserverRef asleep = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopBeforeWaiting, YES, LONG_MAX, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    NSString *all = ((MVScopeChip *)MVViewNamed(pane, @"networkAll")).count, *now = split.hidden ? @"nothing" : [NSString stringWithFormat:@"%@ over %lu%@", all, (unsigned long)pane.rows.count, none.hidden ? @"" : @", none match"];
    if (![stood.lastObject isEqual:now]) [stood addObject:now];
  });
  CFRunLoopAddObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  [pane show:@{@"op": @"network", @"har": @"long.har", @"entries": many}];
  MVPumpUntil(5, ^BOOL { return pane.rows.count == many.count; });
  MVPump(0.05);
  CFRunLoopRemoveObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  CFRelease(asleep);
  if ([stood.firstObject isEqual:@"nothing"]) [stood removeObjectAtIndex:0];
  MVCheck(@"scope: a long file's bar and its list's place stand a pass before the rows, and none is said to match meanwhile", [stood isEqual:(@[@"600 over 0", @"600 over 600"])], [stood componentsJoinedByString:@" | "]);
  // with words that none of them has, it is said at once
  [pane show:@{@"op": @"network",
               @"har": @"empty.har",
               @"entries": @[]}];
  pane.filter.words = @"nowhere";
  [pane show:@{@"op": @"network", @"har": @"long.har", @"entries": many}];
  MVPumpUntil(5, ^BOOL { return !none.hidden; });
  MVCheck(@"scope: a long file that no word of the search is in says so, and lists nothing", !none.hidden && split.hidden && !pane.rows.count, [NSString stringWithFormat:@"%d %d %lu", none.hidden, split.hidden, (unsigned long)pane.rows.count]);
  [pane leaveHome];
}

void MVCheckNetworkScope(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  narrow(pane);
  // a window is put behind the others in a pass after its first: a press posted before it lands beside the chip
  MVPump(0.05);
  NSView *bar = [pane valueForKey:@"_scope"];
  NSUInteger before = bar.subviews.count;
  [pane show:MVNetworkProbing(@[mixed()[0]])];
  MVCheck(@"scope: the bar holds its parts from when it first shows, as AppKit measures what is hidden too", bar.hidden == NO && !before && bar.subviews.count > 8, [NSString stringWithFormat:@"%lu, then %lu", (unsigned long)before, (unsigned long)bar.subviews.count]);
  checkChips(pane);
  checkMenus(pane);
  checkHidden(pane);
  [pane leaveHome];
  checkLong();
  checkFits();
  MVCheckNetworkSources();
}
