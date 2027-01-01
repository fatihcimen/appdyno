// The sidebar's places, in a list of their own under the devices: in sight however many devices there are, one row chosen
// over both lists, one way through them by the arrow keys, and Network, which opens the chosen device's or offers one.
#import "HubParts.h"
#import "List.h"
#import "Network.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

static NSArray<NSString *> *placeNames(void) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *one in @[@"Network", @"Tests", @"AI Clients", @"Help"]) [names addObject:MVWord(one)];
  return names;
}

static MVList *devicesOf(MVHub *hub) {
  return [hub valueForKey:@"_list"];
}

static MVList *_Nullable placesOf(MVHub *hub) {
  return MVHubListOf(hub, MVWord(@"Help"));
}

/// The row chosen in each list, the devices' first.
static NSString *chosenIn(MVHub *hub) {
  return [NSString stringWithFormat:@"%@ / %@", devicesOf(hub).selected.title ?: @"none", placesOf(hub).selected.title ?: @"none"];
}

static MVHub *hubOf(NSUInteger many, NSSize size) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray<NSDictionary *> *devices = [NSMutableArray array];
  for (NSUInteger i = 0; i < many; i++) [devices addObject:MVHubDevice([NSString stringWithFormat:@"phone %lu", (unsigned long)i], @"phone", @"running")];
  [hub.room.window setContentSize:size];
  [hub show:@{@"devices": devices}];
  [hub.room.window layoutIfNeeded];
  MVPump(0.2);
  return hub;
}

/// Thirty devices pushed Help and the rest out of sight, so that a person did not know they were there.
static void checkInSight(void) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL ok = YES;
  for (NSNumber *tall in @[@520, @820]) {
    MVHub *hub = hubOf(30, NSMakeSize(1240, tall.doubleValue));
    MVList *devices = devicesOf(hub), *places = placesOf(hub);
    NSTableView *table = places.documentView;
    NSMutableArray<NSString *> *names = [NSMutableArray array];
    BOOL seen = places && places != devices;
    for (MVRow *row in seen ? places.rows : @[]) {
      if (!row.header) [names addObject:row.title];
      seen = seen && NSContainsRect(NSInsetRect(table.visibleRect, 0, -0.5), [table rectOfRow:(NSInteger)[places.rows indexOfObject:row]]);
    }
    double devicesHigh = NSHeight(devices.frame);
    ok = ok && seen && [names isEqual:placeNames()] && !places.hasVerticalScroller && NSMinY([devices convertRect:devices.bounds toView:nil]) >= NSMaxY([places convertRect:places.bounds toView:nil]) - 0.5 && devicesHigh > tall.doubleValue * 0.4;
    [said addObject:[NSString stringWithFormat:@"%@ high: %@, all in sight %d, devices' list %.0f high", tall, [names componentsJoinedByString:@"|"], seen, devicesHigh]];
    [hub.room.window orderOut:nil];
  }
  MVCheck(@"places: under thirty devices each place is in sight, Network first, and the devices keep the larger part", ok, [said componentsJoinedByString:@"; "]);
}

/// One row is chosen at a time, whichever list it stands in.
static void checkOneChosen(void) {
  MVHub *hub = hubOf(3, NSMakeSize(1240, 820));
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  [hub choose:@"phone 1"];
  [said addObject:chosenIn(hub)];
  [hub goTo:@"Help"];
  MVPump(0.3);
  [said addObject:chosenIn(hub)];
  [hub choose:@"phone 2"];
  MVPump(0.3);
  [said addObject:chosenIn(hub)];
  NSArray *want = @[@"phone 1 / none", [@"none / " stringByAppendingString:MVWord(@"Help")], @"phone 2 / none"];
  MVCheck(@"places: one row is chosen over both lists, a device's or a place's", [said isEqual:want], [said componentsJoinedByString:@", then "]);
  [hub.room.window orderOut:nil];
}

static void press(NSView *table, unichar key, unsigned short code) {
  NSString *typed = [NSString stringWithCharacters:&key length:1];
  [table keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:table.window.windowNumber context:nil characters:typed charactersIgnoringModifiers:typed isARepeat:NO keyCode:code]];
}

/// The device in the room as its window's parts stand there.
static MVStage *stageIn(MVHub *hub, NSString *serial) {
  MVStage *stage = [[MVStage alloc] initNamed:serial room:hub.room windowless:NO];
  stage.behind = YES;
  stage.onGone = ^{
  };
  [stage handle:@"attach"
        message:@{@"stage": serial,
                  @"title": serial,
                  @"source": @{@"kind": @"pixels", @"file": @"/nonexistent"},
                  @"look": @{@"frame": @{@"platform": @"ios"}, @"controls": @[@"home"]}}];
  MVPump(0.2);
  return stage;
}

static BOOL networkStands(MVHub *hub) {
  NSWindow *window = [hub holder].inspector.networkWindow;
  BOOL stands = window.isVisible;
  [window close];
  return stands;
}

/// The two are one stop of Tab's, as they are one list to the arrows: the one with the row chosen, and the devices' with
/// none chosen in either.
static void checkOneStop(void) {
  MVHub *hub = hubOf(2, NSMakeSize(1240, 820));
  NSString * (^stops)(void) = ^NSString * {
    return [NSString stringWithFormat:@"%d %d", devicesOf(hub).documentView.canBecomeKeyView, placesOf(hub).documentView.canBecomeKeyView];
  };
  [hub showDevice:nil];
  NSString *none = stops();
  [hub choose:@"phone 1"];
  NSString *device = stops();
  [hub goTo:@"Tests"];
  NSString *place = stops();
  MVCheck(@"places: Tab stops once at the sidebar's lists, at the one with the row chosen", [@[none, device, place] isEqual:@[@"1 0", @"1 0", @"0 1"]], [@[none, device, place] componentsJoinedByString:@", "]);
  [hub.room.window orderOut:nil];
}

/// Down from the last device is the first place and up from there that device, as in the one list they were. Network does
/// not open a window as the arrows pass it: Return does.
static void checkArrows(void) {
  MVHub *hub = hubOf(2, NSMakeSize(1240, 820));
  [hub choose:@"phone 1"];
  MVStage *stage = stageIn(hub, @"phone 1");
  NSWindow *window = hub.room.window;
  NSView *devices = devicesOf(hub).documentView, *places = placesOf(hub).documentView;
  [window makeFirstResponder:devices];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  void (^step)(unichar, unsigned short) = ^(unichar key, unsigned short code) {
    press((NSTableView *)window.firstResponder, key, code);
    MVPump(0.1);
    [said addObject:[NSString stringWithFormat:@"%@ by the %@", chosenIn(hub), window.firstResponder == devices ? @"devices" : window.firstResponder == places ? @"places"
                                                                                                                                                               : @"neither"]];
  };
  // the line that says a kind has none stands between them, as it did
  for (int i = 0; i < 4 && window.firstResponder == devices; i++) step(NSDownArrowFunctionKey, 125);
  NSString *down = said.lastObject;
  BOOL passed = !networkStands(hub);
  press((NSTableView *)window.firstResponder, '\r', 36);
  MVPump(0.3);
  BOOL opened = networkStands(hub);
  NSString *after = [NSString stringWithFormat:@"%@ by the %@", chosenIn(hub), window.firstResponder == devices ? @"devices" : @"places"];
  for (int i = 0; i < 4 && window.firstResponder == devices; i++) step(NSDownArrowFunctionKey, 125);
  step(NSUpArrowFunctionKey, 126);
  NSString *up = said.lastObject;
  NSString *network = [NSString stringWithFormat:@"none / %@ by the places", MVWord(@"Network")];
  MVCheck(@"places: the down arrow goes from the devices on to Network, and the up arrow back to the last device", devices != places && [down isEqual:network] && [up hasSuffix:@"/ none by the devices"], [said componentsJoinedByString:@", then "]);
  MVCheck(@"places: the arrows pass Network and open no window, and Return on it does", passed && opened && [after isEqual:@"phone 1 / none by the devices"], [NSString stringWithFormat:@"passed %d, opened %d, then %@", passed, opened, after]);
  [stage handle:@"quit" message:@{}];
  [window orderOut:nil];
}

/// Network's row as its cell says it: the mark at its end, in words for VoiceOver.
static NSString *endOfNetwork(MVHub *hub) {
  MVList *places = placesOf(hub);
  NSUInteger at = [[places.rows valueForKey:@"title"] indexOfObject:MVWord(@"Network")];
  MVRowCell *cell = [(NSTableView *)places.documentView viewAtColumn:0 row:(NSInteger)at makeIfNecessary:YES];
  return cell.rest ? cell.rest.accessibilityLabel ?: @"unsaid" : @"none";
}

/// Network's row does one thing once a device was chosen, and its arrow says so on every page: it opens that device's
/// window. Before the first, and with the last one shut down, it is a page to choose one on.
static void checkSaysWindow(void) {
  MVHub *hub = hubOf(2, NSMakeSize(1240, 820));
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  [hub showDevice:nil];
  [said addObject:endOfNetwork(hub)];
  [hub choose:@"phone 1"];
  MVStage *stage = stageIn(hub, @"phone 1");
  [said addObject:endOfNetwork(hub)];
  for (NSString *page in @[@"Tests", @"AI Clients", @"Help"]) {
    [hub goTo:page];
    MVPump(0.1);
    [said addObject:endOfNetwork(hub)];
  }
  // one that connects has its window open as it comes
  [hub choose:@"phone 0"];
  [said addObject:endOfNetwork(hub)];
  [stage handle:@"quit" message:@{}];
  NSMutableDictionary *off = [MVHubDevice(@"phone 0", @"phone", @"running") mutableCopy];
  off[@"state"] = @"stopped";
  [hub show:@{@"devices": @[off]}];
  [said addObject:endOfNetwork(hub)];
  NSString *opens = MVWord(@"Opens in its own window");
  NSArray *want = @[@"none", opens, opens, opens, opens, opens, @"none"];
  MVCheck(@"places: Network's row says that it opens a window on every page once a device that runs was chosen", [said isEqual:want], [said componentsJoinedByString:@", then "]);
  [hub.room.window orderOut:nil];
}

/// The first symbol drawn as ink under a view.
static NSView *_Nullable inkIn(NSView *view) {
  if ([view isKindOfClass:MVInk.class]) return view;
  for (NSView *child in view.subviews) {
    NSView *ink = inkIn(child);
    if (ink) return ink;
  }
  return nil;
}

/// Once a device was chosen, Network is that device's window: the device stays in the room, or comes back to it from a page
/// that let it go.
static void checkNetworkOpens(void) {
  MVHub *hub = hubOf(2, NSMakeSize(1240, 820));
  [hub choose:@"phone 1"];
  MVStage *stage = stageIn(hub, @"phone 1");
  [hub goTo:@"Network"];
  MVPump(0.3);
  MVCheck(@"places: Network opens the window of the device in the room, which stays there with its row chosen", networkStands(hub) && !hub.placeShown && [chosenIn(hub) isEqual:@"phone 1 / none"], chosenIn(hub));
  [stage handle:@"quit" message:@{}];
  [hub goTo:@"AI Clients"];
  MVPump(0.3);
  BOOL gone = !hub.chosenSerial;
  [hub goTo:@"Network"];
  MVPump(0.3);
  BOOL back = [hub.chosenSerial isEqual:@"phone 1"] && !hub.placeShown;
  stage = stageIn(hub, @"phone 1");
  MVPump(0.3);
  MVCheck(@"places: from a page that let the device go, Network has it back in the room and opens its window", gone && back && networkStands(hub), [NSString stringWithFormat:@"let go %d, back %d, %@", gone, back, chosenIn(hub)]);
  [stage handle:@"quit" message:@{}];
  [hub.room.window orderOut:nil];
}

/// With none chosen yet, a page to choose one on, whose choice opens its window, or a file.
static void checkNetwork(void) {
  MVHub *hub = hubOf(2, NSMakeSize(1240, 820));
  [hub goTo:@"Network"];
  MVPump(0.3);
  NSView *page = hub.placeShown;
  NSButton *first = MVFindControl(page, @"network:phone 0"), *file = MVFindControl(page, @"networkFile");
  MVCheck(@"places: with none chosen yet Network is a page of the devices that run, and of a file", page && first && file && file.action == @selector(openDocument:) && [chosenIn(hub) isEqual:[@"none / " stringByAppendingString:MVWord(@"Network")]], [NSString stringWithFormat:@"%@, %@, %@", page.className, first.title, chosenIn(hub)]);
  NSMutableArray<NSString *> *bare = [NSMutableArray array];
  for (NSString *name in @[@"network:phone 0", @"networkFile"]) {
    NSView *row = page ? MVFindControl(page, name) : nil, *card = row;
    if (!row) {
      [bare addObject:[name stringByAppendingString:@": not there"]];
      continue;
    }
    while (card && ![NSStringFromClass(card.class) isEqual:@"MVCardView"]) {
      row = [card isKindOfClass:NSStackView.class] ? row : card;
      card = card.superview;
    }
    NSView *mark = inkIn(row);
    double apart = fabs(NSMidY([mark convertRect:mark.bounds toView:nil]) - NSMidY([row convertRect:row.bounds toView:nil]));
    if (!card || !mark || NSHeight(row.frame) < 52 || apart > 0.5) [bare addObject:[NSString stringWithFormat:@"%@: card %d, %.1f tall, its mark %.1f off", name, card != nil, NSHeight(row.frame), apart]];
  }
  MVCheck(@"places: each row of Network stands on a card as those of the pages beside it, its mark in its middle", !bare.count, [bare componentsJoinedByString:@"; "]);
  [first performClick:nil];
  MVPump(0.2);
  BOOL chosen = [hub.chosenSerial isEqual:@"phone 0"] && !hub.placeShown;
  MVStage *stage = stageIn(hub, @"phone 0");
  MVPump(0.3);
  MVCheck(@"places: a device chosen there comes into the room, and its Network window with it", chosen && networkStands(hub), chosenIn(hub));
  // the one left stands in the room until the parent closes it: its window is not the one asked for
  MVWindow *left = [hub holder];
  [hub choose:@"phone 1"];
  [hub goTo:@"Network"];
  MVPump(0.2);
  BOOL early = left.inspector.networkWindow.isVisible;
  // no more does an act of the menu bar go to it: the one chosen is on its way, and the item says so
  NSMenuItem *shake = [[NSMenuItem alloc] initWithTitle:@"" action:@selector(control:) keyEquivalent:@""];
  shake.representedObject = @"shake";
  BOOL waits = ![hub holder] && ![hub validateMenuItem:shake];
  MVCheck(@"menu bar: while the device chosen connects nothing goes to the one just left, and the item says what it waits for", waits && [shake.toolTip isEqual:[NSString stringWithFormat:MVWord(@"%@ isn't connected yet."), @"phone 1"]], shake.toolTip);
  [left.inspector.networkWindow close];
  [stage handle:@"quit" message:@{}];
  stage = stageIn(hub, @"phone 1");
  MVPump(0.3);
  MVCheck(@"places: the window of a device just left is never opened for another", !early && networkStands(hub) && [hub.chosenSerial isEqual:@"phone 1"], [NSString stringWithFormat:@"the one left opened %d", early]);
  [stage handle:@"quit" message:@{}];
  [hub show:@{@"devices": @[MVHubDevice(@"iPhone 16e", @"simulator", @"stopped")]}];
  [hub goTo:@"Network"];
  MVPump(0.3);
  NSButton *start = MVFindControl(hub.placeShown, @"network:iPhone 16e");
  MVCheck(@"places: where none runs it offers those that can be started", [start.title isEqual:MVWord(@"Start")], start.title);
  [hub.room.window orderOut:nil];
}

void MVCheckHubPlaceList(void) {
  checkInSight();
  checkOneChosen();
  checkOneStop();
  checkArrows();
  checkNetworkOpens();
  checkNetwork();
  checkSaysWindow();
}
