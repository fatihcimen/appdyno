// What the hub's window and its room say of what stands in them: a title that is the place's own, a room with nothing to
// choose from, and what VoiceOver hears as a device comes or goes.
#import "HubParts.h"
#import "Peers.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

static NSArray *bothKinds(void) {
  return @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}];
}

static NSString *barName(MVHub *hub) {
  return [[[hub valueForKey:@"_bare"] valueForKey:@"_name"] stringValue];
}

/// The hub's window is called what it shows, wherever AppKit says its name, and the app's other windows hear it as it turns.
static void checkTitles(void) {
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  MVCheck(@"title: with nothing chosen the window and its bar are called by what it lists, not by the app", [window.title isEqual:MVWord(@"Devices")] && [barName(hub) isEqual:MVWord(@"Devices")], [NSString stringWithFormat:@"“%@”, bar “%@”", window.title, barName(hub)]);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL own = YES;
  for (NSString *place in @[@"Help", @"Network", @"Tests", @"AI Clients", @"Connect a Phone"]) {
    [hub goTo:place];
    NSString *heard = [[MVPeers.shared valueForKey:@"_said"] objectForKey:@"title"];
    own = own && [window.title isEqual:MVWord(place)] && [heard isEqual:MVWord(place)];
    [said addObject:[NSString stringWithFormat:@"“%@” heard as “%@”", window.title, heard]];
  }
  [hub openWelcome:nil];
  own = own && [window.title isEqual:MVWord(@"Welcome")];
  [said addObject:window.title];
  MVCheck(@"title: a place names the window, and the app's other windows hear it", own, [said componentsJoinedByString:@", "]);
  [hub skipWelcome:nil];
  [hub show:@{@"devices": @[MVHubDevice(@"iPhone 17 Pro (iOS 27.2)", @"simulator", @"stopped")],
              @"kinds": bothKinds()}];
  [hub choose:@"iPhone 17 Pro (iOS 27.2)"];
  MVCheck(@"title: a device shut down names the window, as one that runs does", [window.title isEqual:@"iPhone 17 Pro"], window.title);
  [window orderOut:nil];
}

/// A device that left its room gives the window's name back to what the hub shows.
static void checkTitleLeft(void) {
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  [hub show:@{@"devices": @[MVHubDevice(@"sim", @"simulator", @"running")],
              @"kinds": bothKinds()}];
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  room.behind = YES;
  [room configure:@{@"title": @"sim"}];
  [room setStatus:@{@"state": @"live"}];
  [room useToolbar];
  NSString *live = window.title;
  [room leave];
  NSString *left = window.title;
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  MVCheck(@"title: a device that leaves the room leaves the window the name of what the hub shows", [live isEqual:@"sim"] && [left isEqual:@"sim"] && [window.title isEqual:MVWord(@"Devices")], [@[live, left, window.title] componentsJoinedByString:@", "]);
  MVTapEmits(nil);
  [window orderOut:nil];
}

/// With no device listed the room tells of making one, not of a list with nothing in it, and offers no pane of nothing.
static void checkNoDevices(void) {
  MVHub *hub = MVOpenHub(NO);
  NSString * (^words)(void) = ^NSString * {
    return [NSString stringWithFormat:@"%@ | %@", [[hub valueForKey:@"_name"] stringValue], [[hub valueForKey:@"_about"] stringValue]];
  };
  BOOL (^switchHidden)(void) = ^BOOL {
    for (NSToolbarItem *item in ((MVRoomView *)hub.room).bare.items)
      if ([item.itemIdentifier isEqual:@"inspector"]) return [[item valueForKey:@"hidden"] boolValue];
    return YES;
  };
  // one that stands open keeps the way to shut it
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  BOOL openHidden = switchHidden();
  ((MVRoomView *)hub.room).slot.item.collapsed = YES;
  [hub show:@{@"devices": @[],
              @"kinds": bothKinds()}];
  NSString *none = words();
  BOOL noneHidden = switchHidden();
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"simulator",
                            @"waiting": @YES}]}];
  NSString *asking = words();
  [hub show:@{@"devices": @[MVHubDevice(@"off", @"simulator", @"stopped")],
              @"kinds": bothKinds()}];
  NSString *some = words();
  BOOL someHidden = switchHidden();
  NSString *choose = [NSString stringWithFormat:@"%@ | %@", MVWord(@"Choose a Device"), MVWord(@"Start a simulator or an emulator in the list, or connect a phone.")];
  MVCheck(@"room: with no device listed it says there is none yet and how one comes; a list still being asked for, or with one in it, is chosen from", [none isEqual:([NSString stringWithFormat:@"%@ | %@", MVWord(@"No Devices Yet"), MVWord(@"Make a simulator or an emulator, or connect a phone.")])] && [asking isEqual:choose] && [some isEqual:choose], [@[none, asking, some] componentsJoinedByString:@" / "]);
  if (@available(macOS 15, *)) MVCheck(@"room: with no device listed the bar has no switch for an Inspector of nothing, and has it back with one", !openHidden && noneHidden && !someHidden, nil);
  NSSearchField *search = [hub valueForKey:@"_search"];
  MVCheck(@"room: the sidebar's search is called what the Edit menu calls it", [search.placeholderAttributedString.string isEqual:MVWord(@"Search Devices")] && [search.accessibilityLabel isEqual:search.placeholderAttributedString.string], search.placeholderAttributedString.string);
  [hub.room.window orderOut:nil];
}

/// A simulator or an emulator is shut down or started; a phone is unplugged or connected: VoiceOver hears which.
static void checkMoved(void) {
  MVHub *hub = MVOpenHub(NO);
  NSMutableArray<NSString *> *said = [NSMutableArray array], *want = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSString *kind in @[@"simulator", @"emulator", @"phone"]) {
      NSArray *up = @[MVHubDevice(@"Pro, 17", kind, @"running")];
      BOOL phone = [kind isEqual:@"phone"];
      [hub show:@{@"devices": @[],
                  @"kinds": bothKinds()}];
      [hub show:@{@"devices": up, @"kinds": bothKinds()}];
      [said addObject:MVLastAnnounced() ?: @"none"];
      [want addObject:MVFormat(phone ? @"%@ connected" : @"%@ started", @[@"Pro, 17"])];
      [hub show:@{@"devices": @[],
                  @"kinds": bothKinds()}];
      [said addObject:MVLastAnnounced() ?: @"none"];
      [want addObject:MVFormat(phone ? @"%@ unplugged" : @"%@ shut down", @[@"Pro, 17"])];
    }
  }
  MVTestTurkish(NO);
  MVCheck(@"voiceover: a simulator or an emulator that comes or goes is said to start or shut down, a phone to be connected or unplugged, whatever its name holds", [said isEqual:want], [NSString stringWithFormat:@"%@, for %@", [said componentsJoinedByString:@" / "], [want componentsJoinedByString:@" / "]]);
  [hub.room.window orderOut:nil];
}

/// The names of the devices the empty room lists, by the buttons on their rows, from the top; none where it lists none.
static NSArray<NSString *> *offered(MVHub *hub) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  NSMutableArray<NSView *> *views = [NSMutableArray arrayWithObject:hub.room];
  while (views.count) {
    NSView *view = views.firstObject;
    [views removeObjectAtIndex:0];
    if ([view isKindOfClass:NSButton.class] && [view.identifier hasPrefix:@"offer:"]) [names addObject:[view.identifier substringFromIndex:6]];
    if (!view.hidden) [views replaceObjectsInRange:NSMakeRange(0, 0) withObjectsFromArray:view.subviews];
  }
  return names;
}

/// With none chosen the room lists what there is: a phone that is ready with who drives it, as no phone is touched before
/// it is chosen, then what is shut down, each a click from standing there.
static void checkOffers(void) {
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  NSMutableDictionary *phone = [MVHubDevice(@"Test Phone", @"phone", @"running") mutableCopy], *locked = [MVHubDevice(@"Locked", @"phone", @"running") mutableCopy];
  phone[@"held"] = @{@"as": @"Six"};
  locked[@"need"] = @"locked";
  NSMutableDictionary *lean = [MVHubDevice(@"lean", @"simulator", @"stopped") mutableCopy];
  lean[@"lean"] = @YES;
  NSMutableArray *devices = [NSMutableArray arrayWithObjects:locked, lean, nil];
  for (NSUInteger i = 1; i < 7; i++) [devices addObject:MVHubDevice([NSString stringWithFormat:@"off%lu", (unsigned long)i], @"simulator", @"stopped")];
  [devices addObject:phone];
  [hub show:@{@"devices": devices, @"kinds": bothKinds()}];
  [hub.room.window layoutIfNeeded];
  NSArray *hoped = @[@"Test Phone", @"off1", @"off2", @"off3"];
  NSButton *choose = MVFindControl(hub.room, @"offer:Test Phone"), *start = MVFindControl(hub.room, @"offer:off2");
  MVCheck(@"room: with none chosen it lists a phone that is ready, then what is shut down but for the one its button starts, four at most", [offered(hub) isEqual:hoped] && [choose.title isEqual:MVWord(@"Choose")] && [start.title isEqual:MVWord(@"Start")], [offered(hub) componentsJoinedByString:@", "]);
  NSMutableArray<NSString *> *words = [NSMutableArray array];
  for (NSView *view in choose.superview.superview.subviews)
    for (NSView *one in [view isKindOfClass:NSStackView.class] ? ((NSStackView *)view).arrangedSubviews : @[view])
      for (NSView *line in [one isKindOfClass:NSStackView.class] ? ((NSStackView *)one).arrangedSubviews : @[one])
        if ([line isKindOfClass:NSTextField.class]) [words addObject:((NSTextField *)line).stringValue];
  MVCheck(@"room: a row says who drives its device", [[words componentsJoinedByString:@"|"] containsString:MVFormat(@"Agent: %@", @[@"Six"])], [words componentsJoinedByString:@"|"]);
  [hub show:@{@"devices": devices, @"kinds": bothKinds()}];
  MVCheck(@"room: a list that says the same again draws no row again", choose && MVFindControl(hub.room, @"offer:Test Phone") == choose && ![[said valueForKey:@"action"] containsObject:@"start"], nil);

  [said removeAllObjects];
  BOOL pressed = [MVClickControl(hub.room.window, start, @"offer:off2")[@"isIt"] boolValue];
  NSDictionary *asked = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'start'"]].firstObject;
  MVCheck(@"room: a row's Start starts that device, which stands there in the list's place", pressed && [asked[@"id"] isEqual:@"off2"] && [hub.room.window.title isEqual:@"off2"] && !offered(hub).count, [NSString stringWithFormat:@"%@ %@", said, offered(hub)]);
  [hub showDevice:nil];
  [said removeAllObjects];
  choose = MVFindControl(hub.room, @"offer:Test Phone");
  NSView *row = choose;
  while (row && ![row respondsToSelector:NSSelectorFromString(@"onClick")]) row = row.superview;
  [hub.room.window layoutIfNeeded];
  NSPoint at = [row convertPoint:NSMakePoint(40, NSMidY(row.bounds)) toView:nil];
  for (NSNumber *kind in @[@(NSEventTypeLeftMouseDown), @(NSEventTypeLeftMouseUp)])
    [row tryToPerform:kind.unsignedIntegerValue == NSEventTypeLeftMouseDown ? @selector(mouseDown:) : @selector(mouseUp:) with:[NSEvent mouseEventWithType:kind.unsignedIntegerValue location:at modifierFlags:0 timestamp:0 windowNumber:hub.room.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
  NSDictionary *select = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'select'"]].lastObject;
  MVCheck(@"room: a click on a row chooses its device", row && [select[@"serial"] isEqual:@"Test Phone"] && [hub.chosen isEqual:@"Test Phone"], said.description);
  NSMutableArray<NSString *> *listed = [NSMutableArray array];
  for (NSArray *few in @[@[lean], @[]]) {
    [hub show:@{@"devices": few, @"kinds": bothKinds()}];
    [hub showDevice:nil];
    [listed addObjectsFromArray:offered(hub)];
  }
  MVCheck(@"room: with no device but the one its button starts, or none, it lists none", !listed.count, [listed componentsJoinedByString:@", "]);

  NSMutableDictionary *again = [devices[2] mutableCopy];
  again[@"id"] = @"off1-made-again";
  for (NSDictionary *one in @[devices[2], again]) {
    [hub show:@{@"devices": @[lean, one],
                @"kinds": bothKinds()}];
    [hub showDevice:nil];
  }
  MVCheck(@"room: a simulator deleted and made again by the same name is the one its row starts", [offered(hub) isEqual:@[@"off1-made-again"]], [offered(hub) componentsJoinedByString:@", "]);
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
}

/// Each sentence shown under a view, the names on its buttons aside.
static NSArray<NSString *> *sentencesIn(NSView *view) {
  if (view.hidden) return @[];
  NSTextField *field = [view isKindOfClass:NSTextField.class] ? (NSTextField *)view : nil;
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  if (field.stringValue.length) [all addObject:field.stringValue];
  for (NSView *sub in view.subviews) [all addObjectsFromArray:sentencesIn(sub)];
  return all;
}

/// A device shut down is told of once, where its screen will be, with why to start it and the way to one that runs. The
/// Inspector beside it, open as it was, has its tabs, dim, and says nothing.
static void checkOff(void) {
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *off = MVHubDevice(@"iPhone 17 Pro", @"simulator", @"stopped"), *up = MVHubDevice(@"Pixel 7", @"emulator", @"running");
  [hub show:@{@"devices": @[off],
              @"kinds": bothKinds()}];
  [hub choose:@"iPhone 17 Pro"];
  MVPump(0.2);
  NSButton *go = MVFindControl(hub.room, @"roomGo");
  BOOL alone = !go || go.hiddenOrHasHiddenAncestor;
  [hub show:@{@"devices": @[off, up],
              @"kinds": bothKinds()}];
  [hub choose:@"iPhone 17 Pro"];
  MVPump(0.2);
  NSString *about = [[hub valueForKey:@"_about"] stringValue];
  NSSplitViewItem *inspector = ((MVRoomView *)hub.room).slot.item;
  NSView *beside = inspector.viewController.view, *tabs = nil;
  for (NSView *view in beside.subviews)
    if ([view.identifier isEqual:@"inspectorDim"]) tabs = view;
  NSArray<NSString *> *said = sentencesIn(beside);
  MVCheck(@"room: a device shut down says why to start it", [about isEqual:MVWord(@"It is shut down. Start it to see its screen, network and speed.")], about);
  MVCheck(@"inspector: beside a device shut down it stands open with its tabs, and says nothing the room says", !inspector.collapsed && !said.count && tabs && !tabs.hiddenOrHasHiddenAncestor && NSMinX(tabs.frame) >= 8, [NSString stringWithFormat:@"%@, tabs %@", [said componentsJoinedByString:@" | "], NSStringFromRect(tabs.frame)]);
  go = MVFindControl(hub.room, @"roomGo");
  NSString *title = go.title;
  BOOL offers = go && !go.hiddenOrHasHiddenAncestor;
  [go performClick:nil];
  MVCheck(@"room: from a device shut down the one that runs is a click away, where one does", alone && offers && [title isEqual:MVFormat(@"Go to %@", @[@"Pixel 7"])] && [hub.chosenSerial isEqual:@"Pixel 7"], [NSString stringWithFormat:@"alone %d, “%@”, then %@", alone, title, hub.chosenSerial]);
  [hub.room.window orderOut:nil];
}

/// The simulator chosen, shut down from under its picture: the room says so at once, with its Start, as it says of one
/// chosen shut down. It was a card with a command for Terminal until the list came round.
static void checkWentOff(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"iPhone 17 Pro", @"simulator", @"running")],
              @"kinds": bothKinds()}];
  [hub choose:@"iPhone 17 Pro"];
  MVPump(0.1);
  __block NSString *asked;
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"action"] isEqual:@"start"]) asked = message[@"id"];
  });
  [hub showStatus:@{@"state": @"waiting", @"title": @"It is shut down", @"fix": @"Start it to see its screen, network and speed.", @"need": @"simulator-off", @"stage": @"iPhone 17 Pro"}];
  NSString *name = [[hub valueForKey:@"_name"] stringValue], *about = [[hub valueForKey:@"_about"] stringValue];
  NSButton *start = MVFindControl(hub.room, @"start"), *again = [hub valueForKey:@"_again"];
  BOOL offers = start && !start.hiddenOrHasHiddenAncestor && again.hidden;
  [start performClick:nil];
  MVTapEmits(nil);
  MVCheck(@"room: a simulator shut down from under its picture is said at once as one chosen shut down is, with its Start", [name isEqual:@"iPhone 17 Pro"] && [about isEqual:MVWord(@"It is shut down. Start it to see its screen, network and speed.")] && offers && [asked isEqual:@"iPhone 17 Pro"], [NSString stringWithFormat:@"%@: %@, offers %d, started %@", name, about, offers, asked]);
  MVTestTurkish(YES);
  [hub showStatus:@{@"state": @"stopped", @"title": @"The device is locked", @"fix": @"Unlock it. The passcode is typed on the device itself. Tried 10 times.", @"need": @"locked", @"stage": @"iPhone 17 Pro"}];
  about = [[hub valueForKey:@"_about"] stringValue];
  MVTestTurkish(NO);
  MVCheck(@"room: why a stream was given up on is said in the window's language, its tries with it", [about isEqual:@"Kilidini açın. Parola cihazda yazılır.\n10 kez denendi."], about);
  [hub.room.window orderOut:nil];
}

void MVCheckHubRoom(void) {
  checkWentOff();
  checkTitles();
  checkTitleLeft();
  checkNoDevices();
  checkMoved();
  checkOffers();
  checkOff();
}
