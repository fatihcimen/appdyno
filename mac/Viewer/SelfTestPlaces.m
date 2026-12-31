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

/// A real click, and the one word it asked of the parent.
NSDictionary *_Nullable MVPlaceClicked(MVHub *hub, NSString *name) {
  [gAsked removeAllObjects];
  [hub pokeClick:name];
  MVPump(0.1);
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
  [help fillDevice:@{@"name": @"A Phone, Blue"} app:@"Some, App"];
  for (int card = 0; card < 5; card++) {
    [hub pokeClick:[NSString stringWithFormat:@"copyPrompt:%d", card]];
    MVPump(0.1);
    NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
    MVCheck([NSString stringWithFormat:@"help: card %d copies its prompt, with the device in it", card], [copied containsString:@"A Phone, Blue"], copied);
    if (card) MVCheck([NSString stringWithFormat:@"help: card %d names the app too", card], [copied containsString:@"Some, App"], copied);
  }
  [help fillOpen:MVPaneNetwork];
  NSArray<NSString *> *alike = MVHeardAlike(help);
  MVCheck(@"help: a screen reader tells each of its buttons from the others", !alike.count, [alike componentsJoinedByString:@", "]);
  [help fillOpen:-1];
  [help fillDevice:nil app:nil];
  [hub pokeClick:@"copyPrompt:2"];
  MVPump(0.1);
  MVCheck(@"help: with no device a prompt still reads", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] containsString:MVWord(@"of my app")], nil);
  [hub showClients:MVTestClients()];
  NSString *words = MVPlaceSays(hub);
  MVCheck(@"help: a client's own note stands on the cards it touches", [words containsString:MVSaid(@{@"en": @"It has 120 seconds.", @"tr": @"120 saniyesi var."})], words);
  for (NSString *word in @[@"could not judge", @"noisy", @"mirrored", @"modelled"]) MVCheck([@"help: says what this means: " stringByAppendingString:word], [words containsString:MVWord(word)], nil);
  MVCheck(@"help: Run Doctor asks for it", [MVPlaceClicked(hub, @"runDoctor")[@"do"] isEqual:@"doctor"], nil);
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
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVPump(0.3);
  said = nil;
  [hub poke:@{@"clickRow": @"No emulator yet"}];
  MVPumpUntil(4, answered);
  MVCheck(@"sidebar: a click that leaves its row unchosen answers so", [said[@"found"] isEqual:@YES] && [said[@"chosen"] isEqual:@NO] && [hub.placeShown isKindOfClass:MVHelpPane.class], said.description);
  MVCheck(@"sidebar: a row's click leaves the window key or not as it found it, whether it chose the row or ran out of time", keyChosen == key && window.isKeyWindow == key, nil);
  MVTapEmits(nil);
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
  checkHelp(hub);
  checkSidebar(hub);
  checkRowClick(hub);
  MVTapAsks(nil);
  MVCheckOneAct();
  MVCheckHubPages();
}
