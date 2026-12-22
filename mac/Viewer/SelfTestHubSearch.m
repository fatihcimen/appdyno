// The sidebar's search as a person uses it: words in any order over all a row says, what it says where nothing fits with
// the way back beside it, and the device shown, which a search never changes and never hides unsaid.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

static void type(MVHub *hub, NSString *words) {
  NSSearchField *search = [hub valueForKey:@"_search"];
  search.stringValue = words;
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:search];
  MVPump(0.3);
}

static NSDictionary *named(NSString *id, NSString *name, NSString *model, NSString *state) {
  NSMutableDictionary *one = [MVHubDevice(id, @"simulator", state) mutableCopy];
  one[@"name"] = name;
  one[@"model"] = model;
  return one;
}

/// The ids of the devices listed, in their order.
static NSString *listed(MVHub *hub) {
  NSMutableArray<NSString *> *ids = [NSMutableArray array];
  for (MVRow *row in ((MVList *)[hub valueForKey:@"_list"]).rows)
    if (!row.header && row.key && ![row.key containsString:@":"]) [ids addObject:row.key];
  return [ids componentsJoinedByString:@","];
}

static MVHub *searched(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[
    named(@"shown", @"Checkout (iOS 27.3)", @"iPhone 18 Pro", @"running"),
    named(@"duo-a", @"Duo Left (iOS 27.3)", @"iPhone Duo", @"stopped"),
    named(@"duo-b", @"Daily (iOS 27.3)", @"iPhone Duo", @"stopped"),
    named(@"duo-old", @"Duo Old (iOS 26.4)", @"iPhone Duo", @"stopped"),
  ],
              @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
  return hub;
}

static void checkWords(void) {
  MVHub *hub = searched();
  type(hub, @"Duo 27.3");
  NSString *one = listed(hub);
  type(hub, @" 27.3  duo ");
  NSString *other = listed(hub);
  MVCheck(@"search: each word is looked for in a device's name, model and system, in whichever order they are typed", [one isEqual:@"duo-a,duo-b"] && [other isEqual:one], [NSString stringWithFormat:@"%@ then %@", one, other]);
  type(hub, @"duo 26.4");
  MVCheck(@"search: a device that lacks one of the words is left out", [listed(hub) isEqual:@"duo-old"], listed(hub));
  MVTestTurkish(YES);
  MVHub *turkish = MVOpenHub(NO);
  [turkish show:@{@"devices": @[named(@"i", @"Işık Deneme (iOS 27.3)", @"iPhone 18", @"running")],
                  @"kinds": @[@{@"kind": @"simulator"}]}];
  type(turkish, @"isik ios");
  NSString *plain = listed(turkish);
  MVTestTurkish(NO);
  MVCheck(@"search: a name with Turkish letters is found by its plain ones", [plain isEqual:@"i"], plain);
}

/// Where the row that says nothing fits is cut, what it was cut to; nil where it stands whole beside its button.
static NSString *_Nullable nothingCut(MVHub *hub) {
  [hub.room.window layoutIfNeeded];
  NSTableView *table = [[hub valueForKey:@"_list"] valueForKey:@"_table"];
  NSInteger at = (NSInteger)[hub.rowTitles indexOfObject:MVWord(@"No matches")];
  MVRowCell *cell = at < 0 || at >= table.numberOfRows ? nil : [table viewAtColumn:0 row:at makeIfNecessary:YES];
  [cell layoutSubtreeIfNeeded];
  if (!cell) return @"no row";
  // what AppKit draws cut short it would show whole under the pointer: an expansion frame
  NSTextField *title = cell.title;
  BOOL cut = !NSIsEmptyRect([title.cell expansionFrameWithFrame:title.bounds inView:title]);
  return cut ? [NSString stringWithFormat:@"%@: cut at %.1f pt", title.stringValue, NSWidth(title.frame)] : nil;
}

static void checkNothingFits(void) {
  MVHub *hub = searched();
  [hub choose:@"shown"];
  NSString *before = hub.chosen;
  type(hub, @"Fold 99");
  NSArray<NSString *> *titles = hub.rowTitles;
  MVRow *none = MVHubRowTitled(hub, MVWord(@"No matches"));
  MVCheck(@"search: where nothing fits it says so, with no heading left over nothing", none && ![titles containsObject:MVWord(@"Simulators")] && ![titles containsObject:MVWord(@"Emulators")] && [titles containsObject:MVWord(@"Help")], [titles componentsJoinedByString:@"|"]);
  MVCheck(@"search: the device shown stays shown, and is named where the search hides it", before && [hub.chosen isEqual:before] && [MVHubRowTitled(hub, MVWord(@"On Screen")).detail containsString:@"Checkout"], [hub.rowTitles componentsJoinedByString:@"|"]);
  MVCheck(@"search: the way back stands beside it, in sight with no pointer over it", [none.button isEqual:@"Clear"] && !none.buttonWhenPointed, none.button);
  NSString *englishCut = nothingCut(hub);
  MVTestTurkish(YES);
  MVHub *turkish = searched();
  type(turkish, @"Fold 99");
  NSString *turkishCut = nothingCut(turkish);
  MVTestTurkish(NO);
  MVCheck(@"search: what it says where nothing fits stands whole beside its button, in English and in Turkish", !englishCut && !turkishCut, englishCut ?: turkishCut);
  if (none) ((MVList *)[hub valueForKey:@"_list"]).onButton(none);
  MVPump(0.3);
  MVCheck(@"search: its button empties the search and every device is back", ![[hub valueForKey:@"_search"] stringValue].length && [listed(hub) isEqual:@"shown,duo-a,duo-b,duo-old"] && [hub.chosen isEqual:before], listed(hub));
  // some fit and the one shown does not: what is shown is still said
  type(hub, @"duo 27.3");
  NSString *aside = MVHubRowTitled(hub, MVWord(@"On Screen")).detail;
  NSArray<NSString *> *with = hub.rowTitles;
  type(hub, @"checkout");
  BOOL quiet = !MVHubRowTitled(hub, MVWord(@"On Screen"));
  MVCheck(@"search: where others fit, the device shown is named beneath them while the search leaves it out, and not where it is listed", [aside containsString:@"Checkout"] && quiet && ![with containsObject:MVWord(@"Emulators")], [with componentsJoinedByString:@"|"]);
}

/// A kind whose tool fails, or is still asked, has its say in a search too: it is why a device may be missing from it.
static void checkWhyStays(void) {
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[named(@"shown", @"Checkout (iOS 27.3)", @"iPhone 18 Pro", @"running")],
              @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator",
                                                      @"problem": @{@"said": @"Android devices could not be listed: adb's server did not start",
                                                                    @"fix": @"run `adb start-server` in a terminal: it says why"}}]}];
  type(hub, @"pixel");
  NSArray<NSString *> *titles = hub.rowTitles;
  MVCheck(@"search: a kind that could not be listed still says why, as what is looked for may be among it", [titles containsObject:MVWord(@"Emulators")] && ![titles containsObject:MVWord(@"Simulators")] && MVHubRowTitled(hub, MVSentence(@"Android devices could not be listed")), [titles componentsJoinedByString:@"|"]);
}

void MVCheckHubSearch(void) {
  checkWords();
  checkNothingFits();
  checkWhyStays();
}
