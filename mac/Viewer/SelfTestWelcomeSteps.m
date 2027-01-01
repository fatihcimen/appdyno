// The welcome's steps done where they stand, as a first run goes: a device started, a client added and a request copied,
// each at one real click, with the welcome there the whole way; and what each step says where that is not so.
#import "FirstRun.h"
#import "HubPage.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestPlaces.h"
#import "WelcomeStage.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gAsks, *gActs;

static NSButton *control(MVHub *hub, NSString *name) {
  return MVFindControl(hub.placeShown, name);
}

static BOOL stands(MVHub *hub, NSString *name) {
  NSButton *button = control(hub, name);
  return button && !button.isHiddenOrHasHiddenAncestor;
}

static BOOL says(MVHub *hub, NSString *words) {
  return [MVPlaceSays(hub) containsString:words];
}

static NSDictionary *client(NSString *name, NSString *state) {
  return @{@"name": name, @"state": state, @"file": @"/x/one"};
}

static void hear(MVHub *hub, NSArray<NSDictionary *> *rows, NSDictionary *_Nullable more) {
  NSMutableDictionary *said = [@{@"rows": rows,
                                 @"browser": @[@"In a Browser"]} mutableCopy];
  [said addEntriesFromDictionary:more ?: @{}];
  [hub showClients:said];
  MVPump(0.05);
}

static void list(MVHub *hub, NSArray<NSDictionary *> *devices) {
  [hub show:@{@"devices": devices,
              @"kinds": MVTestKinds(YES, YES)}];
  MVPump(0.05);
}

/// One real click on a control of the welcome, by its name.
static BOOL press(MVHub *hub, NSString *name) {
  [gAsks removeAllObjects];
  [gActs removeAllObjects];
  BOOL is = [MVClickControl(hub.room.window, control(hub, name), name)[@"isIt"] boolValue];
  MVPump(0.05);
  return is;
}

static MVHub *welcomed(NSArray<NSDictionary *> *devices) {
  MVResetFirstRun();
  MVHub *hub = MVOpenHub(NO);
  list(hub, devices);
  [hub openWelcome:nil];
  MVPump(0.3);
  return hub;
}

static NSMutableDictionary *lean(NSString *state) {
  return [@{@"id": @"sim",
            @"serial": @"sim",
            @"kind": @"simulator",
            @"platform": @"ios",
            @"state": state,
            @"name": @"iPhone 17 Pro (iOS 27.2)",
            @"detail": @"",
            @"lean": @YES,
            @"made": @1} mutableCopy];
}

/// Nine acts, three of them on the way from one page of our own to another, stood between a first launch and a first answer.
static void checkThree(void) {
  MVHub *hub = welcomed(@[lean(@"stopped")]);
  BOOL began = press(hub, @"welcomeFirst");
  NSDictionary *start = [gActs filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"action == 'start'"]].firstObject;
  MVCheck(@"welcome: its first button starts the simulator, and the welcome stays, saying that it starts, with a Stop", began && [start[@"id"] isEqual:@"sim"] && hub.welcomePage && says(hub, MVFormat(@"Starting %@…", @[@"iPhone 17 Pro"])) && stands(hub, @"startStop") && !stands(hub, @"welcomeFirst"), MVPlaceSays(hub));
  hear(hub, @[client(@"One", @"open"), client(@"Two", @"absent"), client(@"In a Browser", @"browser")], nil);
  list(hub, @[lean(@"running")]);
  MVCheck(@"welcome: once it runs the step is ticked with the device's name, and the next opens on the client this Mac has", hub.welcomePage && [[hub.startedItems valueForKey:@"state"] isEqual:(@[@"done", @"now", @"later"])] && says(hub, @"iPhone 17 Pro") && stands(hub, @"welcomeAdd:One") && !stands(hub, @"welcomeAddAll") && !says(hub, @"Two") && !says(hub, @"In a Browser"), MVPlaceSays(hub));
  MVCheck(@"welcome: with one client its Add is the button filled, with Return", [control(hub, @"welcomeAdd:One").keyEquivalent isEqual:@"\r"] && !((MVAccentButton *)control(hub, @"welcomeAdd:One")).quiet && ((MVAccentButton *)control(hub, @"welcomeClients")).quiet, nil);
  [hub.room.window makeFirstResponder:control(hub, @"welcomeAdd:One")];
  BOOL added = press(hub, @"welcomeAdd:One");
  NSDictionary *asked = [gAsks filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"do == 'change'"]].firstObject;
  MVCheck(@"welcome: it adds that client, asked as AI Clients asks", added && [asked[@"client"] isEqual:@"One"] && [asked[@"remove"] isEqual:@NO], asked.description);
  hear(hub, @[client(@"One", @"added")], @{@"done": @{@"client": @"One", @"did": @"added"}});
  MVCheck(@"welcome: a client added ticks the step, and the requests open, with what it asks for first, by its name", [[hub.startedItems valueForKey:@"state"] isEqual:(@[@"done", @"done", @"now"])] && says(hub, MVFormat(@"Restart %@, then paste one of these into it.", @[@"One"])) && stands(hub, @"welcomeCopy:0") && stands(hub, @"welcomeCopy:2") && !stands(hub, @"welcomeClients"), MVPlaceSays(hub));
  MVCheck(@"welcome: the keyboard goes on with the step", hub.room.window.firstResponder == control(hub, @"welcomeCopy:0"), hub.room.window.firstResponder.description);
  hear(hub, @[client(@"One", @"added"), client(@"Three", @"connected"), client(@"Four", @"added")], nil);
  MVCheck(@"welcome: the step ticked names the client, one that has called before one that was added", [hub.startedItems[1][@"detail"] isEqual:@"Three"] && says(hub, @"Three"), hub.startedItems.description);
  MVCheck(@"welcome: and it leaves the keyboard where it was", hub.room.window.firstResponder == control(hub, @"welcomeCopy:0"), hub.room.window.firstResponder.description);
  BOOL copied = press(hub, @"welcomeCopy:0");
  NSString *board = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  MVCheck(@"welcome: Copy takes a request that names the device: three clicks from a first launch to a request to paste", copied && hub.welcomePage && [board containsString:@"iPhone 17 Pro"], board);
  BOOL offered = press(hub, @"sample:install");
  NSDictionary *sample = [gAsks filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'demo'"]].firstObject;
  [hub showClients:@{@"run": @{@"name": @"demo", @"started": @YES}}];
  [hub showClients:@{@"run": @{@"name": @"demo", @"code": @0, @"prompt": @"Open dev.appdyno.shop, buy three bags of coffee beans, and tell me what breaks."}}];
  MVPump(0.05);
  MVCheck(@"welcome: with no app of one's own, the sample goes on the device that runs, and what to paste stands there", offered && sample[@"device"] && hub.welcomePage && stands(hub, @"sample:copy"), sample.description);
  BOOL skip = [control(hub, @"welcomeSkip").title isEqual:MVWord(@"Skip")];
  [hub show:@{@"devices": @[lean(@"running")],
              @"kinds": MVTestKinds(YES, YES),
              @"started": @{@"client": @YES, @"tried": @YES}}];
  MVPump(0.05);
  MVCheck(@"welcome: with all of it done nothing is left to skip, and the requests stay to be copied", skip && [control(hub, @"welcomeSkip").title isEqual:MVWord(@"Close")] && stands(hub, @"welcomeCopy:0"), control(hub, @"welcomeSkip").title);
  MVCheck(@"welcome: Open goes to the device that runs", press(hub, @"welcomeOpen") && !hub.welcomePage && [hub.chosen isEqual:@"sim"], hub.chosen);
  [hub.room.window orderOut:nil];
}

/// A device that is made or started some other way, and one that fails.
static void checkStarts(void) {
  MVHub *hub = welcomed(@[lean(@"stopped")]);
  press(hub, @"welcomeFirst");
  [hub sayNote:@"The simulator did not start: no space left"];
  MVPump(0.05);
  MVCheck(@"welcome: a start that failed says why where its button is back", hub.welcomePage && says(hub, @"no space left") && stands(hub, @"welcomeFirst") && !stands(hub, @"startStop"), MVPlaceSays(hub));
  press(hub, @"welcomeFirst");
  BOOL again = hub.welcomePage && stands(hub, @"startStop") && !says(hub, @"no space left");
  BOOL stopped = press(hub, @"startStop");
  MVCheck(@"welcome: pressed again it starts again, and Stop ends it there", again && stopped && hub.welcomePage && stands(hub, @"welcomeFirst"), MVPlaceSays(hub));
  [hub.room.window orderOut:nil];

  NSMutableDictionary *pixel = [lean(@"stopped") mutableCopy];
  [pixel addEntriesFromDictionary:@{@"id": @"Pixel_9", @"serial": @"Pixel_9", @"kind": @"emulator", @"platform": @"android", @"name": @"Pixel_9"}];
  hub = welcomed(@[]);
  [hub show:@{@"made": @{@"id": @"Pixel_9"}}];
  list(hub, @[pixel]);
  BOOL behind = hub.welcomePage != nil && !stands(hub, @"welcomeFirst");
  NSMutableDictionary *up = [pixel mutableCopy];
  [up addEntriesFromDictionary:@{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"state": @"running"}];
  list(hub, @[up]);
  BOOL ticked = [[hub.startedItems.firstObject valueForKey:@"state"] isEqual:@"done"];
  press(hub, @"welcomeSkip");
  MVCheck(@"welcome: a device made from it starts behind it, and is the room's once it is left, by the serial it runs under", behind && ticked && [hub.chosen isEqual:@"emulator-5554"], [NSString stringWithFormat:@"%d %d %@", behind, ticked, hub.chosen]);
  [hub.room.window orderOut:nil];
}

/// The device a step started has its row chosen, with the welcome over it: the row shows that, and takes no one there by
/// itself, as its list changes under it; a click on it does.
static void checkRow(void) {
  NSMutableDictionary *other = lean(@"running");
  [other addEntriesFromDictionary:@{@"id": @"other",
                                    @"serial": @"other",
                                    @"name": @"iPhone Air (iOS 27.2)",
                                    @"lean": @NO}];
  MVHub *hub = welcomed(@[lean(@"stopped"), other]);
  [hub standBehind:lean(@"stopped")];
  list(hub, @[other, lean(@"running")]);
  list(hub, @[lean(@"running"), other]);
  BOOL stood = hub.welcomePage && [[[hub valueForKey:@"_list"] selected].key isEqual:@"sim"];
  [hub poke:@{@"clickRow": @"iPhone 17 Pro"}];
  MVPump(0.1);
  MVCheck(@"welcome: the row of the device behind it stays chosen as the list moves, and a click on it goes to that device", stood && !hub.welcomePage && [hub.chosen isEqual:@"sim"], [NSString stringWithFormat:@"%d %@", stood, hub.chosen]);
  [hub.room.window orderOut:nil];
}

/// The second step by what this Mac holds: no client, several, one whose file cannot be read, and an Add that failed.
static void checkClients(void) {
  MVHub *hub = welcomed(@[lean(@"running")]);
  MVCheck(@"welcome: till the clients are heard of the step says that it looks", says(hub, MVWord(@"Looking for AI clients on this Mac…")), MVPlaceSays(hub));
  hear(hub, @[client(@"Two", @"absent")], nil);
  MVCheck(@"welcome: with none on this Mac it says so, and AI Clients is the way on", says(hub, MVWord(@"No AI client found on this Mac.")) && !((MVAccentButton *)control(hub, @"welcomeClients")).quiet, MVPlaceSays(hub));
  hear(hub, @[client(@"One", @"open"), client(@"Two", @"open"), client(@"Three", @"refused")], nil);
  MVAccentButton *all = (MVAccentButton *)control(hub, @"welcomeAddAll");
  BOOL one = !all.quiet && ((MVAccentButton *)control(hub, @"welcomeAdd:One")).quiet && ((MVAccentButton *)control(hub, @"welcomeClients")).quiet;
  MVCheck(@"welcome: with several, one press adds them all, and it alone is filled", stands(hub, @"welcomeAddAll") && one && !stands(hub, @"welcomeAdd:Three") && says(hub, MVWord(@"Its settings file cannot be edited")), MVPlaceSays(hub));
  press(hub, @"welcomeAddAll");
  NSArray *asked = [[gAsks filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"do == 'change'"]] valueForKey:@"client"];
  MVCheck(@"welcome: and asks for each of those that can be added", [asked isEqual:(@[@"One", @"Two"])], asked.description);
  NSButton *before = control(hub, @"welcomeAdd:One");
  hear(hub, @[client(@"One", @"open"), client(@"Two", @"open"), client(@"Three", @"refused")], @{@"tested": @{@"client": @"One", @"ok": @NO, @"said": @"/x/one was not written: permission denied", @"line": @"x"}});
  MVCheck(@"welcome: an Add that failed says why, its button there still", says(hub, @"permission denied") && control(hub, @"welcomeAdd:One") == before, MVPlaceSays(hub));
  hear(hub, @[client(@"One", @"added"), client(@"Two", @"added")], nil);
  MVCheck(@"welcome: with two added, what they ask for is said of both", says(hub, MVWord(@"Restart the clients you added, then paste one of these into one of them.")), MVPlaceSays(hub));
  hear(hub, @[client(@"One", @"connected"), client(@"Two", @"connected")], nil);
  MVCheck(@"welcome: once they have called nothing is asked for first", says(hub, MVWord(@"Copy one, and paste it into your AI client.")), MVPlaceSays(hub));
  [hub.room.window orderOut:nil];
}

/// The step open fits what room there is: the ways to a device on one line, and a page too tall for its window scrolls.
static void checkFits(void) {
  NSMutableArray<NSString *> *faults = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = welcomed(@[lean(@"running")]);
    hear(hub, @[client(@"One", @"added")], nil);
    [hub.room.window setContentSize:NSMakeSize(520, 420)];
    [hub.room.window layoutIfNeeded];
    NSButton *skip = control(hub, @"welcomeSkip");
    NSScrollView *scroll = skip.enclosingScrollView;
    NSRect at = [skip convertRect:skip.bounds toView:scroll.documentView];
    BOOL past = NSHeight(scroll.documentView.frame) > NSHeight(scroll.contentView.bounds) + 1;
    if (!past || !NSContainsRect(scroll.documentView.bounds, at)) [faults addObject:[NSString stringWithFormat:@"%@: %@ in %@ of %@", turkish, NSStringFromRect(at), NSStringFromRect(scroll.documentView.bounds), NSStringFromRect(scroll.contentView.bounds)]];
    MVCutWords(hub.placeShown, hub.placeShown, faults);
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"welcome: in a low window its page scrolls to its last button, with no words cut, in both languages", !faults.count, [faults componentsJoinedByString:@"; "]);
}

/// How far a button of the welcome ends from Skip, which stands at its column's end.
static double endsShort(MVHub *hub, NSString *name) {
  NSButton *skip = control(hub, @"welcomeSkip"), *one = control(hub, name);
  return NSMaxX([skip convertRect:skip.bounds toView:nil]) - NSMaxX([one convertRect:one.bounds toView:nil]);
}

/// What stands at a line's end, in a step and past them, ends where every other does.
static void checkEnds(void) {
  MVHub *hub = welcomed(@[lean(@"running")]);
  hear(hub, @[client(@"One", @"open"), client(@"Two", @"open")], nil);
  [hub.room.window layoutIfNeeded];
  double open = endsShort(hub, @"welcomeOpen"), add = endsShort(hub, @"welcomeAdd:One");
  hear(hub, @[client(@"One", @"added")], nil);
  [hub.room.window layoutIfNeeded];
  double copy = endsShort(hub, @"welcomeCopy:0");
  MVCheck(@"welcome: the buttons at its lines' ends stand under one another", fabs(open) < 1 && fabs(add) < 1 && fabs(copy) < 1, [NSString stringWithFormat:@"%.1f %.1f %.1f", open, add, copy]);
  [hub.room.window orderOut:nil];
}

/// Its word gives way to the steps in a low window, and past what can be read of it goes altogether.
static void checkWord(void) {
  MVHub *hub = welcomed(@[lean(@"running")]);
  hear(hub, @[client(@"One", @"open"), client(@"Two", @"open"), client(@"Three", @"open")], nil);
  NSMutableArray<NSString *> *faults = [NSMutableArray array];
  BOOL shown = NO, gone = NO;
  for (double tall = 420; tall <= 800; tall += 20) {
    [hub.room.window setContentSize:NSMakeSize(520, tall)];
    [hub.room.window layoutIfNeeded];
    CALayer *art = [MVKindsIn(hub.placeShown, MVWelcomeStage.class).firstObject valueForKey:@"art"];
    double scale = art.transform.m11;
    if (art.hidden) gone = YES;
    else if (scale < 0.4) [faults addObject:[NSString stringWithFormat:@"%.0f: %.2f", tall, scale]];
    else shown = YES;
  }
  MVCheck(@"welcome: in a low window its word is of a size to read, or is not there", !faults.count && shown && gone, [NSString stringWithFormat:@"%d %d %@", shown, gone, [faults componentsJoinedByString:@"; "]]);
  [hub.room.window orderOut:nil];
}

void MVCheckWelcomeSteps(void) {
  gAsks = [NSMutableArray array];
  gActs = [NSMutableArray array];
  MVPlaceBehind(YES);
  MVTapAsks(^(NSDictionary *message) {
    if (![message[@"do"] isEqual:@"list"]) [gAsks addObject:message];
  });
  MVTapEmits(^(NSDictionary *message) {
    [gActs addObject:message];
  });
  checkThree();
  checkStarts();
  checkRow();
  checkClients();
  checkFits();
  checkEnds();
  checkWord();
  MVTapEmits(nil);
  MVTapAsks(nil);
  MVResetFirstRun();
}
