// The device a hub place acts on, in a hub kept behind: Goals and Help keep the device chosen, its stream and its pair,
// and Tools lets it go, so that another tool's UI test may drive it; each one's head names its device in a pop-up of
// those the hub lists. The split is on purpose, and held here.
#import "HubParts.h"
#import "SelfTest.h"

static NSDictionary *simulator(NSString *id, NSString *name, NSString *state) {
  return @{@"id": id, @"serial": id, @"kind": @"simulator", @"platform": @"ios", @"state": state, @"name": name};
}

/// Whether the parent was told to stream another device, or none, since `said` was emptied.
static BOOL toldSelect(NSArray<NSDictionary *> *said) {
  for (NSDictionary *message in said)
    if ([message[@"action"] isEqual:@"select"]) return YES;
  return NO;
}

/// The pop-up's titles, and which of them may be chosen, `*` before each that may not.
static NSString *offered(NSPopUpButton *choice) {
  NSMutableArray<NSString *> *titles = [NSMutableArray array];
  for (NSMenuItem *item in choice.itemArray) [titles addObject:[(item.enabled ? @"" : @"*") stringByAppendingString:item.title]];
  return [titles componentsJoinedByString:@"|"];
}

static void pick(NSPopUpButton *choice, NSString *id) {
  for (NSMenuItem *item in choice.itemArray)
    if ([item.representedObject[@"id"] isEqual:id]) [choice selectItem:item];
  [choice sendAction:choice.action to:choice.target];
}

void MVCheckPlaceDevice(void) {
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSArray *devices = @[simulator(@"SIM-A", @"iPhone 17", @"running"), simulator(@"SIM-B", @"iPad Air", @"running"), simulator(@"SIM-C", @"iPhone SE", @"shutdown")];
  [hub show:@{@"devices": devices}];
  NSPopUpButton *goals = [[hub valueForKey:@"_goals"] valueForKey:@"_choice"], *tools = [[hub valueForKey:@"_tools"] valueForKey:@"_device"];
  [hub pairWith:devices[1]];
  [said removeAllObjects];
  [hub goTo:@"Goals"];
  BOOL inGoals = [hub.chosenSerial isEqual:@"SIM-A"] && [goals.selectedItem.title isEqual:@"iPhone 17"];
  NSString *goalsOffer = offered(goals);
  [hub goTo:@"Help"];
  BOOL inHelp = [hub.chosenSerial isEqual:@"SIM-A"] && !toldSelect(said);
  MVCheck(@"places: Goals and Help keep the device chosen, its stream and its pair, and Goals' head names it", inGoals && inHelp && [goalsOffer isEqual:@"iPhone 17|iPad Air|*iPhone SE"], [NSString stringWithFormat:@"%@ chosen %@, %@", goalsOffer, hub.chosenSerial, said]);
  [hub goTo:@"Tools"];
  BOOL letGo = !hub.chosenSerial && toldSelect(said);
  [said removeAllObjects];
  pick(tools, @"SIM-B");
  BOOL named = !hub.chosenSerial && !toldSelect(said) && [[[hub valueForKey:@"_tools"] valueForKey:@"_shownDevice"][@"id"] isEqual:@"SIM-B"];
  MVCheck(@"places: Tools lets the device go, for another tool's test, and its head names the device it acts on without bringing it back", letGo && named && [offered(tools) isEqual:@"iPhone 17|iPad Air|iPhone SE"] && [tools.selectedItem.title isEqual:@"iPad Air"], offered(tools));
  [hub goTo:@"Goals"];
  pick(goals, @"SIM-A");
  BOOL chosen = [hub.chosenSerial isEqual:@"SIM-A"] && toldSelect(said) && [hub placeShown] == [hub valueForKey:@"_goals"];
  MVCheck(@"places: a device chosen at Goals' head is the one chosen, its picture kept behind the page", chosen, hub.chosenSerial);
  [said removeAllObjects];
  [hub showDevice:devices[0]];
  MVCheck(@"places: the device a page kept comes back as the page goes, with nothing asked of the parent", !hub.placeShown && [hub.chosenSerial isEqual:@"SIM-A"] && !toldSelect(said), said.description);
  MVTapEmits(nil);
}
