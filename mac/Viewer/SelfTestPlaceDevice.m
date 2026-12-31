// The device a hub place acts on, in a hub kept behind: Tests and Help keep the device chosen, its stream and its pair,
// and Measure While I Test alone lets it go, so that another tool's UI test may drive it; Tests' head names its device in
// a pop-up of those the hub lists, and every page stands under the hub's own bar. The split is on purpose, and held here.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestTestsPage.h"

static NSDictionary *simulator(NSString *id, NSString *name, NSString *state) {
  return @{@"id": id, @"serial": id, @"kind": @"simulator", @"platform": @"ios", @"state": state, @"name": name};
}

/// Whether the parent was told to stream another device, or none, since `said` was emptied.
static BOOL toldSelect(NSArray<NSDictionary *> *said) {
  for (NSDictionary *message in said)
    if ([message[@"action"] isEqual:@"select"]) return YES;
  return NO;
}

/// The pop-up's titles as its menu opens, and which of them may be chosen, `*` before each that may not.
static NSString *offered(NSPopUpButton *choice) {
  [choice.menu.delegate menuNeedsUpdate:choice.menu];
  NSMutableArray<NSString *> *titles = [NSMutableArray array];
  for (NSMenuItem *item in choice.itemArray) [titles addObject:[(item.enabled ? @"" : @"*") stringByAppendingString:item.title]];
  return [titles componentsJoinedByString:@"|"];
}

/// A device picked as a person does: the menu opened, its item chosen.
static void pick(NSPopUpButton *choice, NSString *id) {
  [choice.menu.delegate menuNeedsUpdate:choice.menu];
  for (NSMenuItem *item in choice.itemArray)
    if ([item.representedObject[@"id"] isEqual:id]) [choice selectItem:item];
  [choice sendAction:choice.action to:choice.target];
}

/// A hub page stands under the hub's own bar however it was reached: from another page, or from a device whose bar the
/// window held; the bar follows what the sidebar has chosen, not what came before it.
static void checkBarByPage(void) {
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *device = simulator(@"SIM-A", @"iPhone 17", @"running");
  [hub show:@{@"devices": @[device]}];
  NSWindow *window = [hub valueForKey:@"_window"];
  NSToolbar *bare = ((MVRoomView *)hub.room).bare;
  [hub goTo:@"Tests"];
  [hub goTo:@"AI Clients"];
  NSToolbar *fromPage = window.toolbar;
  [hub showDevice:device];
  MVStage *stage = [[MVStage alloc] initNamed:@"SIM-A" room:hub.room windowless:NO];
  stage.behind = YES;
  stage.onGone = ^{
  };
  [stage handle:@"attach"
        message:@{@"stage": @"SIM-A",
                  @"title": @"iPhone 17",
                  @"source": @{@"kind": @"pixels", @"file": @"/nonexistent"},
                  @"look": @{@"frame": @{@"platform": @"ios"}, @"controls": @[@"home"]}}];
  MVPump(0.1);
  NSToolbar *its = window.toolbar;
  [hub goTo:@"AI Clients"];
  NSToolbar *fromDevice = window.toolbar;
  MVCheck(@"places: a page stands under the hub's own bar, reached from another page or from a device", fromPage == bare && its && its != bare && fromDevice == bare, [NSString stringWithFormat:@"from a page: %d, the device's own: %d, from the device: %d", fromPage == bare, its && its != bare, fromDevice == bare]);
  [stage handle:@"quit" message:@{}];
}

/// Closed, a pop-up holds the device it shows, and measures that one alone; every device as its menu opens and while it
/// stands open, a list told then too; and the one shown again once it shuts.
static void checkOpens(NSPopUpButton *choice, NSDictionary *a, NSDictionary *b) {
  NSMenu *menu = choice.menu;
  MVFillDeviceChoice(choice, @[a, b], b, nil);
  NSInteger closed = choice.numberOfItems;
  NSString *shown = choice.titleOfSelectedItem;
  [menu.delegate menuNeedsUpdate:menu];
  [menu.delegate menuWillOpen:menu];
  NSInteger opened = choice.numberOfItems;
  NSDictionary *c = simulator(@"SIM-C", @"iPhone SE", @"running");
  MVFillDeviceChoice(choice, @[a, b, c], b, nil);
  NSString *told = offered(choice);
  [menu.delegate menuDidClose:menu];
  MVPump(0.05);
  MVCheck(@"places: a device pop-up holds the device it shows until its menu opens, every device while it stands open, and that one again once shut", closed == 1 && [shown isEqual:@"iPad Air"] && opened == 2 && [told isEqual:@"iPhone 17|iPad Air|iPhone SE"] && choice.numberOfItems == 1 && [choice.titleOfSelectedItem isEqual:@"iPad Air"], [NSString stringWithFormat:@"closed %ld, open %ld, told while open %@, shut %ld %@", (long)closed, (long)opened, told, (long)choice.numberOfItems, choice.titleOfSelectedItem]);
}

/// How wide AppKit stands the pop-up as it holds every device, its menu about to open, where it stands.
static CGFloat wideAsAll(NSPopUpButton *choice) {
  [choice.menu.delegate menuNeedsUpdate:choice.menu];
  return choice.intrinsicContentSize.width;
}

/// Closed, Tests' pop-up in the hub's window stands as wide whichever device it shows, so that another chosen moves
/// nothing beside it, nor its own edge, and as wide as AppKit stands it holding them all, 2 points wider at most: each
/// item alone is measured outside any window, where AppKit rounds to whole points and stands a pop-up a little wider
/// than in a window, which rounds to its pixels. 1.5 points on this Mac, the same for each device.
static void checkWide(MVHub *hub, NSPopUpButton *choice) {
  [hub goTo:@"Tests"];
  [hub.testsPane goBack];
  MVPump(0.3);
  // names of each kind and length, the widest a phone's: the book's
  NSArray *devices = @[simulator(@"SIM-A", @"iPhone SE", @"running"), simulator(@"SIM-B", @"iPhone 17 Pro Max", @"running"), @{@"id": @"emulator-5554", @"kind": @"emulator", @"platform": @"android", @"state": @"running", @"name": @"Pixel 9 Pro XL (API 36)"}, @{@"id": @"R5CX", @"serial": @"R5CX", @"kind": @"phone", @"platform": @"android", @"state": @"running", @"name": @"Samsung Galaxy S25 Ultra"}];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL alike = YES;
  CGFloat first = -1;
  for (id chosen in @[NSNull.null, devices[0], devices[1], devices[2], devices[3]]) {
    NSDictionary *one = chosen == NSNull.null ? nil : chosen;
    MVFillDeviceChoice(choice, devices, one, nil);
    CGFloat held = choice.intrinsicContentSize.width, all = wideAsAll(choice);
    // shut again, the one shown alone
    MVFillDeviceChoice(choice, devices, one, nil);
    alike = alike && choice.window && held >= all && held - all <= 2 && choice.numberOfItems == 1;
    if (one && first < 0) first = held;
    if (one) alike = alike && held == first;
    [said addObject:[NSString stringWithFormat:@"%@ %.1f as all %.1f", one[@"name"] ?: @"none", held, all]];
  }
  MVCheck(@"places: a device pop-up stands as wide whichever device it shows, and as AppKit stands it holding every device, 2 points wider at most", alike, [said componentsJoinedByString:@", "]);
}

/// A pop-up told the list again says each device as the list now has it: one gone, one renamed into a name another has,
/// the device chosen gone and back.
static void checkToldAgain(void) {
  // aimed at nothing that acts: no item is chosen here
  NSPopUpButton *choice = MVDeviceChoice([NSObject new], @selector(description));
  NSDictionary *a = simulator(@"SIM-A", @"iPhone 17", @"running"), *b = simulator(@"SIM-B", @"iPad Air", @"running"), *c = simulator(@"SIM-C", @"iPhone SE", @"shutdown");
  MVFillDeviceChoice(choice, @[a, b, c], b, nil);
  NSString *all = offered(choice), *picked = choice.selectedItem.title;
  NSMutableDictionary *twin = [c mutableCopy];
  twin[@"name"] = @"iPhone 17";
  twin[@"detail"] = @"Second";
  MVFillDeviceChoice(choice, @[a, twin], b, nil);
  NSString *gone = offered(choice), *none = choice.selectedItem.title;
  MVFillDeviceChoice(choice, @[a, b], b, ^BOOL(NSDictionary *device) {
    return device != a;
  });
  NSString *back = offered(choice);
  MVCheck(@"places: a device pop-up told the list again says each device as the list now has it", [all isEqual:@"iPhone 17|iPad Air|iPhone SE"] && [picked isEqual:@"iPad Air"] && [gone isEqual:@"*No device chosen|iPhone 17|iPhone 17 — Second"] && [none isEqual:@"No device chosen"] && [back isEqual:@"*iPhone 17|iPad Air"] && [choice.selectedItem.title isEqual:@"iPad Air"], [NSString stringWithFormat:@"%@ / %@ / %@", all, gone, back]);
  checkOpens(choice, a, b);
}

void MVCheckPlaceDevice(void) {
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  NSArray *devices = @[simulator(@"SIM-A", @"iPhone 17", @"running"), simulator(@"SIM-B", @"iPad Air", @"running"), simulator(@"SIM-C", @"iPhone SE", @"shutdown")];
  [hub show:@{@"devices": devices}];
  MVTestsPane *tests = hub.testsPane;
  NSPopUpButton *choice = (NSPopUpButton *)MVFindControl(tests, @"deviceChoice");
  [hub pairWith:devices[1]];
  [said removeAllObjects];
  [hub goTo:@"Tests"];
  BOOL inTests = [hub.chosenSerial isEqual:@"SIM-A"] && [choice.selectedItem.title isEqual:@"iPhone 17"];
  NSString *offers = offered(choice);
  [hub goTo:@"Help"];
  BOOL inHelp = [hub.chosenSerial isEqual:@"SIM-A"] && !toldSelect(said);
  MVCheck(@"places: Tests and Help keep the device chosen, its stream and its pair, and Tests' head names it", inTests && inHelp && [offers isEqual:@"iPhone 17|iPad Air|iPhone SE"], [NSString stringWithFormat:@"%@ chosen %@, %@", offers, hub.chosenSerial, said]);
  MVOpenTests(hub);
  pick(choice, @"SIM-B");
  BOOL chosen = [hub.chosenSerial isEqual:@"SIM-B"] && toldSelect(said) && hub.placeShown == tests;
  MVCheck(@"places: a device chosen at Tests' head is the one chosen, its picture kept behind the page", chosen, hub.chosenSerial);
  [said removeAllObjects];
  [tests chooseApp:@"com.example.app" folder:@""];
  [tests openPage:@"slower"];
  MVPressTests(hub, @"testsMeasures");
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  BOOL kept = [hub.chosenSerial isEqual:@"SIM-B"];
  MVPressTests(hub, @"run:measure");
  [tests goBack];
  MVCheck(@"places: Measure While I Test lets the device go, for another tool's test, and the page stays and names it", kept && !hub.chosenSerial && toldSelect(said) && hub.placeShown == tests && [choice.selectedItem.title isEqual:@"iPad Air"], [NSString stringWithFormat:@"kept %d, now %@, named %@", kept, hub.chosenSerial, choice.selectedItem.title]);
  pick(choice, @"SIM-A");
  MVCheck(@"places: chosen there again, it is the one chosen again", [hub.chosenSerial isEqual:@"SIM-A"] && hub.placeShown == tests, hub.chosenSerial);
  [said removeAllObjects];
  [hub showDevice:devices[0]];
  MVCheck(@"places: the device a page kept comes back as the page goes, with nothing asked of the parent", !hub.placeShown && [hub.chosenSerial isEqual:@"SIM-A"] && !toldSelect(said), said.description);
  checkBarByPage();
  checkToldAgain();
  checkWide(hub, choice);
  MVTapEmits(nil);
}
