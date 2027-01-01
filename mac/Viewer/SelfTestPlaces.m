// AI Clients and Help with no parent: what each real click asks of it, and what its answers show. A device run has the parent.
#import "SelfTestPlaces.h"
#import "HubHelpParts.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gAsked;

NSArray<NSDictionary *> *MVHubParts(MVHub *hub) {
  return MVWindowParts([hub windowNamed:nil]);
}

/// Every button of a page that says the same word as another is heard apart: six of Help's said Copy, and no more.
NSArray<NSString *> *MVHeardAlike(NSView *view) {
  NSCountedSet<NSString *> *heard = [NSCountedSet set];
  NSMutableArray<NSView *> *left = [NSMutableArray arrayWithObject:view];
  while (left.count) {
    NSView *at = left.lastObject;
    [left removeLastObject];
    if ([at isKindOfClass:NSButton.class] && !at.hiddenOrHasHiddenAncestor) [heard addObject:at.accessibilityLabel ?: ((NSButton *)at).title];
    [left addObjectsFromArray:at.subviews];
  }
  NSMutableArray<NSString *> *alike = [NSMutableArray array];
  for (NSString *one in heard)
    if ([heard countForObject:one] > 1) [alike addObject:one];
  return alike;
}

NSString *MVPlaceSays(MVHub *hub) {
  return [[MVHubParts(hub) valueForKey:@"text"] componentsJoinedByString:@"|"];
}

BOOL MVPlaceHas(MVHub *hub, NSString *name) {
  return MVFindControl(hub.room.window.contentView, name) != nil;
}

/// A real click, and the one word it asked of the parent. AI Clients reads its list again every 2 s, on whose turn that is
/// the last thing asked.
NSDictionary *_Nullable MVPlaceClicked(MVHub *hub, NSString *name) {
  [gAsked removeAllObjects];
  [hub pokeClick:name];
  MVPump(0.1);
  for (NSDictionary *asked in gAsked.reverseObjectEnumerator)
    if (![asked[@"do"] isEqual:@"list"]) return asked;
  return gAsked.lastObject;
}

static void checkHelp(MVHub *hub) {
  NSSplitViewItem *inspector = ((MVRoomView *)hub.room).slot.item;
  // where macOS posts no click, Help is chosen for what is read of it after
  if (!MVPokeRow(hub, @"Help")) MVChooseHubRowForSetUp(hub, @"Help");
  MVPump(0.2);
  MVCheckRowClick(@"help: a real click on its row takes the room", [hub.placeShown isKindOfClass:MVHelpPane.class], nil);
  MVCheck(@"help: it has no Inspector beside it", inspector.collapsed, nil);
  MVHelpPane *help = (MVHelpPane *)hub.placeShown;
  // its parts come a pass each
  MVPumpUntil(5, ^BOOL {
    return !MVPassesDue();
  });
  [help fillDevice:@{@"name": @"A Phone, Blue"} app:@"Some, App"];
  [help fillOpen:MVPaneNetwork];
  NSArray<NSString *> *alike = MVHeardAlike(help);
  MVCheck(@"help: a screen reader tells each of its buttons from the others", !alike.count, [alike componentsJoinedByString:@", "]);
  [help fillOpen:-1];
  [hub pokeClick:@"helpNumbers"];
  MVPump(0.05);
  NSString *words = MVPlaceSays(hub);
  [hub pokeClick:@"helpNumbers"];
  for (NSString *word in @[@"could not judge", @"noisy", @"mirrored", @"modelled"]) MVCheck([@"help: says what this means: " stringByAppendingString:word], [words containsString:MVWord(word)], nil);
  MVCheck(@"help: Check the Connection asks for it", [MVPlaceClicked(hub, @"runDoctor")[@"do"] isEqual:@"doctor"], nil);
  [hub showClients:@{@"doctor": @[@{@"name": @"adb",
                                    @"ok": @NO,
                                    @"detail": @"not found",
                                    @"fix": @"get it"},
                                  @{@"name": @"node",
                                    @"ok": @YES,
                                    @"detail": @"22"}]}];
  MVPump(0.1);
  MVCheck(@"help: its checks stand there, with what to do", [MVPlaceSays(hub) containsString:@"get it"], nil);
  NSMenu *bar = MVHubMenu(hub);
  NSMenuItem *item = [bar.itemArray.lastObject.submenu itemAtIndex:0];
  MVCheck(@"help: command-? opens it", [item.keyEquivalent isEqual:@"?"] && item.action == @selector(openHelp:), nil);
}

/// The label in sight whose words are `words`.
static NSTextField *_Nullable labelSaying(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words]) return (NSTextField *)view;
  for (NSView *part in view.subviews) {
    NSTextField *found = part.hidden ? nil : labelSaying(part, words);
    if (found) return found;
  }
  return nil;
}

/// Whom each client's mark shows, down the page: its app's file, or a letter.
static void marksIn(NSView *view, NSMutableArray<NSString *> *shows) {
  if (view.hidden) return;
  if ([view.identifier isEqual:@"agentTile"]) return [shows addObject:NSWidth(view.bounds) == 28 ? [view valueForKey:@"shows"] : @"of another size"];
  for (NSView *part in view.subviews) marksIn(part, shows);
}

/// A client is known by the same mark here as under the device it drives: a terminal's symbol was that of three in four.
static void checkMarks(MVHub *hub) {
  NSString *app = @"/System/Library/CoreServices/Finder.app";
  [hub showClients:@{@"rows": @[@{@"name": @"One", @"state": @"connected", @"file": @"/x/one", @"app": app}, @{@"name": @"Two", @"state": @"added", @"file": @"/x/two"}, @{@"name": @"Six", @"state": @"connected"}],
                     @"browser": @[@"Six"]}];
  [hub goTo:@"AI Clients"];
  MVPump(0.2);
  NSMutableArray<NSString *> *shows = [NSMutableArray array];
  marksIn(hub.placeShown, shows);
  MVCheck(@"clients: each has the icon of its app, or its name's first letter where it has none here, as under a device it drives", [shows isEqual:(@[app, @"T", @"S"])], [shows componentsJoinedByString:@", "]);
}

static void checkSidebar(MVHub *hub) {
  NSSplitViewItem *inspector = ((MVRoomView *)hub.room).slot.item;
  NSDictionary *off = @{@"id": @"s", @"serial": @"s", @"kind": @"simulator", @"state": @"stopped", @"name": @"A Simulator"};
  NSDictionary *up = @{@"id": @"u", @"serial": @"u", @"kind": @"simulator", @"state": @"running", @"name": @"Another Simulator (iOS 27.2)", @"model": @"iPhone 17 Pro"};
  [hub show:@{@"devices": @[off, up]}];
  MVPump(0.3);
  NSTextField *line = labelSaying([hub valueForKey:@"_list"], [MVWord(@"Running") stringByAppendingString:@" · iOS 27.2 · iPhone 17 Pro"]);
  MVCheck(@"sidebar: how a simulator stands, its system and its model are read whole as the window opens", line && NSWidth(line.frame) + 0.5 >= line.intrinsicContentSize.width, [NSString stringWithFormat:@"%.1f of %.1f in a window of %.0f", NSWidth(line.frame), line.intrinsicContentSize.width, NSWidth([[hub valueForKey:@"_window"] frame])]);
  MVCheck(@"sidebar: a list changing behind a place leaves it standing", hub.placeShown != nil && hub.chosen == nil, nil);
  MVChooseHubRowForSetUp(hub, @"Another Simulator");
  MVPump(0.3);
  MVCheck(@"sidebar: a device takes the room back, with its Inspector", hub.placeShown == nil && [hub.chosen isEqual:@"u"] && !inspector.collapsed, hub.chosen);
  MVCheckHelpOfOpen(hub);
}

/// A test's click on a row, as the device suites send it to a hub that is never key: it chooses the row as a person's
/// does, and the answer says whether it did, which a row of a kind with none does not.
static void checkRowClick(MVHub *hub) {
  if (!MVMayClick()) return MVSkip(@"sidebar: a real click on a row of a window that is not key chooses it, and its answer says so", MVClicksRefusedWhy);
  __block NSDictionary *said;
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"clicked"]) said = message;
  });
  BOOL (^answered)(void) = ^BOOL {
    return said != nil;
  };
  NSWindow *window = [hub valueForKey:@"_window"];
  BOOL key = window.isKeyWindow;
  [hub poke:@{@"clickRow": @"Help"}];
  MVPumpUntil(4, answered);
  BOOL keyChosen = window.isKeyWindow;
  MVCheck(@"sidebar: a real click on a row of a window that is not key chooses it, and its answer says so", [said[@"chosen"] isEqual:@YES] && [hub.placeShown isKindOfClass:MVHelpPane.class], said.description);
  // a line that is no device stands only beside devices: with none at all the page says it
  [hub show:@{@"devices": @[MVHubDevice(@"iPhone 17", @"simulator", @"stopped")],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVPump(0.3);
  said = nil;
  [hub poke:@{@"clickRow": @"No emulator yet"}];
  MVPumpUntil(4, answered);
  MVCheck(@"sidebar: a click that leaves its row unchosen answers so", [said[@"found"] isEqual:@YES] && [said[@"chosen"] isEqual:@NO] && [hub.placeShown isKindOfClass:MVHelpPane.class], said.description);
  MVCheck(@"sidebar: a row's click leaves the window key or not as it found it, whether it chose the row or ran out of time", keyChosen == key && window.isKeyWindow == key, nil);
  MVTapEmits(nil);
}

/// The app a request names is the one in front of the device as its page is shown, asked then: a window that stands on any
/// pane but Performance had read none, and each request said "my app". An iPhone is not asked, as that would start the
/// helper on it; and an app the device has not is named for it no longer.
static void checkFront(void) {
  NSString *kept = MVFrontApp(), *keptId = MVFrontAppId();
  MVNoteFrontApp(nil, nil);
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    if ([message[@"do"] isEqual:@"apps"]) [asked addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *simulator = MVHubDevice(@"SIM-A", @"simulator", @"running");
  NSMutableDictionary *phone = [MVHubDevice(@"PHONE-A", @"phone", @"running") mutableCopy];
  phone[@"platform"] = @"ios";
  [hub show:@{@"devices": @[simulator, phone]}];
  NSArray *own = @[@{@"id": @"com.acme.shop", @"name": @"Acme Shop"}];
  BOOL (^names)(NSString *) = ^BOOL(NSString *app) {
    MVPump(0.1);
    return [MVPlaceSays(hub) containsString:MVFormat(@"%@, open %@, go through its main screens and tell me what breaks.", @[MVFormat(@"On %@", @[simulator[@"name"]]), app])];
  };
  NSString *shop = MVFormat(@"the app %@", @[@"Acme Shop"]), *mine = MVWord(@"my app");
  [hub showDevice:simulator];
  [hub goTo:@"AI Clients"];
  [hub showClients:MVTestClients()];
  BOOL first = names(mine) && asked.count == 1 && [asked.lastObject[@"device"] isEqual:@"SIM-A"];
  [hub showClients:@{@"apps": @{@"of": @"SIM-B", @"front": @"com.acme.shop", @"own": own, @"listed": @[]}}];
  BOOL others = names(mine);
  [hub showClients:@{@"apps": @{@"of": @"SIM-A", @"front": @"com.acme.shop", @"own": own, @"more": @YES}}];
  BOOL named = names(shop);
  // the home screen in front: the app last there stands
  [hub showClients:@{@"apps": @{@"of": @"SIM-A", @"own": own, @"listed": @[]}}];
  BOOL home = names(shop);
  [hub showClients:@{@"apps": @{@"of": @"SIM-A", @"unread": @YES}}];
  BOOL unread = names(shop);
  [hub showClients:@{@"apps": @{@"of": @"SIM-A", @"own": @[], @"listed": @[]}}];
  BOOL gone = names(mine);
  MVCheck(@"clients: its requests name the app in front of the device, asked as the page is shown, and none the device has not", first && others && named && home && unread && gone, [NSString stringWithFormat:@"asked %@; my app first %d, by another device's %d; named %d, from the home screen %d, unread %d; gone %d", asked, first, others, named, home, unread, gone]);
  [asked removeAllObjects];
  [hub goTo:@"Help"];
  MVPump(0.1);
  NSUInteger help = asked.count;
  [hub showDevice:phone];
  [hub goTo:@"AI Clients"];
  MVPump(0.1);
  MVCheck(@"help: it asks for the app in front too, and an iPhone is asked nothing by either", help == 1 && asked.count == 1, asked.description);
  [hub.room.window orderOut:nil];
  MVTapAsks(nil);
  MVNoteFrontApp(kept, keptId);
}

void MVCheckPlaces(void) {
  MVPlaceBehind(YES);
  gAsked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    if (![@[@"list", @"connect", @"apps", @"pool"] containsObject:message[@"do"]]) [gAsked addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[]}];
  MVPump(0.2);
  if (!MVPokeRow(hub, @"AI Clients")) MVChooseHubRowForSetUp(hub, @"AI Clients");
  MVPump(0.2);
  MVCheckRowClick(@"clients: a real click on its row takes the room", [hub.placeShown isKindOfClass:MVClientsPane.class], nil);
  MVCheckClients(hub);
  checkMarks(hub);
  checkHelp(hub);
  checkSidebar(hub);
  checkRowClick(hub);
  MVTapAsks(nil);
  checkFront();
  MVCheckOneAct();
  MVCheckHubPages();
  MVCheckSample();
}
