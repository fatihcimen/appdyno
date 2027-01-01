// A HAR file opened from the hub with no device chosen: a Network window of the file alone, what it asks of the parent
// and by which name, what it leaves out, and what it says of a file that could not be read.
#import "HarWindow.h"
#import "HubParts.h"
#import "NetworkPane.h"
#import "Open.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSDictionary *request(NSUInteger id, NSString *path, NSUInteger status) {
  return @{@"id": @(id),
           @"method": @"POST",
           @"url": [@"https://shop.test" stringByAppendingString:path],
           @"at": @"2026-11-20T10:00:00.000Z",
           @"status": @(status),
           @"ms": @120};
}

/// What the parent says of the file's window, as it comes in: by that window's name.
static void says(MVApp *app, NSDictionary *message) {
  NSMutableDictionary *named = [message mutableCopy];
  named[@"stage"] = MVHarWindow.stage;
  [app handle:message[@"op"] message:named];
  MVPump(0.05);
}

static NSArray<NSString *> *itemsOf(NSWindow *window) {
  return [[window.toolbar.items valueForKey:@"itemIdentifier"] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"SELF BEGINSWITH 'network'"]];
}

static void checkOpens(MVApp *app, MVHub *hub, NSMutableArray<NSDictionary *> *said) {
  NSMenuItem *opens = [[NSMenuItem alloc] initWithTitle:@"" action:@selector(openDocument:) keyEquivalent:@"o"];
  BOOL offered = [hub validateMenuItem:opens] && [opens.title isEqual:MVWord(@"Open HAR or Report…")] && [MVOpenKinds(NO) containsObject:@"har"];
  MVCheck(@"har window: File › Open… takes a HAR file with no device chosen", offered && !hub.chosenSerial, opens.title);
  [said removeAllObjects];
  [app handle:@"poke" message:@{@"op": @"poke", @"openHar": @"/Users/someone/ci run.har"}];
  MVPump(0.05);
  MVNetworkPane *pane = MVHarWindow.shown.pane;
  NSDictionary *asked = @{@"op": @"control", @"name": @"networkHar", @"file": @"/Users/someone/ci run.har", @"stage": @"har"};
  MVCheck(@"har window: the file is asked for by its path, by the window's own name", [MVHarWindow.stage isEqual:@"har"] && [said containsObject:asked], [said description]);
  MVCheck(@"har window: it opens at once under the file's name and says that it reads it", pane.home.isVisible && [pane.home.title isEqual:@"ci run.har"] && [pane.cardTitle isEqual:MVWord(@"Reading the HAR file")], [NSString stringWithFormat:@"%@ | %@", pane.home.title, pane.cardTitle]);
}

static void checkLists(MVApp *app, NSMutableArray<NSDictionary *> *said) {
  MVNetworkPane *pane = MVHarWindow.shown.pane;
  says(app, @{@"op": @"answer",
              @"name": @"network",
              @"ok": @YES,
              @"text": @"The HAR file is open"});
  says(app, @{@"op": @"network",
              @"har": @"ci run.har",
              @"total": @2,
              @"note": @"The file is incomplete. Some requests may be missing.",
              @"entries": @[request(0, @"/checkout", 500), request(1, @"/cart", 200)]});
  MVCheck(@"har window: its requests stand in the list by their places in the file, under its name, with what it lacks", [[pane.rows valueForKey:@"key"] isEqual:@[@"0", @"1"]] && [pane.home.title isEqual:@"ci run.har"] && [pane.home.subtitle isEqual:@"HAR · Read Only"] && [pane.note isEqual:MVWord(@"The file is incomplete. Some requests may be missing.")], [NSString stringWithFormat:@"%@ | %@ | %@", [pane.rows valueForKey:@"key"], pane.home.title, pane.note]);
  MVCheck(@"har window: the file open says so by its list, and no line at the foot says it again", pane.answer.hidden, nil);
  NSArray *bar = @[@"networkSidebar", @"networkTitle", @"networkFind", @"networkLayout", @"networkMenu"];
  MVCheck(@"har window: its toolbar has the sidebar's button, its title, the search, the card's place and More, and nothing of a capture's", [itemsOf(pane.home) isEqual:bar] && !pane.home.toolbar.allowsUserCustomization, [itemsOf(pane.home) componentsJoinedByString:@" "]);
  [said removeAllObjects];
  [[pane valueForKey:@"_list"] selectKey:@"0"];
  [pane showDetail:@"0"];
  MVPump(0.05);
  NSDictionary *whole = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'networkDetail'"]].lastObject;
  NSSet *live = [NSSet setWithArray:@[@"networkMockFrom", @"networkRepeat", @"networkEditRepeat", @"networkRepeatSome"]];
  NSMutableArray *offered = [NSMutableArray array];
  for (NSString *deed in live)
    if (![pane whyOff:deed on:@"0"]) [offered addObject:deed];
  MVCheck(@"har window: one chosen is asked for whole by the window's name, and what needs a capture is off", [whole[@"stage"] isEqual:@"har"] && [whole[@"id"] isEqual:@0] && !offered.count && [[pane whyOff:@"networkMockFrom" on:@"0"] isEqual:kHarNoRule] && ![pane whyOff:@"networkCurl" on:@"0"], [NSString stringWithFormat:@"%@ | offered %@", whole, offered]);
  // Edit › Find as the window in front takes it: up from its list, which has the keyboard
  NSMenuItem *find = MVControlItem(@"find");
  [pane.home makeFirstResponder:[(MVNetworkTable *)[pane valueForKey:@"_list"] tableView]];
  BOOL taken = [pane.home.firstResponder tryToPerform:find.action with:find];
  MVPump(0.05);
  NSTextField *field = [pane.filter valueForKey:@"_field"];
  BOOL there = field.currentEditor && pane.home.firstResponder == field.currentEditor;
  MVCheck(@"har window: \u2318F goes from its list to its search, and the request chosen stays", taken && there && [pane validateMenuItem:find] && [[[pane valueForKey:@"_list"] selectedKeys] isEqual:@[@"0"]], [NSString stringWithFormat:@"taken %d, %@", taken, NSStringFromClass([pane.home.firstResponder class])]);
  [pane.home makeFirstResponder:nil];
}

static void press(NSWindow *window, unichar key) {
  NSString *said = [NSString stringWithCharacters:&key length:1];
  NSEventModifierFlags flags = key >= NSUpArrowFunctionKey ? NSEventModifierFlagFunction | NSEventModifierFlagNumericPad : 0;
  [window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:flags timestamp:0 windowNumber:window.windowNumber context:nil characters:said charactersIgnoringModifiers:said isARepeat:NO keyCode:0]];
  MVPump(0.05);
}

/// Out of the search with the keyboard alone: Return and the arrow down go on to what it found, Esc empties it first.
static void checkKeys(void) {
  static const unichar kEsc = 0x1b, kReturn = '\r';
  MVNetworkPane *pane = MVHarWindow.shown.pane;
  NSWindow *home = pane.home;
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSString * (^at)(void) = ^NSString * {
    NSString *place = home.firstResponder == list.tableView ? @"list" : [home.firstResponder isKindOfClass:NSText.class] ? @"search"
                                                                                                                         : @"none";
    return [NSString stringWithFormat:@"%@ \"%@\" %@", place, pane.filter.words, [list.selectedKeys componentsJoinedByString:@" "]];
  };
  NSMutableArray<NSString *> *went = [NSMutableArray array];
  [pane.filter focus];
  press(home, NSDownArrowFunctionKey);
  [went addObject:at()];
  [list selectKey:nil];
  [pane.filter focus];
  pane.filter.words = @"cart";
  press(home, kReturn);
  [went addObject:at()];
  [pane.filter focus];
  press(home, kEsc);
  [went addObject:at()];
  press(home, kEsc);
  [went addObject:at()];
  NSArray<NSString *> *want = @[@"list \"\" 0", @"list \"cart\" 1", @"search \"\" 1", @"list \"\" 1"];
  MVCheck(@"har window: Return and the arrow down go from the search to the request chosen, or to the first it found, and Esc empties it, then leaves it", [went isEqual:want], [went componentsJoinedByString:@" | "]);
  // with none found there is nothing to go on to
  [pane.filter focus];
  pane.filter.words = @"nowhere";
  press(home, kReturn);
  press(home, NSDownArrowFunctionKey);
  NSString *none = at();
  press(home, kEsc);
  MVCheck(@"har window: a search that finds nothing keeps the keyboard", [none hasPrefix:@"search \"nowhere\""] && [at() hasPrefix:@"search \"\""], [none stringByAppendingFormat:@" | %@", at()]);
  [home makeFirstResponder:nil];
}

static void checkRefused(MVApp *app, NSMutableArray<NSDictionary *> *said) {
  MVNetworkPane *pane = MVHarWindow.shown.pane;
  [said removeAllObjects];
  [pane.home close];
  MVPump(0.1);
  NSDictionary *closed = @{@"op": @"control", @"name": @"networkHar", @"stage": @"har"};
  MVCheck(@"har window: closed, the parent lets go of the file, and what it says after falls on no one", [said containsObject:closed] && !MVHarWindow.shown, [said description]);
  says(app, @{@"op": @"network",
              @"har": @"late.har",
              @"total": @1,
              @"entries": @[request(0, @"/late", 200)]});
  MVCheck(@"har window: and no window comes back for it", !MVHarWindow.shown, nil);
  [MVHarWindow open:@"/Users/someone/notes.har"];
  pane = MVHarWindow.shown.pane;
  says(app, @{@"op": @"answer",
              @"name": @"network",
              @"ok": @NO,
              @"text": @"That file could not be read as a HAR"});
  NSButton *again = (NSButton *)MVFindNamed(pane, @"networkBegin");
  BOOL offers = again && !again.isHiddenOrHasHiddenAncestor && again.enabled && [again.title isEqual:MVWord(@"Open HAR or Report…")] && again.action == @selector(openDocument:);
  MVCheck(@"har window: a file that could not be read says so where its list would stand, by its name, with the way to another", offers && [pane.home.title isEqual:@"notes.har"] && [pane.cardTitle isEqual:MVWord(@"That file could not be read as a HAR")], [NSString stringWithFormat:@"%@ | %@", pane.cardTitle, again.title]);
  [pane.home close];
  MVPump(0.1);
}

void MVCheckHarWindow(void) {
  NSMenu *menu = NSApp.mainMenu;
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVApp *app = MVHubBehind(said);
  MVHub *hub = [app valueForKey:@"_hub"];
  MVPumpUntilOpen(hub);
  [app handle:@"hub"
      message:@{@"op": @"hub",
                @"devices": @[],
                @"kinds": @[@{@"kind": @"simulator"}]}];
  MVPump(0.1);
  checkOpens(app, hub, said);
  checkLists(app, said);
  checkKeys();
  checkRefused(app, said);
  MVTapEmits(nil);
  [[hub valueForKey:@"_window"] orderOut:nil];
  NSApp.mainMenu = menu;
}
