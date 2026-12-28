// Where the Network window's sidebar stands: the room it needs and leaves, the button, the menu's item and the key that
// show it and put it away, the scope bar beside it, the place at its foot, and its words read in both looks.
#import "Choices.h"
#import "Defaults.h"
#import "NetworkSources.h"
#import "Passes.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSArray<NSDictionary *> *few(void) {
  return @[MVNetworkRequest(1, @"GET", @"https://api.shop.test/v2/cart", 200, 82), MVNetworkRequest(2, @"GET", @"https://api.shop.test/v2/orders/81", 404, 212), MVNetworkRequest(3, @"POST", @"https://pay.shop.test/v1/intents", 201, 90)];
}

static MVNetworkPane *opened(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  return pane;
}

static void size(MVNetworkPane *pane, double wide) {
  [pane.home setContentSize:NSMakeSize(wide, 700)];
  [pane.home layoutIfNeeded];
}

static MVNetworkSources *sources(MVNetworkPane *pane) {
  return [pane valueForKey:@"_sources"];
}

static BOOL stands(MVNetworkPane *pane) {
  return MVStands(sources(pane), MVNetworkTop(pane)) && NSWidth(sources(pane).frame) > 0;
}

/// The parts of the scope bar that show, by their names, from its start.
static NSString *parts(MVNetworkPane *pane) {
  NSView *bar = [pane valueForKey:@"_scope"];
  [pane.home layoutIfNeeded];
  [bar layout];
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSView *part in [bar.subviews sortedArrayUsingComparator:^NSComparisonResult(NSView *a, NSView *b) {
         return [@(NSMinX(a.frame)) compare:@(NSMinX(b.frame))];
       }])
    if (!part.hidden) [names addObject:[part.identifier stringByReplacingOccurrencesOfString:@"network" withString:@""] ?: @"few"];
  return [names componentsJoinedByString:@" "];
}

static NSArray<NSString *> *items(MVNetworkPane *pane) {
  return [pane.home.toolbar.items valueForKey:@"itemIdentifier"];
}

/// From 1,060 pt on it stands, the list and a request's card each with what it needs; under it the chips are back.
static void checkRoom(void) {
  MVNetworkPane *pane = opened();
  size(pane, 1280);
  BOOL empty = !stands(pane);
  [pane show:MVNetworkProbing(few())];
  BOOL listed = stands(pane) && fabs(NSWidth(sources(pane).frame) - 200) < 0.5;
  MVCheck(@"sources: the sidebar comes with the first request listed, 200 pt wide", empty && listed, [NSString stringWithFormat:@"empty %d, %@", empty, NSStringFromRect(sources(pane).frame)]);
  [pane chooseRequest:@"2"];
  size(pane, 1060);
  NSView *list = [pane valueForKey:@"_list"];
  NSSplitView *split = [pane valueForKey:@"_split"];
  BOOL both = stands(pane) && split.vertical && NSWidth(list.frame) >= pane.listLeast - 0.5 && NSWidth(pane.detailView.frame) >= 419.5;
  NSString *at = [NSString stringWithFormat:@"list %.0f of %.0f, card %.0f, least %.0f", NSWidth(list.frame), pane.listLeast, NSWidth(pane.detailView.frame), pane.besideLeast];
  NSString *light = parts(pane);
  size(pane, 1059);
  BOOL gone = !stands(pane) && split.vertical && NSWidth(split.frame) == 1059;
  NSString *whole = parts(pane);
  size(pane, 1060);
  MVCheck(@"sources: it stands from 1,060 pt on with the list and the card beside each other at their least, and goes under it", both && gone && stands(pane), at);
  MVCheck(@"sources: beside it the bar over the list is Filter, Group and how many; without it every chip and menu is back", [light isEqual:@"FilterOf GroupOf"] && [whole hasPrefix:@"All Failed "] && [whole containsString:@"MethodOf"], [NSString stringWithFormat:@"%@ ; %@", light, whole]);
  size(pane, 1280);
  double card = NSWidth(pane.detailView.frame), was = NSWidth(list.frame);
  [pane toggleSidebar:nil];
  [pane.home layoutIfNeeded];
  double alone = NSWidth(pane.detailView.frame), wider = NSWidth(list.frame);
  [pane toggleSidebar:nil];
  [pane.home layoutIfNeeded];
  MVCheck(@"sources: put away and shown again it gives its room to the list and takes it back, the details as wide as they were", alone == card && wider == was + 200 && NSWidth(pane.detailView.frame) == card && NSWidth(list.frame) == was, [NSString stringWithFormat:@"card %.0f, %.0f, %.0f; list %.0f, %.0f, %.0f", card, alone, NSWidth(pane.detailView.frame), was, wider, NSWidth(list.frame)]);
  MVSetPaneText(MVPaneTextLarge);
  MVPump(0.1);
  [pane.home layoutIfNeeded];
  BOOL large = !stands(pane) || NSWidth(split.frame) >= pane.besideLeast - 0.5;
  size(pane, 2400);
  BOOL wide = stands(pane) && NSWidth(sources(pane).frame) > 300;
  MVSetPaneText(MVPaneTextSmall);
  MVPump(0.1);
  MVCheck(@"sources: at a larger text it is wider, and stands only where the two still have their least", large && wide, [NSString stringWithFormat:@"large %d, wide %d", large, wide]);
  [pane leaveHome];
}

/// A larger text takes the sidebar's room before the list takes the size: the details stay beside the list throughout,
/// where the two alone have the room. And the width it stands from leaves both their least at each size of the text.
static void checkText(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVNetworkPane *pane = opened();
    size(pane, 1280);
    [pane show:MVNetworkProbing(few())];
    [pane chooseRequest:@"2"];
    MVPump(0.05);
    NSSplitView *split = [pane valueForKey:@"_split"];
    for (NSNumber *text in @[@(MVPaneTextLarge), @(MVPaneTextSmall), @(MVPaneTextMedium), @(MVPaneTextSmall)]) {
      MVSetPaneText((MVPaneText)text.integerValue);
      __block NSUInteger turned = 0;
      MVPumpUntil(3, ^BOOL {
        turned += !split.vertical;
        return !MVPassesDue();
      });
      if (turned) [wrong addObject:[NSString stringWithFormat:@"the details went under the list on the way to text %@", text]];
    }
    for (NSNumber *text in @[@(MVPaneTextSmall), @(MVPaneTextMedium), @(MVPaneTextLarge)]) {
      MVSetPaneText((MVPaneText)text.integerValue);
      MVPumpUntil(3, ^BOOL { return !MVPassesDue(); });
      for (double wide = 1040; wide < 1700; wide += 20) {
        size(pane, wide);
        if (!stands(pane)) continue;
        if (pane.listRoom < pane.besideLeast || !split.vertical) [wrong addObject:[NSString stringWithFormat:@"%.0f wide, text %@: %.0f of %.0f", wide, text, pane.listRoom, pane.besideLeast]];
        break;
      }
    }
    MVSetPaneText(MVPaneTextSmall);
    MVPumpUntil(3, ^BOOL { return !MVPassesDue(); });
    [pane leaveHome];
  }
  MVTestTurkish(NO);
  MVCheck(@"sources: another text size moves the sidebar before the list, the details never under it on the way, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// Every width of the list and size of its text, with all that may stand in the bar beside the sidebar.
static void checkBar(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVNetworkPane *pane = opened();
    size(pane, 1280);
    [pane show:MVNetworkProbing(few())];
    [pane act:@"networkHideHost" on:@"3"];
    [pane choose:@"networkByEndpoint"];
    [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKeys:@[@"1", @"2"]];
    if (!turkish.boolValue) {
      NSString *all = parts(pane);
      MVCheck(@"sources: at the bar's end stand the hosts hidden, Compare and how many", [all isEqual:@"FilterOf GroupOf ShowHidden CompareChosen few"], all);
    }
    // two at once, as the chips of a narrow window leave them: no one row says both
    pane.filter.narrow.failed = pane.filter.narrow.mocked = YES;
    pane.filter.narrow.chosen[@"method"] = @"GET";
    [pane.filter changed:nil];
    if (!turkish.boolValue) {
      NSString *two = parts(pane);
      MVCheck(@"sources: what no one row of the sidebar says stands in the bar while it is on", [two hasPrefix:@"FilterOf GroupOf Failed Mocked "], two);
    }
    NSView *bar = [pane valueForKey:@"_scope"];
    for (NSNumber *text in @[@(MVPaneTextSmall), @(MVPaneTextMedium), @(MVPaneTextLarge)]) {
      MVSetPaneText((MVPaneText)text.integerValue);
      for (NSNumber *wide in @[@760, @848, @1028, @1388]) {
        [bar setFrameSize:NSMakeSize(wide.doubleValue, NSHeight(bar.frame))];
        [bar layout];
        double end = 0;
        for (NSView *part in [bar.subviews sortedArrayUsingComparator:^NSComparisonResult(NSView *a, NSView *b) {
               return [@(NSMinX(a.frame)) compare:@(NSMinX(b.frame))];
             }]) {
          if (part.hidden) continue;
          if (NSMinX(part.frame) < end || NSMaxX(part.frame) > wide.doubleValue) [wrong addObject:[NSString stringWithFormat:@"%@ at %@, text %@: %@", part.identifier ?: part.className, wide, text, NSStringFromRect(part.frame)]];
          end = NSMaxX(part.frame);
        }
      }
    }
    MVSetPaneText(MVPaneTextSmall);
    [pane leaveHome];
  }
  MVTestTurkish(NO);
  MVCheck(@"sources: all of the bar beside it fits at every width and text size, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@"; "]);
}

/// The button at the toolbar's start, the Network menu's item and its key: each shows it or puts it away, kept for the
/// next window; and why it is off.
static void checkTurns(void) {
  [MVDefaults() removeObjectForKey:@"networkSidebarHidden"];
  MVNetworkPane *pane = opened();
  size(pane, 1280);
  NSButton *button = [pane valueForKey:@"_aside"];
  BOOL waits = !button.enabled && button.toolTip.length;
  [pane show:MVNetworkProbing(few())];
  MVPump(0.02);
  BOOL first = [items(pane).firstObject isEqual:@"networkSidebar"] && MVStands(button, MVNetworkTop(pane)) && button.enabled && [button.toolTip isEqual:@"Hide Sidebar"] && [button.accessibilityLabel isEqual:@"Hide Sidebar"];
  [pane.home makeFirstResponder:sources(pane).tableView];
  [button performClick:nil];
  BOOL away = !stands(pane) && [button.toolTip isEqual:@"Show Sidebar"] && [parts(pane) hasPrefix:@"All Failed "] && pane.home.firstResponder == ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView;
  MVNetworkPane *next = opened();
  size(next, 1280);
  [next show:MVNetworkProbing(few())];
  BOOL kept = !stands(next);
  [next leaveHome];
  [button performClick:nil];
  MVCheck(@"sources: a button at the toolbar's start puts it away and shows it, and says which; the next window has it as it was left", waits && first && away && kept && stands(pane) && ![MVDefaults() boolForKey:@"networkSidebarHidden"], [NSString stringWithFormat:@"waits %d, first %d, away %d, kept %d", waits, first, away, kept]);

  NSMenu *bar = MVMainMenu(nil);
  MVNetworkMenuJoin(bar, pane);
  NSMenu *menu = [bar itemWithTitle:@"Network"].submenu;
  NSUInteger in = [[menu.itemArray valueForKey:@"identifier"] indexOfObject:@"networkSidebar"];
  NSMenuItem *item = in == NSNotFound ? [NSMenuItem new] : menu.itemArray[in];
  BOOL named = [pane validateMenuItem:item] && [item.title isEqual:@"Hide Sidebar"] && [item.keyEquivalent isEqual:@"s"] && item.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagControl);
  [pane menuChosen:item];
  BOOL turned = !stands(pane) && [pane validateMenuItem:item] && [item.title isEqual:@"Show Sidebar"];
  // the hub's View has the item and the key already, which reach the window in front
  NSMenuItem *view = [[NSMenuItem alloc] initWithTitle:@"" action:@selector(toggleSidebar:) keyEquivalent:@"s"];
  BOOL shows = [pane validateMenuItem:view] && [view.title isEqual:@"Show Sidebar"];
  [NSApp sendAction:view.action to:pane.home.delegate from:view];
  shows = shows && stands(pane);
  size(pane, 1000);
  BOOL why = ![pane validateMenuItem:item] && item.toolTip.length > 20 && ![items(pane) containsObject:@"networkSidebar"];
  size(pane, 1280);
  BOOL back = [items(pane).firstObject isEqual:@"networkSidebar"] && stands(pane);
  MVCheck(@"sources: the Network menu and the View menu turn it by \u2303\u2318S, and say why where the window is too narrow, its button gone", named && turned && shows && why && back, [NSString stringWithFormat:@"named %d, turned %d, View %d, why %d %@, back %d", named, turned, shows, why, item.toolTip, back]);
  MVNetworkMenuLeave(bar);
  NSUInteger twice = 0;
  NSMenu *hub = MVHubMenu(pane);
  MVNetworkMenuJoin(hub, pane);
  for (NSMenuItem *top in hub.itemArray)
    for (NSMenuItem *one in top.submenu.itemArray) twice += [one.keyEquivalent isEqual:@"s"] && one.keyEquivalentModifierMask == (NSEventModifierFlagCommand | NSEventModifierFlagControl);
  MVNetworkMenuLeave(hub);
  MVCheck(@"sources: the hub's menu bar has the key once", twice == 1, [NSString stringWithFormat:@"%lu", (unsigned long)twice]);
  // the button is the window's own, no part of what a person made of the toolbar
  [pane.home.toolbar removeItemAtIndex:(NSInteger)[items(pane) indexOfObject:@"networkClear"]];
  // kept at the main queue's next turn, which a busy machine takes its time to come to
  MVPumpUntil(2, ^BOOL {
    return [MVDefaults() arrayForKey:@"toolbar.network"] != nil;
  });
  NSArray *set = [MVDefaults() arrayForKey:@"toolbar.network"];
  size(pane, 1000);
  size(pane, 1280);
  MVPump(0.05);
  BOOL own = set.count && ![set containsObject:@"networkSidebar"] && [[MVDefaults() arrayForKey:@"toolbar.network"] isEqual:set] && [items(pane).firstObject isEqual:@"networkSidebar"];
  [MVDefaults() removeObjectForKey:@"toolbar.network"];
  MVCheck(@"sources: its button is no part of the toolbar a person made, and comes to that one too", own, [NSString stringWithFormat:@"kept %@, stands %@", set, items(pane)]);
  [pane leaveHome];
}

/// In a window of a file, and what stands at its foot; and a file dropped on it is taken as on the list.
static void checkFoot(void) {
  MVNetworkPane *file = [MVNetworkPane new];
  file.onSend = ^(__unused NSDictionary *message) {
  };
  file.fileAlone = @"file 1";
  [file openWindow:YES];
  size(file, 1280);
  [file show:@{@"op": @"network", @"har": @"shop.har", @"entries": few()}];
  MVPumpUntil(2, ^BOOL { return file.rows.count == 3; });
  MVCheck(@"sources: a HAR file's window has it, and its button", stands(file) && [items(file).firstObject isEqual:@"networkSidebar"] && [[sources(file).said componentsJoinedByString:@" | "] hasSuffix:@"Hosts | api.shop.test, 2 requests, 1 failed | pay.shop.test, 1 request"], [sources(file).said componentsJoinedByString:@" | "]);
  [file leaveHome];
  MVNetworkPane *pane = opened();
  size(pane, 1280);
  [pane show:MVNetworkProbing(few())];
  [pane.home layoutIfNeeded];
  MVNetworkSources *side = sources(pane);
  NSScrollView *rows = side.tableView.enclosingScrollView;
  double before = NSHeight(rows.frame);
  NSTextField *foot = MVText(@"Connected", MVStyleSub);
  [foot.heightAnchor constraintEqualToConstant:40].active = YES;
  side.foot = foot;
  [pane.home layoutIfNeeded];
  NSRect at = [foot convertRect:foot.bounds toView:side];
  BOOL under = MVStands(foot, side) && NSMinY(at) < 20 && before - NSHeight(rows.frame) >= 40 && NSMinY([rows convertRect:rows.bounds toView:side]) >= NSMaxY(at);
  side.foot = nil;
  [pane.home layoutIfNeeded];
  MVCheck(@"sources: what is put at its foot stands under its rows, and they have the room again without it", under && !foot.superview && NSHeight(rows.frame) == before, [NSString stringWithFormat:@"%@, rows %.0f of %.0f", NSStringFromRect(at), NSHeight(rows.frame), before]);
  MVCheck(@"sources: a file dropped on it is taken as one dropped on the list", [side isDescendantOf:pane] && NSWidth(pane.frame) == 1280, NSStringFromRect(pane.frame));
  [pane leaveHome];
}

void MVSweepNetworkSources(MVNetworkPane *pane) {
  // the sweep's own device is an Android one
  MVInspector *inspector = [pane valueForKeyPath:@"_side.inspector"];
  NSString *was = inspector.deviceName;
  inspector.deviceName = @"iPhone 17 Pro";
  NSArray<NSString *> *hosts = @[@"api.example.test", @"api.example.test", @"cdn.example.test", @"telemetry-gateway-eu-1.example.test", @"gateway.icloud.com", @"init.itunes.apple.com", @"17-courier.push.apple.com:5223"];
  NSMutableArray<NSDictionary *> *entries = [NSMutableArray array];
  for (NSString *host in hosts) [entries addObject:MVNetworkRequest((NSInteger)entries.count + 1, @"GET", [NSString stringWithFormat:@"https://%@/v1/feed", host], entries.count == 1 ? 503 : 200, 84)];
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @(floor(MVNow().timeIntervalSince1970) * 1000 - 90000),
               @"ways": @[@"probe"],
               @"platform": @"ios",
               @"entries": entries}];
  MVNetworkNarrow *narrow = pane.filter.narrow;
  [narrow.hidden addObject:@"cdn.example.test"];
  // a service chosen opens its group, which stays open
  for (NSString *host in @[@"gateway.icloud.com", @"api.example.test"]) {
    narrow.chosen[@"host"] = host;
    [pane.filter changed:nil];
  }
  MVSweepLook(pane.home, @"window: network sidebar, an iPhone's services open");
  [pane.filter clear];
  inspector.deviceName = was;
}

/// A long file's sidebar stands with the bar over the list, has its rows in the pass after, and the list's come last:
/// what each pass of the main thread left, each state once.
static void checkLong(void) {
  MVNetworkPane *pane = opened();
  size(pane, 1280);
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 0; i < 600; i++) [many addObject:MVNetworkRequest(i, @"GET", [NSString stringWithFormat:@"https://h%02ld.test/v1/%ld", (long)(i % 30), (long)i], 200, 5)];
  NSMutableArray<NSString *> *left = [NSMutableArray array];
  NSTableView *hosts = sources(pane).tableView, *list = [[pane valueForKey:@"_list"] tableView];
  CFRunLoopObserverRef asleep = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopBeforeWaiting, YES, LONG_MAX, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    if (!stands(pane)) return;
    NSString *state = [NSString stringWithFormat:@"%ld and %ld", (long)hosts.numberOfRows, (long)list.numberOfRows];
    if (![left.lastObject isEqual:state]) [left addObject:state];
  });
  CFRunLoopAddObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  [pane show:@{@"op": @"network", @"har": @"long.har", @"entries": many}];
  MVPumpUntil(5, ^BOOL { return list.numberOfRows == 600; });
  MVPump(0.05);
  CFRunLoopRemoveObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  CFRelease(asleep);
  // all the requests, those that failed, the heading and thirty hosts
  MVCheck(@"sources: a long file's sidebar stands, then has its rows, and then the list has its own, each in a pass of its own", [left isEqual:(@[@"0 and 0", @"33 and 0", @"33 and 600"])], [left componentsJoinedByString:@"; "]);
  [pane leaveHome];
}

void MVCheckNetworkSourcesRoom(void) {
  checkRoom();
  checkLong();
  checkText();
  checkBar();
  checkTurns();
  checkFoot();
}
