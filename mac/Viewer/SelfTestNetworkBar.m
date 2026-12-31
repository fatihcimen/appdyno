// The Network window's toolbar: each of its items whole at every width the window takes, in both languages and whatever
// the capture is doing; the search that takes the room left; what each says and does, and why one does nothing; the
// title the window goes by; the set a person made, kept; and each deed in the menu bar's Network menu as well.
#import "Defaults.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSArray<NSString *> *names(void) {
  return @[@"networkCapture", @"networkClear", @"networkFind", @"networkSpeed", @"networkRules", @"networkLayout", @"networkMenu"];
}

static NSMutableDictionary *running(NSDictionary *more) {
  NSMutableDictionary *m = [MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://api.shop.test/v2/cart", 200, 82), MVNetworkRequest(2, @"GET", @"https://api.shop.test/v2/orders/81", 404, 212)]) mutableCopy];
  m[@"ways"] = @[@"probe", @"trace"];
  m[@"since"] = @(NSDate.date.timeIntervalSince1970 * 1000 - 4000000);
  m[@"rules"] = @[@{@"rule": @"x",
                    @"id": @"aa",
                    @"form": @{@"host": @"a.test", @"does": @"answer"}},
                  @{@"rule": @"y",
                    @"id": @"bb",
                    @"off": @YES,
                    @"form": @{@"host": @"a.test", @"does": @"answer"}},
                  @{@"rule": @"z",
                    @"id": @"cc",
                    @"form": @{@"host": @"a.test", @"does": @"answer"}}];
  [m addEntriesFromDictionary:more];
  return m;
}

/// Each state of the capture the toolbar tells of, by what it is called here.
static NSDictionary<NSString *, NSDictionary *> *states(void) {
  return @{@"off": @{@"op": @"network", @"capturing": @NO, @"ways": @[@"probe", @"trace"], @"entries": @[]},
           @"on": running(@{@"throttle": @"full"}),
           @"slowed": running(@{@"throttle": @"hsdpa"}),
           @"counts": @{@"op": @"network", @"capturing": @"bytes", @"since": @(NSDate.date.timeIntervalSince1970 * 1000 - 4000000), @"entries": @[@{@"direction": @"Received",
                                                                                                                                                    @"host": @"uid 10123",
                                                                                                                                                    @"bytes": @2048}]},
           @"har": @{@"op": @"network", @"har": @"appdyno network 2026-11-22-04-55-12.har", @"entries": @[MVNetworkRequest(1, @"GET", @"https://a.test/x", 200, 3)]}};
}

/// What of the toolbar is away in its overflow, over another item or past the window's edge.
static NSString *astray(MVNetworkPane *pane) {
  NSView *top = MVNetworkTop(pane);
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  CGFloat last = 0;
  for (NSToolbarItem *item in pane.home.toolbar.items) {
    if (!item.view) continue;
    NSRect at = [item.view convertRect:item.view.bounds toView:top];
    if (!MVStands(item.view, top) || NSMinX(at) < last - 0.5) [found addObject:[NSString stringWithFormat:@"%@ at %.0f, %.0f wide, after %.0f", item.itemIdentifier, NSMinX(at), NSWidth(at), last]];
    last = NSMaxX(at);
  }
  return [found componentsJoinedByString:@", "];
}

/// Whether the search is as wide as the room at that width gives it.
static BOOL searches(MVNetworkPane *pane, NSInteger width) {
  double search = NSWidth(pane.filter.frame);
  return search >= 179.5 && search <= 420.5 && (width < 1600 || search >= 419.5);
}

/// Under the title: the field of those words, where they stand whole in it.
static NSTextField *_Nullable fieldOf(NSString *words, NSView *view, NSWindow *home);

static BOOL saidWhole(MVNetworkPane *pane) {
  NSString *said = pane.home.subtitle;
  NSTextField *field = fieldOf(said, MVNetworkTop(pane), pane.home);
  return field && said.length && field.intrinsicContentSize.width <= NSWidth(field.frame) + 1;
}

/// The system moves a toolbar's items to their places in turns of its own after a size or a title changed: within 1 ms
/// here, and past 20 ms on a slow machine. What is still wrong after three seconds is wrong.
static void pumpUntilPlaced(MVNetworkPane *pane, BOOL (^placed)(void)) {
  MVPump(getenv("NET_SLOW") ? 0.5 : 0.02);
  MVPumpUntil(3, ^BOOL {
    [pane.home layoutIfNeeded];
    return placed();
  });
}

static void checkFits(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSMutableArray<NSString *> *wrong = [NSMutableArray array], *wide = [NSMutableArray array];
    MVNetworkPane *pane = [MVNetworkPane new];
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [pane openWindow:YES];
    BOOL grows = YES;
    for (NSNumber *width in @[@760, @860, @1059, @1060, @1151, @1152, @1180, @1600]) {
      [pane.home setContentSize:NSMakeSize(width.doubleValue, 480)];
      for (NSString *state in states()) {
        [pane show:states()[state]];
        // under a device's name as long as they come
        pane.home.subtitle = [@"iPhone 17 Pro Max · " stringByAppendingString:MVWord(@"In-App Capture")];
        pumpUntilPlaced(pane, ^BOOL {
          return !astray(pane).length && searches(pane, width.integerValue);
        });
        NSString *away = astray(pane);
        if (away.length) [wrong addObject:[NSString stringWithFormat:@"%@ %@: %@", width, state, away]];
        if ([state isEqual:@"slowed"]) [wide addObject:[NSString stringWithFormat:@"%.0f at %@", NSWidth(pane.filter.frame), width]];
        grows = grows && searches(pane, width.integerValue);
      }
    }
    MVCheck([NSString stringWithFormat:@"toolbar: each item stands whole and in its place at 760 pt and wider, whatever the capture does, in %@", turkish.boolValue ? @"Turkish" : @"English"], !wrong.count, [wrong componentsJoinedByString:@" | "]);
    MVCheck([NSString stringWithFormat:@"toolbar: the search is 180 pt at least, takes the room the others leave, and 420 at most, in %@", turkish.boolValue ? @"Turkish" : @"English"], grows, [wide componentsJoinedByString:@", "]);
    [pane leaveHome];
  }
  MVTestTurkish(NO);
}

/// The system's own field of these words in the window's title, outside what the window holds.
static NSTextField *_Nullable fieldOf(NSString *words, NSView *view, NSWindow *home) {
  if (view == home.contentView) return nil;
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words]) return (NSTextField *)view;
  for (NSView *child in view.subviews) {
    NSTextField *found = fieldOf(words, child, home);
    if (found) return found;
  }
  return nil;
}

/// Under the title, the device and the way where the system gives them the room, and less words, whole, where it does not.
static void checkUnder(void) {
  NSMutableArray<NSString *> *cut = [NSMutableArray array], *seen = [NSMutableArray array];
  BOOL whole = YES;
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVInspector *inspector = [[MVInspector alloc] initWithFrame:NSMakeRect(0, 0, 320, 600) target:NSApp];
    MVNetworkSide *side = [MVNetworkSide new];
    MVNetworkPane *pane = side.pane;
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [inspector addSubview:side];
    [pane openWindow:YES];
    for (NSString *device in @[@"iPhone 17 Pro", @"iPhone 17 Pro Max", @"iPad Pro 13-inch (M4)"]) {
      inspector.deviceName = device;
      for (NSString *state in @[@"on", @"packets", @"stopped", @"har"])
        for (NSNumber *width in @[@760, @860, @1000, @1060, @1080, @1151, @1152, @1180, @1280]) {
          [pane show:states()[@"on"]];
          if ([state isEqual:@"stopped"]) {
            NSMutableDictionary *ended = [states()[@"on"] mutableCopy];
            ended[@"capturing"] = @NO;
            [pane show:ended];
          } else if ([state isEqual:@"packets"]) [pane show:@{@"op": @"network",
                                                              @"capturing": @"packets",
                                                              @"entries": @[]}];
          else if ([state isEqual:@"har"]) [pane show:states()[@"har"]];
          [pane.home setContentSize:NSMakeSize(width.doubleValue, 480)];
          pumpUntilPlaced(pane, ^BOOL {
            return saidWhole(pane);
          });
          NSString *said = pane.home.subtitle;
          NSTextField *field = fieldOf(said, MVNetworkTop(pane), pane.home);
          double room = NSWidth(field.frame), wants = field.intrinsicContentSize.width;
          if (!saidWhole(pane)) [cut addObject:[NSString stringWithFormat:@"%@ “%@” %.0f in %.0f", width, said, wants, room]];
          if (width.integerValue == 1180 && [state isEqual:@"on"]) whole = whole && [said isEqual:[NSString stringWithFormat:@"%@ · %@", device, MVWord(@"In-App Capture")]];
          if ([device isEqual:@"iPhone 17 Pro"]) [seen addObject:[NSString stringWithFormat:@"%@ %@", width, said]];
        }
    }
    [pane leaveHome];
  }
  MVTestTurkish(NO);
  MVCheck(@"toolbar: under the title no word is cut at any width, whatever the capture does, in English and Turkish", !cut.count, [cut componentsJoinedByString:@" | "]);
  MVCheck(@"toolbar: and as the window opens it says the device and the way whole", whole, [seen componentsJoinedByString:@" | "]);
}

/// The window at its size as it opens and at its least; and what its title says.
static void checkWindow(MVNetworkPane *pane) {
  NSSize opens = pane.home.contentView.frame.size, least = pane.home.contentMinSize;
  // a screen without the width, or without the height for it and its toolbar, has what there was before the sidebar
  NSSize room = NSScreen.mainScreen.visibleFrame.size, wants = NSMakeSize(room.width < 1280 ? 1180 : 1280, room.height < 852 ? 760 : 800);
  MVCheck(@"toolbar: the window opens at 1280 x 800 where the screen has it, and is made as small as 760 x 480", NSEqualSizes(opens, wants) && NSEqualSizes(least, NSMakeSize(760, 480)), [NSString stringWithFormat:@"%@, %@", NSStringFromSize(opens), NSStringFromSize(least)]);
  [pane show:running(@{})];
  NSString *unnamed = [NSString stringWithFormat:@"%@ / %@", pane.home.title, pane.home.subtitle];
  [pane show:running(@{@"app": @"Shop"})];
  NSString *named = [NSString stringWithFormat:@"%@ / %@", pane.home.title, pane.home.subtitle];
  MVCheck(@"toolbar: the window goes by the app where the parent names it, and says how it is captured under it", [unnamed isEqual:@"Network / In-App Capture"] && [named isEqual:@"Shop / In-App Capture"], [NSString stringWithFormat:@"%@ | %@", unnamed, named]);
}

/// What each does and says, and why one does nothing now.
static void checkActs(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVBarAct *go = [pane valueForKey:@"_go"], *rules = [pane valueForKey:@"_ruled"], *place = [pane valueForKey:@"_placed"], *clear = [pane valueForKey:@"_clear"];
  MVBarPopUp *speed = [pane valueForKey:@"_throttle"];
  [pane.home setContentSize:NSMakeSize(1180, 760)];
  [pane show:states()[@"off"]];
  BOOL ahead = rules.enabled && speed.enabled && !clear.enabled && go.enabled;
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"bytes"]}];
  BOOL off = !rules.enabled && !speed.enabled && !clear.enabled && rules.toolTip.length > 20 && [rules.toolTip isEqual:speed.toolTip] && go.enabled;
  MVCheck(@"toolbar: with no capture the rules and the speed are set for the next one, and where none takes them they say what they need", ahead && off, [NSString stringWithFormat:@"%d %d %@ | %@", ahead, off, go.toolTip, rules.toolTip]);
  [pane show:running(@{@"throttle": @"3g"})];
  NSMutableArray<NSString *> *unsaid = [NSMutableArray array];
  for (NSControl *one in @[go, clear, speed, rules, place, [pane valueForKey:@"_more"]])
    if (!one.toolTip.length || !one.accessibilityLabel.length) [unsaid addObject:one.identifier];
  MVCheck(@"toolbar: each button says what it is under the pointer and to a screen reader", !unsaid.count, [unsaid componentsJoinedByString:@", "]);
  MVCheck(@"toolbar: Rules says how many are on, of those there are", rules.enabled && [rules.count isEqual:@"2"] && !rules.brief, rules.count);
  [rules performClick:nil];
  BOOL shown = [[pane valueForKey:@"_onRules"] boolValue] && rules.state == NSControlStateValueOn && MVStands(pane.rules, pane) && MVStands([pane valueForKey:@"_list"], pane);
  [rules performClick:nil];
  MVCheck(@"toolbar: Rules puts the rules beside the requests, and pressed again they are gone", shown && ![[pane valueForKey:@"_onRules"] boolValue] && rules.state == NSControlStateValueOff, nil);
  [sent removeAllObjects];
  [clear performClick:nil];
  [speed selectItemAtIndex:0];
  [speed sendAction:speed.action to:speed.target];
  MVCheck(@"toolbar: Clear List and the speed send what the Network menu's send", [[sent valueForKey:@"name"] isEqual:(@[@"networkClear", @"networkThrottle"])] && [sent.lastObject[@"value"] isEqual:@"full"], sent.description);
  [pane show:running(@{})];
  [pane chooseRequest:@"1"];
  NSSplitView *split = [pane valueForKey:@"_split"];
  NSString *beside = place.symbol;
  BOOL right = split.vertical;
  [place performClick:nil];
  BOOL under = !split.vertical;
  NSString *below = place.symbol;
  [place performClick:nil];
  BOOL back = split.vertical;
  [pane.home setContentSize:NSMakeSize(860, 640)];
  MVPump(0.02);
  BOOL narrow = !place.enabled && !split.vertical && place.toolTip.length && !go.count && go.brief && [rules.count isEqual:@"2"];
  [pane.home setContentSize:NSMakeSize(1180, 760)];
  MVCheck(@"toolbar: the button of the details puts them under the list and back, its mark as they stand; with no room beside the list it is off, and the marks stand without their words", right && under && back && ![beside isEqual:below] && narrow, [NSString stringWithFormat:@"%d %d %d, %@ then %@, narrow %d", right, under, back, beside, below, narrow]);
  [pane chooseRequest:@""];
}

static NSMenuItem *_Nullable itemOf(NSMenu *menu, NSString *name) {
  for (NSMenuItem *item in menu.itemArray)
    if ([item.identifier isEqual:name]) return item;
  return nil;
}

/// What a person can press in the toolbar is in the Network menu, for the one they take off it.
static void checkMenu(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMenu *bar = MVMainMenu(nil);
  MVNetworkMenuJoin(bar, pane);
  NSMenu *menu = [bar itemWithTitle:MVWord(@"Network")].submenu;
  NSMutableArray<NSString *> *missing = [NSMutableArray array];
  for (NSString *name in @[@"networkGo", @"networkRead", @"networkWay", @"networkThrottle", @"networkClear", @"networkReal", @"networkRules", @"networkLayout", @"networkGroupBy", @"networkSortBy", @"networkColumns"])
    if (!itemOf(menu, name)) [missing addObject:name];
  MVCheck(@"toolbar: the Network menu has each thing the toolbar does", !missing.count, [missing componentsJoinedByString:@", "]);
  [pane show:running(@{@"throttle": @"3g"})];
  NSMenuItem *go = itemOf(menu, @"networkGo"), *read = itemOf(menu, @"networkRead"), *speeds = itemOf(menu, @"networkThrottle"), *ways = itemOf(menu, @"networkWay"), *columns = itemOf(menu, @"networkColumns");
  BOOL stops = [pane validateMenuItem:go] && [go.title isEqual:MVWord(@"Stop Capture")] && ![pane validateMenuItem:read];
  [pane menuNeedsUpdate:speeds.submenu];
  NSMenuItem *slow = [speeds.submenu itemWithTitle:@"3G"], *full = speeds.submenu.itemArray.firstObject;
  [sent removeAllObjects];
  BOOL chosen = slow.state == NSControlStateValueOn && [pane validateMenuItem:full];
  [speeds.submenu performActionForItemAtIndex:0];
  MVCheck(@"toolbar: the menu stops the capture, and has the speeds, the one that holds checked", stops && chosen && [sent.lastObject[@"value"] isEqual:@"full"], [NSString stringWithFormat:@"%@, %d, %@", go.title, chosen, sent]);
  [pane show:states()[@"off"]];
  [pane menuNeedsUpdate:ways.submenu];
  BOOL starts = [pane validateMenuItem:go] && [go.title isEqual:MVWord(@"Start Capture")] && ways.submenu.numberOfItems == 2 && [pane validateMenuItem:ways.submenu.itemArray[1]];
  [ways.submenu performActionForItemAtIndex:1];
  [sent removeAllObjects];
  [pane menuChosen:go];
  MVCheck(@"toolbar: and starts one, by the way chosen in it", starts && [sent.firstObject[@"via"] isEqual:@"trace"], sent.description);
  [pane show:@{@"op": @"answer",
               @"ok": @NO,
               @"text": @"no"}];
  [pane show:running(@{})];
  MVPump(0.02);
  [pane menuNeedsUpdate:columns.submenu];
  MVCheck(@"toolbar: the menu has the list's columns, as its header's has them", [columns.submenu.itemArray valueForKey:@"title"] && [itemOf(columns.submenu, @"type").title isEqual:MVWord(@"Type")] && itemOf(columns.submenu, @"host").state == NSControlStateValueOn, [[columns.submenu.itemArray valueForKey:@"title"] componentsJoinedByString:@", "]);
  MVNetworkMenuLeave(bar);
}

/// A toolbar changed is the next window's too, and one put back as it was made is kept as none.
static void checkKept(MVNetworkPane *pane) {
  NSToolbar *bar = pane.home.toolbar;
  NSArray *was = [bar.items valueForKey:@"itemIdentifier"];
  BOOL may = bar.allowsUserCustomization;
  NSMutableArray<NSString *> *pictured = [NSMutableArray array];
  for (NSString *name in names()) {
    NSToolbarItem *one = [pane toolbar:bar itemForItemIdentifier:name willBeInsertedIntoToolbar:NO];
    if (!one.image || one.view || !one.paletteLabel.length) [pictured addObject:name];
  }
  NSUInteger at = [was indexOfObject:@"networkClear"];
  [bar removeItemAtIndex:(NSInteger)at];
  MVPump(0.05);
  MVNetworkPane *next = [MVNetworkPane new];
  next.onSend = ^(__unused NSDictionary *message) {
  };
  [next openWindow:YES];
  NSArray *kept = [next.home.toolbar.items valueForKey:@"itemIdentifier"];
  [next leaveHome];
  [bar insertItemWithItemIdentifier:@"networkClear" atIndex:(NSInteger)at];
  MVPump(0.05);
  BOOL none = ![MVDefaults() objectForKey:@"toolbar.network"];
  // View's Hide Toolbar, which goes to the front window's delegate first
  NSMenuItem *hide = [[NSMenuItem alloc] initWithTitle:@"" action:NSSelectorFromString(@"toggleBar:") keyEquivalent:@""];
  id front = pane.home.delegate;
  BOOL takes = [front respondsToSelector:hide.action], hid = NO, says = NO;
  if (takes) {
    [NSApp sendAction:hide.action to:front from:hide];
    hid = !bar.visible;
    says = [front validateMenuItem:hide] && [hide.title isEqual:MVWord(@"Show Toolbar")];
    [NSApp sendAction:hide.action to:front from:hide];
  }
  MVCheck(@"toolbar: Hide Toolbar in the View menu is this window's own while it is in front", takes && hid && says && bar.visible, [NSString stringWithFormat:@"takes %d, hid %d, says %d", takes, hid, says]);
  MVCheck(@"toolbar: a person may change it, each item with its picture and its words in the palette", may && !pictured.count, [pictured componentsJoinedByString:@", "]);
  MVCheck(@"toolbar: an item taken off is off the next window's too, and put back nothing is kept", ![kept containsObject:@"networkClear"] && kept.count == was.count - 1 && none && [[bar.items valueForKey:@"itemIdentifier"] isEqual:was], [NSString stringWithFormat:@"%@ | none kept %d", [kept componentsJoinedByString:@" "], none]);
}

/// Find where a person took the search off the toolbar, or hid the toolbar: it is there again, with the keyboard in it.
static void checkFind(MVNetworkPane *pane) {
  NSToolbar *bar = pane.home.toolbar;
  [pane show:running(@{})];
  NSArray *was = [bar.items valueForKey:@"itemIdentifier"];
  [bar removeItemAtIndex:(NSInteger)[was indexOfObject:@"networkFind"]];
  bar.visible = NO;
  MVPump(0.05);
  [pane focusFilter];
  MVPump(0.05);
  NSTextField *field = [pane.filter valueForKey:@"_field"];
  MVCheck(@"toolbar: Find brings back the search a person took off it, and the toolbar they hid, with the keyboard in the search", bar.visible && [[bar.items valueForKey:@"itemIdentifier"] isEqual:was] && pane.filter.window == pane.home && field.currentEditor, [NSString stringWithFormat:@"visible %d, enabled %d, in its window %d, first %@, %@", bar.visible, pane.filter.enabled, pane.filter.window == pane.home, [pane.home.firstResponder class], [[bar.items valueForKey:@"itemIdentifier"] componentsJoinedByString:@" "]]);
  [pane.home makeFirstResponder:nil];
  [MVDefaults() removeObjectForKey:@"toolbar.network"];
}

/// A toolbar changed, and Find pressed, as the window goes with its device: what waits for the next turn finds no pane.
static void checkGone(void) {
  __weak MVNetworkPane *left = nil;
  @autoreleasepool {
    MVNetworkPane *pane = [MVNetworkPane new];
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [pane openWindow:YES];
    [pane show:running(@{})];
    NSToolbar *bar = pane.home.toolbar;
    [bar removeItemAtIndex:(NSInteger)[[bar.items valueForKey:@"itemIdentifier"] indexOfObject:@"networkFind"]];
    [pane focusFilter];
    [pane leaveHome];
    left = pane;
  }
  BOOL gone = !left;
  MVPump(0.05);
  MVCheck(@"toolbar: one changed as its device's window goes keeps nothing of it, and asks nothing of it after", gone && ![MVDefaults() objectForKey:@"toolbar.network"], [NSString stringWithFormat:@"gone %d", gone]);
}

void MVCheckNetworkBar(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  MVPump(0.05);
  checkWindow(pane);
  checkActs(pane, sent);
  checkMenu(pane, sent);
  checkKept(pane);
  checkFind(pane);
  [pane leaveHome];
  checkGone();
  checkUnder();
  checkFits();
}
