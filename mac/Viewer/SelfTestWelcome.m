// The first run in the hub's room, kept behind with its hub: the room's own button by what this Mac holds, each step
// ticked by where it was done, the welcome standing once in the first empty room with its three steps there from the
// start, each a real click that takes the hub where it says, Skip, Help → Welcome over a device that stays chosen, its
// row too, and Turkish down to what VoiceOver says of a button. Each sets the first run it needs: nothing here hangs on
// what this Mac's defaults met.
#import "Defaults.h"
#import "FirstRun.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "Words.h"

NSURL *MVTestWelcomeMovie(NSString *fixtures) {
  NSString *movie = [fixtures.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"welcome.mov"];
  return movie && [NSFileManager.defaultManager fileExistsAtPath:movie] ? [NSURL fileURLWithPath:movie] : nil;
}

static NSArray<NSString *> *stepNames(void) {
  return @[@"welcomeFirst", @"welcomeClients", @"welcomePrompts"];
}

/// A simulator as the hub's list has it: one made lean says so, and when it was made.
static NSDictionary *simulator(NSString *name, NSString *state, BOOL lean, double made) {
  NSMutableDictionary *device = [@{@"id": name, @"serial": name, @"kind": @"simulator", @"state": state, @"name": [name stringByAppendingString:@" (iOS 27.2)"], @"platform": @"ios", @"detail": @""} mutableCopy];
  if (lean) device[@"lean"] = @YES;
  if (made) device[@"made"] = @(made);
  return device;
}

NSArray *MVTestKinds(BOOL simulators, BOOL emulators) {
  return @[simulators ? @{@"kind": @"simulator"} : @{@"kind": @"simulator", @"problem": @"no-xcode"},
           emulators ? @{@"kind": @"emulator"} : @{@"kind": @"emulator", @"problem": @"no-sdk"}];
}

static NSButton *control(MVHub *hub, NSString *name) {
  return MVFindControl(hub.room.window.contentView, name);
}

BOOL MVWelcomeStepsStand(MVHub *hub) {
  for (NSString *name in stepNames()) {
    NSButton *step = control(hub, name);
    if (!step || step.isHiddenOrHasHiddenAncestor) return NO;
  }
  return YES;
}

static NSArray<NSString *> *ticks(MVHub *hub) {
  return [[hub startedItems:@[] detailed:NO] valueForKey:@"state"];
}

static BOOL sheetStands(MVHub *hub) {
  // it comes a few passes after it is asked for
  BOOL stood = MVPumpUntil(5, ^BOOL {
    return hub.room.window.attachedSheet != nil;
  });
  if (stood) [hub.room.window endSheet:hub.room.window.attachedSheet];
  MVPump(0.2);
  return stood;
}

/// The room's button with nothing chosen, by what this Mac holds, each by a real click: the newest of the simulators made
/// lean and shut down started, not one made anew; else the newest such emulator; else a new simulator; else a new
/// emulator; else a phone connected.
static void checkPrimary(void) {
  NSMutableArray<NSDictionary *> *emitted = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [emitted addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  NSArray *three = @[simulator(@"iPhone 17", @"stopped", YES, 1000), simulator(@"iPhone 17 Pro", @"stopped", YES, 2000), simulator(@"iPhone Air", @"stopped", NO, 3000)];
  [hub show:@{@"devices": three, @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.2);
  NSButton *start = control(hub, @"start");
  MVCheck(@"room: with simulators made lean and shut down, its button starts the newest of them", [start.title isEqual:MVFormat(@"Start %@", @[@"iPhone 17 Pro"])], start.title);
  [emitted removeAllObjects];
  NSDictionary *clicked = MVClickControl(hub.room.window, start, @"start");
  MVPump(0.2);
  NSDictionary *asked = [emitted filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'start'"]].firstObject;
  MVCheck(@"room: and its click starts that one, with no sheet to make another", [clicked[@"isIt"] boolValue] && [asked[@"id"] isEqual:@"iPhone 17 Pro"] && !hub.room.window.attachedSheet, [NSString stringWithFormat:@"%@ %@", clicked, emitted]);
  [hub show:@{@"devices": @[three[2]],
              @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.2);
  MVCheck(@"room: with none made lean, it makes a new simulator", [start.title isEqual:MVWord(@"New Simulator…")], start.title);
  MVClickControl(hub.room.window, start, @"start");
  MVCheck(@"room: and its click asks what to make", sheetStands(hub), nil);
  NSDictionary *pixel = @{@"id": @"Pixel_9",
                          @"kind": @"emulator",
                          @"state": @"stopped",
                          @"name": @"Pixel_9",
                          @"platform": @"android",
                          @"detail": @"",
                          @"lean": @YES,
                          @"made": @4000};
  NSMutableDictionary *older = [pixel mutableCopy];
  older[@"id"] = older[@"name"] = @"Pixel_8";
  older[@"made"] = @3500;
  [hub show:@{@"devices": @[three[0], pixel],
              @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.2);
  MVCheck(@"room: a simulator made lean and shut down comes before an emulator that starts lean, though made earlier", [start.title isEqual:MVFormat(@"Start %@", @[@"iPhone 17"])], start.title);
  [hub show:@{@"devices": @[three[2], older, pixel],
              @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.2);
  NSString *emulator = start.title;
  [emitted removeAllObjects];
  clicked = MVClickControl(hub.room.window, start, @"start");
  MVPump(0.2);
  asked = [emitted filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'start'"]].firstObject;
  MVCheck(@"room: with no simulator made lean shut down, it starts the newest emulator that starts lean, by its click", [emulator isEqual:MVFormat(@"Start %@", @[@"Pixel_9"])] && [clicked[@"isIt"] boolValue] && [asked[@"id"] isEqual:@"Pixel_9"], [NSString stringWithFormat:@"%@; %@", emulator, emitted]);
  [hub show:@{@"devices": @[three[2]],
              @"kinds": MVTestKinds(NO, YES)}];
  MVPump(0.2);
  MVCheck(@"room: where Xcode makes none, it makes a new emulator", [start.title isEqual:MVWord(@"New Emulator…")], start.title);
  MVClickControl(hub.room.window, start, @"start");
  MVCheck(@"room: and its click asks what to make, where Xcode makes none", sheetStands(hub), nil);
  [hub show:@{@"devices": @[three[2]],
              @"kinds": MVTestKinds(NO, NO)}];
  MVPump(0.2);
  MVCheck(@"room: where this Mac makes neither, it connects a phone, said once", [start.title isEqual:MVWord(@"Connect a Phone")] && control(hub, @"roomPhone").isHiddenOrHasHiddenAncestor, start.title);
  MVClickControl(hub.room.window, start, @"start");
  MVPump(0.3);
  MVCheck(@"room: and its click goes to Connect a Phone", [hub.placeShown isKindOfClass:MVConnectPane.class], nil);
  MVHub *other = MVOpenHub(NO);
  [other show:@{@"devices": @[],
                @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.2);
  NSButton *phone = control(other, @"roomPhone");
  BOOL there = phone && !phone.isHiddenOrHasHiddenAncestor;
  NSDictionary *went = MVClickControl(other.room.window, phone, @"roomPhone");
  MVPump(0.3);
  MVCheck(@"room: where its button makes a device, Connect a Phone is a click away beside it", there && [went[@"isIt"] boolValue] && [other.placeShown isKindOfClass:MVConnectPane.class], went.description);
  MVTapEmits(nil);
}

/// Each step ticked by what is so, wherever it was done, and kept done after.
static void checkTicks(void) {
  MVResetFirstRun();
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *locked = @{@"id": @"P", @"serial": @"P", @"kind": @"phone", @"state": @"running", @"name": @"Test Phone", @"need": @"locked"};
  [hub show:@{@"devices": @[locked],
              @"kinds": MVTestKinds(YES, NO)}];
  MVPump(0.1);
  NSArray *none = @[@"now", @"later", @"later"];
  MVCheck(@"ticks: none at first; a phone that waits for a person runs no device yet", [ticks(hub) isEqual:none], ticks(hub).description);
  [hub show:@{@"devices": @[simulator(@"Ran", @"running", YES, 1)],
              @"kinds": MVTestKinds(YES, NO)}];
  MVCheck(@"ticks: a device that runs ticks the first, from the CLI, an agent or the app", [ticks(hub) isEqual:(@[@"done", @"now", @"later"])], ticks(hub).description);
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(YES, NO),
              @"started": @{@"client": @YES, @"tried": @NO}}];
  MVCheck(@"ticks: an AI client's call ticks the second, and a device shut down since stays ticked", [ticks(hub) isEqual:(@[@"done", @"done", @"now"])], ticks(hub).description);
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(YES, NO),
              @"started": @{@"client": @NO, @"tried": @YES}}];
  MVCheck(@"ticks: a prompt tried ticks the third, and the client taken out since stays ticked", [ticks(hub) isEqual:(@[@"done", @"done", @"done"])], ticks(hub).description);
  MVResetFirstRun();
}

/// Once, in a first run's empty room, a pass after the list: its steps there at once, the room's button its first, a device
/// that starts behind it ticked there, Skip to the room, and never again by itself.
static void checkStands(void) {
  MVResetFirstRun();
  MVHub *hub = MVOpenHub(NO);
  [hub welcomeOnce];
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(YES, YES)}];
  BOOL waited = hub.welcomePage == nil;
  MVPump(0.3);
  MVCheck(@"welcome: a first run's empty room has it, a pass after the list, its three steps there at once", waited && hub.welcomePage && MVWelcomeStepsStand(hub) && MVFirstRunMet(@"welcomed"), nil);
  NSButton *first = control(hub, @"welcomeFirst");
  MVCheck(@"welcome: its first step's button is the room's, with Return", [first.title isEqual:MVWord(@"New Simulator…")] && [first.keyEquivalent isEqual:@"\r"], first.title);
  MVCheck(@"welcome: and Connect a Phone under it, a click away", [MVFoundAs(control(hub, @"welcomePhone"), hub.room.window.contentView) isEqual:@"stands"], MVFoundAs(control(hub, @"welcomePhone"), hub.room.window.contentView));
  NSButton *other = control(hub, @"welcomeOther");
  MVCheck(@"welcome: Android is available alongside iOS without taking Return", other && !other.isHiddenOrHasHiddenAncestor && [other.title isEqual:MVWord(@"New Emulator…")] && !other.keyEquivalent.length, other.title);
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(NO, YES)}];
  MVCheck(@"welcome: with just Android the emulator becomes the only creation action", other.isHiddenOrHasHiddenAncestor && [first.title isEqual:MVWord(@"New Emulator…")] && [first.keyEquivalent isEqual:@"\r"], first.title);
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(NO, NO)}];
  MVCheck(@"welcome: with neither platform there is only one way to connect a phone", [first.title isEqual:MVWord(@"Connect a Phone")] && other.isHiddenOrHasHiddenAncestor && control(hub, @"welcomePhone").isHiddenOrHasHiddenAncestor, first.title);
  NSDictionary *ran = simulator(@"Ran", @"running", NO, 0);
  [hub show:@{@"devices": @[ran],
              @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.2);
  NSButton *clients = control(hub, @"welcomeClients");
  MVCheck(@"welcome: a device that starts behind it ticks its step there, and the next step takes Return", hub.welcomePage && !control(hub, @"welcomeFirst") && [clients.keyEquivalent isEqual:@"\r"], nil);
  NSDictionary *skipped = MVClickControl(hub.room.window, control(hub, @"welcomeSkip"), @"welcomeSkip");
  MVPump(0.3);
  MVCheck(@"welcome: Skip is a real click, and the room shows the device that runs", [skipped[@"isIt"] boolValue] && !hub.welcomePage && [hub.chosen isEqual:@"Ran"], hub.chosen);
  MVHub *again = MVOpenHub(NO);
  [again welcomeOnce];
  [again show:@{@"devices": @[],
                @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.3);
  MVCheck(@"welcome: once played, it never comes again by itself", !again.welcomePage, nil);
  MVResetFirstRun();
  MVHub *busy = MVOpenHub(NO);
  [busy welcomeOnce];
  // simulators still being listed: the list is not whole, and the one that runs comes in the next
  [busy show:@{@"devices": @[],
               @"kinds": @[@{@"kind": @"simulator",
                             @"waiting": @YES},
                           @{@"kind": @"emulator"}]}];
  MVPump(0.3);
  BOOL held = !busy.welcomePage;
  [busy show:@{@"devices": @[ran],
               @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.3);
  MVCheck(@"welcome: it waits for a list whole, and where a device runs in it, the room is the device's, the welcome left for a later launch", held && !busy.welcomePage && [busy.chosen isEqual:@"Ran"] && !MVFirstRunMet(@"welcomed"), busy.chosen);
  [MVDefaults() setBool:YES forKey:@"welcomed"];
  MVHub *before = MVOpenHub(NO);
  [before welcomeOnce];
  [before show:@{@"devices": @[],
                 @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.3);
  MVCheck(@"welcome: one who saw the welcome window of 1.5 is not welcomed again", !before.welcomePage, nil);
  MVResetFirstRun();
}

/// A step's button by a real click, from the welcome Help plays: where the hub is after.
static NSView *_Nullable clickStep(MVHub *hub, NSString *name) {
  [hub openWelcome:nil];
  MVPump(0.3);
  NSDictionary *clicked = MVClickControl(hub.room.window, control(hub, name), name);
  MVPump(0.3);
  MVCheck([NSString stringWithFormat:@"welcome: %@ is a real click on its button, which takes the welcome away", name], [clicked[@"isIt"] boolValue] && !hub.welcomePage, clicked.description);
  return hub.placeShown;
}

/// Help → Welcome over a device that runs: the device stays chosen behind it, its stream with it, and comes back after.
static void checkOverDevice(void) {
  MVResetFirstRun();
  NSMutableArray<NSDictionary *> *emitted = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [emitted addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  NSDictionary *ran = simulator(@"Ran", @"running", NO, 0);
  [hub show:@{@"devices": @[ran],
              @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.2);
  [emitted removeAllObjects];
  [hub openWelcome:nil];
  MVPump(0.3);
  NSArray *letGo = [emitted filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'select' AND serial == nil"]];
  MVCheck(@"welcome: Help → Welcome stands over a device that runs, which stays chosen behind it, its row too", hub.welcomePage && [hub.chosen isEqual:@"Ran"] && !letGo.count && [[[hub valueForKey:@"_list"] valueForKey:@"_chosenKey"] isEqual:@"Ran"], emitted.description);
  [hub skipWelcome:nil];
  MVPump(0.3);
  MVCheck(@"welcome: and Skip gives the room back to it", !hub.welcomePage && hub.placeShown == nil && [hub.chosen isEqual:@"Ran"], hub.chosen);
  MVTapEmits(nil);
  MVCheck(@"welcome: AI Clients takes the hub to AI Clients", [clickStep(hub, @"welcomeClients") isKindOfClass:MVClientsPane.class], nil);
  MVCheck(@"welcome: Show Examples takes the hub to AI Clients, where the requests to copy are", [clickStep(hub, @"welcomePrompts") isKindOfClass:MVClientsPane.class], nil);
  // a first step not done, which Connect a Phone stands beside
  MVResetFirstRun();
  [hub show:@{@"devices": @[],
              @"kinds": MVTestKinds(YES, YES)}];
  MVCheck(@"welcome: Connect a Phone takes the hub to Connect a Phone", [clickStep(hub, @"welcomePhone") isKindOfClass:MVConnectPane.class], nil);
  MVResetFirstRun();
}

static void checkTurkish(void) {
  MVResetFirstRun();
  MVTestTurkish(YES);
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[simulator(@"iPhone 17 Pro", @"stopped", YES, 1)],
              @"kinds": MVTestKinds(YES, YES)}];
  [hub openWelcome:nil];
  MVPump(0.3);
  NSString *first = control(hub, @"welcomeFirst").title;
  MVCheck(@"welcome: says its first step's button in the Mac's language, the device's name as it is", [first isEqual:@"iPhone 17 Pro Cihazını Başlat"], first);
  NSString *help = control(hub, @"welcomeClients").accessibilityHelp;
  MVCheck(@"welcome: a button says what it is for to VoiceOver, in the Mac's language", [help isEqual:@"İsterseniz istemciniz de cihazı görüp yönetebilir."], help);
  NSMutableArray *emitted = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [emitted addObject:message];
  });
  NSButton *other = control(hub, @"welcomeOther");
  [other performClick:nil];
  BOOL sheet = sheetStands(hub);
  MVCheck(@"welcome: the secondary action opens the other platform's sheet without starting the default device", [other.title isEqual:MVWord(@"New Emulator…")] && sheet && !hub.welcomePage && [emitted containsObject:@{@"op": @"hub", @"action": @"choices", @"kind": @"emulator"}] && ![[emitted valueForKey:@"action"] containsObject:@"start"], emitted.description);
  MVTapEmits(nil);
  MVTestTurkish(NO);
  MVPump(0.2);
  MVResetFirstRun();
}

void MVCheckWelcome(NSString *fixtures) {
  // by a path macOS reads one file as this user's and as every user's: a mark taken away came back from the second, and the
  // first step stood done in each room after it, on GitHub's Macs alone
  NSString *kept = [@[MVDefaultsDomain(), MVTestDomain(@"group")] componentsJoinedByString:@", "];
  MVCheck(@"preferences: a run's go by a name and by no path, so that what is taken away is gone", ![kept containsString:@"/"], kept);
  MVPlaceBehind(YES);
  checkPrimary();
  checkTicks();
  checkStands();
  checkOverDevice();
  checkTurkish();
  MVCheckWelcomeStage(fixtures);
  MVCheckTips();
  MVPump(0.2);
}
