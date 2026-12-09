// The New sheet with systems to download beside those here: each to download says so with its size in the menu, those
// here are listed with the disk each takes under the disk free, and an iOS runtime is said and fetched in Apple's name.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

/// The view under `view` this test knows by its name.
static NSView *_Nullable named(NSView *view, NSString *name) {
  if ([view.identifier isEqual:name]) return view;
  for (NSView *sub in view.subviews) {
    NSView *found = named(sub, name);
    if (found) return found;
  }
  return nil;
}

void MVCheckNewSystems(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  [hub show:@{@"devices": @[],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  NSWindow *window = hub.room.window;
  NSMutableArray<NSDictionary *> *said = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [said addObject:message];
  });
  [hub poke:@{@"ask": @"simulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSString *type = @"com.apple.CoreSimulator.SimDeviceType.iPhone-17";
  NSDictionary *offer = @{@"id": @"23E244",
                          @"name": @"iOS 26.4",
                          @"models": @[type],
                          @"fetch": @{@"parts": @[@"iOS 26.4 Simulator Runtime (23E244)"], @"bytes": @8455792717, @"disk": @8455792717, @"terms": @""}};
  NSDictionary *here = @{@"id": @"com.apple.CoreSimulator.SimRuntime.iOS-27-2",
                         @"name": @"iOS 27.2",
                         @"models": @[type],
                         @"bytes": @8315434484};
  [hub show:@{@"choices": @{@"simulator": @{@"models": @[@{@"id": type, @"name": @"iPhone 17"}], @"systems": @[offer, here], @"free": @40e9}}}];
  MVPump(0.1);
  NSView *sheet = window.attachedSheet.contentView;
  if (!sheet) return MVCheck(@"systems: the sheet stands", NO, nil);
  NSPopUpButton *system = (NSPopUpButton *)named(sheet, @"system");
  NSArray<NSString *> *titles = system.itemTitles;
  NSArray<NSString *> *want = @[MVFormat(@"%@, %@ GB to download", @[@"iOS 26.4", MVDecimal(8.5)]), @"iOS 27.2"];
  MVCheck(@"systems: one to download says so in the menu with its size, one here by its name, and that one is chosen", [titles isEqual:want] && system.indexOfSelectedItem == 1, [titles componentsJoinedByString:@"|"]);
  NSTextField *listed = (NSTextField *)named(sheet, @"newHere");
  NSString *lines = [@[MVFormat(@"On this Mac, %@ GB free:", @[MVDecimal(40)]), [NSString stringWithFormat:@"iOS 27.2  %@ GB", MVDecimal(8.3)]] componentsJoinedByString:@"\n"];
  MVCheck(@"systems: those here are listed with the disk each takes, under the disk free", !listed.hidden && [listed.stringValue isEqual:lines], listed.stringValue);
  [system selectItemAtIndex:0];
  [system sendAction:system.action to:system.target];
  NSTextField *fetch = (NSTextField *)named(sheet, @"newFetch");
  NSButton *create = MVFindControl(sheet, @"create");
  NSString *apple = MVFormat(@"Making it downloads %@ GB from Apple first, as Xcode does in Settings, Components.", @[MVDecimal(8.5)]);
  MVCheck(@"systems: a runtime to download says how large and that it comes from Apple, and its button says it downloads", !fetch.hidden && [fetch.stringValue isEqual:apple] && [create.title isEqual:MVWord(@"Download and Create")] && create.enabled, fetch.stringValue);
  [hub poke:@{@"press": @"create", @"name": @""}];
  NSDictionary *asked = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"op == 'hub' AND action == 'new'"]].lastObject;
  MVCheck(@"systems: Download and Create asks the hub for the runtime by its build, downloaded first", [asked[@"system"] isEqual:@"23E244"] && [asked[@"fetch"] isEqual:@YES], [said description]);
  // the sheet goes, and the new simulator's row fills its bar as Apple's download comes
  NSString *ask = asked[@"ask"] ?: @"";
  [hub show:@{@"making": @{@"kind": @"simulator", @"ask": ask, @"said": @"downloading", @"done": @0.5}}];
  MVPump(0.1);
  [window layoutIfNeeded];
  MVRow *row = MVHubRowTitled(hub, @"iPhone 17");
  NSProgressIndicator *bar = MVHubWaitIn([hub valueForKey:@"_list"]).indicator;
  NSString *words = MVFormat(@"%@ of %@ GB", @[MVDecimal(0.5 * 8.455792717), MVDecimal(8.455792717)]);
  MVCheck(@"systems: its row's bar fills as Apple's download comes, said in Apple's name", !window.attachedSheet && bar.style == NSProgressIndicatorStyleBar && !bar.hiddenOrHasHiddenAncestor && bar.doubleValue == 0.5 && [row.detail isEqual:words] && [row.help hasSuffix:MVFormat(@"Downloading from Apple, %@", @[MVPercent(50)])], row.help);
  // stopped, for the sheet that comes next
  [hub show:@{@"made": @{@"kind": @"simulator", @"ask": ask, @"stopped": @YES}}];
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);

  // many: the newest stand at once, the one chosen among them, and those before come above it in the passes after, the
  // menu as wide all along, and the first of them is the one asked for when it is chosen
  [hub poke:@{@"ask": @"simulator"}];
  // it comes a few passes after it is asked for
  for (int tries = 0; tries < 100 && !window.attachedSheet; tries++) MVPump(0.05);
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (int i = 0; i < 20; i++) [many addObject:@{@"id": [NSString stringWithFormat:@"r%d", i],
                                                 @"name": [NSString stringWithFormat:@"iOS %d.0", 7 + i],
                                                 @"models": @[type],
                                                 @"bytes": @1e9}];
  [hub show:@{@"choices": @{@"simulator": @{@"models": @[@{@"id": type, @"name": @"iPhone 17"}], @"systems": many, @"free": @40e9}}}];
  sheet = window.attachedSheet.contentView;
  system = (NSPopUpButton *)named(sheet, @"system");
  NSInteger atOnce = system.numberOfItems;
  double wide = NSWidth(system.frame);
  // those before come a few a pass, each on a turn of the main queue: waited for, where 0.3 s was a fixed moment
  MVPumpUntil(5, ^BOOL {
    return system.numberOfItems == (NSInteger)many.count;
  });
  BOOL chosenStays = [system.titleOfSelectedItem isEqual:@"iOS 26.0"];
  [system selectItemAtIndex:0];
  [system sendAction:system.action to:system.target];
  [said removeAllObjects];
  [hub poke:@{@"press": @"create", @"name": @""}];
  asked = [said filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"op == 'hub' AND action == 'new'"]].lastObject;
  MVCheck(@"systems: of many, the newest stand at once and the rest come above them, the menu as wide, the first asked for as chosen", atOnce == 8 && system.numberOfItems == 20 && chosenStays && NSWidth(system.frame) == wide && [asked[@"system"] isEqual:@"r0"],
          [NSString stringWithFormat:@"%ld at once, %ld after, chosen stays %d, %.0f then %.0f wide, asked %@", (long)atOnce, (long)system.numberOfItems, chosenStays, wide, NSWidth(system.frame), asked[@"system"]]);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  MVPump(0.2);
  MVTapEmits(nil);
}
