// The pool in Tools with no parent: what `pool status` says shown, each row and sheet pressed by a real click through the
// window's hit testing, what each asks of the hub heard here, a run's lanes as their lines come, and its page at the end.
// In English and Turkish, light and dark, no word of the window's own cut.
#import "Place.h"
#import "RunPage.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestPanesFed.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gAsked;
static NSString *const kBase = @"0A000000-0000-4000-8000-000000000001";
/// The hub's room at its narrowest, its sidebar given way.
static const double kNarrow = 520;

/// What the window last asked the hub to run.
static NSDictionary *lastRun(void) {
  return [gAsked filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"do == 'run'"]].lastObject;
}

static NSDictionary *clicked(MVHub *hub, NSString *name) {
  [gAsked removeAllObjects];
  [hub pokeClick:name];
  MVPump(0.1);
  return lastRun();
}

/// Why a row of Tools does not wait as one does, nil where it does: its button in its place, dimmed, saying for what under
/// the pointer, and a click there asks nothing. A click alone asked nothing as well where the button was gone, or where
/// this Mac posts no click.
static NSString *_Nullable notWaiting(MVHub *hub, NSString *name, NSString *lacks) {
  NSView *root = hub.room.window.contentView;
  NSString *named = [@"run:" stringByAppendingString:name];
  NSButton *button = MVFindControl(root, named);
  if (![MVFoundAs(button, root) isEqual:@"waits"]) return [@"its button " stringByAppendingString:MVFoundAs(button, root)];
  if (![button.toolTip isEqual:MVWord(lacks)]) return [NSString stringWithFormat:@"its button says %@", button.toolTip];
  return clicked(hub, named) ? @"a click asked" : nil;
}

/// A picture of a window, for a look by eye, into the folder APPDYNO_POOL_LOOK names: with none named, nothing.
static void picture(NSWindow *window, NSString *name) {
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_POOL_LOOK"];
  if (!folder.length) return;
  NSString *file = [folder stringByAppendingPathComponent:[name stringByAppendingString:@".png"]];
  if (MVWriteWindow(window, file)) return;
  // a window never shown has no picture of its own: what it holds is drawn
  NSView *view = window.contentView;
  NSBitmapImageRep *rep = [view bitmapImageRepForCachingDisplayInRect:view.visibleRect];
  [view cacheDisplayInRect:view.visibleRect toBitmapImageRep:rep];
  [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file atomically:YES];
}

/// A sheet comes and goes with a move of its own: waited for, as a person waits.
static BOOL sheetOn(NSWindow *window, BOOL up) {
  for (int i = 0; i < 40 && (window.attachedSheet != nil) != up; i++) MVPump(0.05);
  return (window.attachedSheet != nil) == up;
}

static MVWaitView *_Nullable waitUnder(NSView *view) {
  if ([view isKindOfClass:MVWaitView.class]) return (MVWaitView *)view;
  for (NSView *sub in view.subviews) {
    MVWaitView *found = waitUnder(sub);
    if (found) return found;
  }
  return nil;
}

static NSString *wordsOf(MVHub *hub) {
  return [[MVHubParts(hub) valueForKey:@"text"] componentsJoinedByString:@"|"];
}

/// Each tooltip in a view and those within it, joined: what stands under the pointer rather than in the words.
static NSString *tipsIn(NSView *view) {
  NSMutableArray<NSString *> *tips = [NSMutableArray array];
  if (view.toolTip.length) [tips addObject:view.toolTip];
  for (NSView *sub in view.subviews) {
    NSString *more = tipsIn(sub);
    if (more.length) [tips addObject:more];
  }
  return [tips componentsJoinedByString:@"|"];
}

static NSString *xcodeNote(void) {
  return MVWord(@"Xcode and xcrun simctl list show the pool's simulators, named appdyno-pool-N.");
}

/// The names of the pool's groups that show.
static NSArray<NSString *> *headings(NSView *view) {
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  if (view.hidden) return all;
  NSTextField *field = [view isKindOfClass:NSTextField.class] ? (NSTextField *)view : nil;
  if ([field.font isEqual:MVText(@"", MVStyleHeading).font]) [all addObject:field.stringValue];
  for (NSView *sub in view.subviews) [all addObjectsFromArray:headings(sub)];
  return all;
}

/// What `pool status --json` says of two clones, one held by a lane, with one in line, and what the hub adds.
static NSDictionary *status(void) {
  return @{@"devices": @[@{@"serial": @"C1",
                           @"name": @"appdyno-pool-1",
                           @"platform": @"ios",
                           @"state": @"running",
                           @"heldBy": @{@"pid": @4121, @"tool": @"appdyno test", @"since": @"10:02"}},
                         @{@"serial": @"C2", @"name": @"appdyno-pool-2", @"platform": @"ios", @"state": @"stopped"}],
           @"waiting": @[@{@"for": @"pool:ios",
                           @"pid": @4130,
                           @"tool": @"appdyno mcp",
                           @"since": @"10:05"}],
           @"host": @{@"freeMb": @18432, @"load": @2.5, @"cores": @10, @"mostUp": @5},
           @"bases": @[@{@"id": kBase, @"name": @"iPhone 17 (iOS 27.2)", @"platform": @"ios"}, @{@"id": @"Pixel_9", @"name": @"Pixel_9", @"platform": @"android"}],
           @"running": @[@{@"serial": @"C1", @"name": @"appdyno-pool-1"}, @{@"serial": @"emulator-5554", @"name": @"Pixel_9"}]};
}

static NSDictionary *empty(void) {
  return @{@"devices": @[],
           @"waiting": @[],
           @"host": @{@"freeMb": @18432, @"load": @1, @"cores": @10, @"mostUp": @5},
           @"bases": @[@{@"id": kBase, @"name": @"iPhone 17 (iOS 27.2)", @"platform": @"ios"}],
           @"running": @[]};
}

static void checkStatus(MVHub *hub) {
  // as the parent says it, on the word the hub's services answer by
  [hub showClients:@{@"pool": status()}];
  MVPump(0.1);
  NSString *said = wordsOf(hub), *tips = tipsIn(hub.room.window.contentView);
  MVCheck(@"pool: each device, how it stands and who holds it, its process id under the pointer and not in the words", [said containsString:@"appdyno-pool-1"] && [said containsString:MVFormat(@"In use by %@ since %@", @[@"appdyno test", @"10:02"])] && [tips containsString:MVFormat(@"Process ID %@", @[@"4121"])] && ![said containsString:@"4121"] && [said containsString:MVWord(@"Free")] && [said containsString:MVWord(@"Shut down")], said);
  MVCheck(@"pool: who waits, in line, and this Mac's room", [said containsString:MVFormat(@"Waiting for %@: %@, since %@", @[@"pool:ios", @"appdyno mcp", @"10:05"])] && [tips containsString:MVFormat(@"Process ID %@", @[@"4130"])] && ![said containsString:@"4130"] && [said containsString:[NSString localizedStringWithFormat:@"%.1f GB", 18.0]], said);
  MVCheck(@"pool: a kind says how many Boot brings it to apart from how many run", [said containsString:MVFormat(@"Target %@ · Running %@", @[@"2", @"1"])], said);
  MVCheck(@"pool: that Xcode lists its simulators is under the pointer, over its devices", [tips containsString:xcodeNote()] && ![said containsString:xcodeNote()], tips);
  NSDictionary *boot = clicked(hub, @"run:pool-up");
  NSArray<NSString *> *groups = headings(hub.toolsPane.poolPane.view);
  MVCheck(@"pool: what it holds, its size and a run's lanes are three groups, the lanes only once one runs", [groups isEqual:(@[MVWord(@"Devices"), MVWord(@"Size")])], [groups componentsJoinedByString:@", "]);
  // the pool has simulators, so none is copied; it has no emulator, so none is asked for
  MVCheck(@"pool: Boot brings one more up than runs, of each kind the pool has", [boot[@"name"] isEqual:@"pool-up"] && [boot[@"ios"] isEqual:@"2"] && !boot[@"iosFrom"] && !boot[@"android"] && !boot[@"force"], boot.description);
  MVCheck(@"pool: Shut Down asks pool down", [clicked(hub, @"run:pool-down")[@"name"] isEqual:@"pool-down"], lastRun().description);
}

/// Before the pool is told, and where this Mac has nothing to copy for one, no target stands: Boot waits and says for
/// what, where it once pointed at counts above it that were not there and asked for none.
static void checkNoTarget(MVHub *hub, MVToolsPane *tools) {
  [tools showPool:@{}];
  MVPump(0.1);
  NSString *unread = wordsOf(hub);
  MVWaitView *wait = waitUnder(tools.poolPane.view);
  MVCheck(@"pool: not read yet, it shows a spinner, as every wait does", [wait.words isEqual:MVWord(@"Reading the pool")] && wait.indicator.style == NSProgressIndicatorStyleSpinning, wait.words);
  NSString *busy = notWaiting(hub, @"pool-up", @"Reading the pool");
  MVCheck(@"pool: not read yet, it says so, and never that it has no device", [unread containsString:MVWord(@"Reading the pool")] && ![unread containsString:MVWord(@"The pool has no device yet.")] && !busy, [NSString stringWithFormat:@"%@: %@", busy ?: @"Boot waits", unread]);
  NSMutableDictionary *bare = [empty() mutableCopy];
  bare[@"bases"] = @[];
  [tools showPool:bare];
  MVPump(0.1);
  MVCheck(@"pool: once it is read nothing of it turns", !waitUnder(tools.poolPane.view), nil);
  NSString *none = wordsOf(hub);
  busy = notWaiting(hub, @"pool-up", @"Nothing to copy");
  MVCheck(@"pool: with nothing to copy, it says what a first device needs, and Boot waits for it", [none containsString:MVWord(@"To add one, this Mac needs a simulator or an emulator that is shut down, to copy.")] && !busy, [NSString stringWithFormat:@"%@: %@", busy ?: @"Boot waits", none]);
  [tools showPool:empty()];
  MVPump(0.1);
  NSStepper *count = [tools.poolPane valueForKey:@"_counts"][@"ios"];
  NSInteger was = count.integerValue;
  count.integerValue = 0;
  [count sendAction:count.action to:count.target];
  busy = notWaiting(hub, @"pool-up", @"Set a target");
  MVCheck(@"pool: with every target at none, Boot waits for one", !busy, [NSString stringWithFormat:@"%@: %@", busy ?: @"Boot waits", wordsOf(hub)]);
  count.integerValue = was;
  [count sendAction:count.action to:count.target];
  MVCheck(@"pool: what Boot does names the targets, wherever they stand", [wordsOf(hub) containsString:MVWord(@"Bring each kind up to its target: the pool's own devices first, then new copies.")] && clicked(hub, @"run:pool-up"), wordsOf(hub));
}

/// What the tools run on is said as a sentence under the fields: the app and the device chosen, what is still to choose,
/// and an app seen in front that is not the one chosen, which changes nothing by itself.
static void checkTarget(MVHub *hub, MVToolsPane *tools) {
  NSString *kept = MVFrontApp(), *keptId = MVFrontAppId();
  [tools fillDevice:nil];
  [tools chooseApp:@"" folder:@""];
  NSString *none = wordsOf(hub);
  [tools fillDevice:@{@"id": kBase, @"serial": kBase, @"name": @"iPhone 17 (iOS 27.2)", @"kind": @"simulator", @"state": @"running"}];
  NSString *device = wordsOf(hub);
  MVNoteFrontApp(@"Shop", @"dev.shop");
  [tools chooseApp:@"dev.shop" folder:@""];
  NSString *both = wordsOf(hub);
  [tools chooseApp:@"dev.other" folder:@""];
  NSString *other = wordsOf(hub);
  MVCheck(@"tools: with nothing chosen, what to choose first is said", [none containsString:MVWord(@"Choose the app and the device these tools work on. The pool has devices of its own.")], none);
  MVCheck(@"tools: with a device alone, the app is what is missing", [device containsString:MVFormat(@"Device: %@. Choose an app too.", @[@"iPhone 17"])], device);
  MVCheck(@"tools: the app and the device chosen are said as what the tools work on", [both containsString:MVFormat(@"These tools work on %@, on %@. The pool has devices of its own.", @[@"dev.shop", @"iPhone 17"])], both);
  MVCheck(@"tools: another app last seen in front is said, and the app chosen stays", [other containsString:MVFormat(@"These tools work on %@, on %@, though %@ was last seen in front.", @[@"dev.other", @"iPhone 17", @"dev.shop"])], other);
  MVNoteFrontApp(kept, keptId);
  [tools chooseApp:@"" folder:@""];
}

static void checkBoot(MVHub *hub, MVToolsPane *tools) {
  [tools fillDevice:@{@"id": kBase, @"serial": kBase, @"name": @"iPhone 17 (iOS 27.2)", @"kind": @"simulator", @"state": @"stopped"}];
  [tools showPool:empty()];
  MVPump(0.1);
  NSString *busy = notWaiting(hub, @"pool-remove", @"Needs a pool") ?: notWaiting(hub, @"pool-down", @"Needs a pool");
  MVCheck(@"pool: with none, it says so, and Shut Down and Remove need a pool", [wordsOf(hub) containsString:MVWord(@"The pool has no device yet.")] && !busy, [NSString stringWithFormat:@"%@: %@", busy ?: @"Remove waits", wordsOf(hub)]);
  MVCheck(@"pool: an empty pool's count is what Boot would bring up, never what is up", [wordsOf(hub) containsString:MVFormat(@"Target %@ · Running %@", @[@"1", @"0"])], wordsOf(hub));
  MVCheck(@"pool: that Xcode will list its simulators can be read before the first Boot", [tipsIn(tools.poolPane.view) containsString:xcodeNote()], tipsIn(tools.poolPane.view));
  NSDictionary *boot = clicked(hub, @"run:pool-up");
  MVCheck(@"pool: a first Boot copies the device chosen, where it can be copied", [boot[@"ios"] isEqual:@"1"] && [boot[@"iosFrom"] isEqual:kBase] && !boot[@"android"], boot.description);
  [hub showClients:@{@"run": @{@"name": @"pool-up", @"started": @YES, @"command": @"appdyno pool up --ios 1"}}];
  [hub showClients:@{@"run": @{@"name": @"pool-up", @"text": @"appdyno: 1 more need about 4.0 GB of free memory and this Mac has 2.1 GB (4.0 GB a simulator, 3.0 GB an emulator)\n  --force goes past it\n"}}];
  [hub showClients:@{@"run": @{@"name": @"pool-up", @"code": @1}}];
  MVPump(0.1);
  MVCheck(@"pool: past this Mac's room it shows the numbers, and offers to boot anyway", [wordsOf(hub) containsString:@"this Mac has 2.1 GB"] && [MVFindControl(hub.room.window.contentView, @"run:pool-up").title isEqual:MVWord(@"Boot Anyway")], wordsOf(hub));
  MVCheck(@"pool: which goes past it", [clicked(hub, @"run:pool-up")[@"force"] boolValue], lastRun().description);
}

static void checkRemove(MVHub *hub, MVToolsPane *tools) {
  [tools showPool:status()];
  MVPump(0.1);
  NSWindow *window = hub.room.window;
  MVCheck(@"pool: Remove asks nothing of the hub by itself", clicked(hub, @"run:pool-remove") == nil && sheetOn(window, YES), lastRun().description);
  NSString *sheet = wordsOf(hub);
  MVCheck(@"pool: it asks first, in a sheet that says what goes", [sheet containsString:MVWord(@"Remove the Pool?")] && [sheet containsString:MVFormat(@"Its %@ devices are shut down and deleted, with what their apps hold. Nothing else is touched.", @[@"2"])], sheet);
  MVCheck(@"pool: Cancel removes nothing", clicked(hub, @"poolRemoveCancel") == nil && sheetOn(window, NO), lastRun().description);
  clicked(hub, @"run:pool-remove");
  sheetOn(window, YES);
  clicked(hub, @"poolRemoveGo");
  // the sheet's answer comes once it has gone
  BOOL gone = sheetOn(window, NO);
  MVPump(0.1);
  NSDictionary *yes = lastRun();
  MVCheck(@"pool: the person's yes removes the pool, saying so", gone && [yes isEqual:@{@"op": @"hub",
                                                                                        @"action": @"clients",
                                                                                        @"do": @"run",
                                                                                        @"name": @"pool-remove",
                                                                                        @"yes": @YES}],
          yes.description);
}

static void checkSheet(MVHub *hub, MVToolsPane *tools) {
  [tools showPool:status()];
  [tools chooseApp:@"" folder:@"/My Flows"];
  MVPump(0.1);
  NSWindow *window = hub.room.window;
  MVCheck(@"lanes: Run asks nothing until its sheet says what", clicked(hub, @"run:lanes") == nil && sheetOn(window, YES), nil);
  NSPopUpButton *on = (NSPopUpButton *)MVFindControl(window.attachedSheet.contentView, @"runSheetOn");
  MVCheck(@"lanes: the pool's kind first, as many lanes as it has", [on.titleOfSelectedItem isEqual:MVWord(@"The pool's simulators")], on.titleOfSelectedItem);
  NSDictionary *pooled = clicked(hub, @"runSheetStart");
  MVCheck(@"lanes: Start runs the folder in the pool's lanes", [pooled isEqual:@{@"op": @"hub", @"action": @"clients", @"do": @"run", @"name": @"lanes", @"folder": @"/My Flows", @"devices": @"pool:ios:2"}] && sheetOn(window, NO), pooled.description);
  clicked(hub, @"run:lanes");
  sheetOn(window, YES);
  on = (NSPopUpButton *)MVFindControl(window.attachedSheet.contentView, @"runSheetOn");
  [on selectItemAtIndex:on.numberOfItems - 1];
  [on sendAction:on.action to:on.target];
  NSButton *start = MVFindControl(window.attachedSheet.contentView, @"runSheetStart");
  MVCheck(@"lanes: on devices that run, Start waits for one ticked", !start.enabled, nil);
  for (NSString *name in @[@"runSheetDevice:emulator-5554", @"runSheetEach", @"runSheetMeasure"]) [hub pokeClick:name];
  MVPump(0.1);
  NSDictionary *ticked = clicked(hub, @"runSheetStart");
  MVCheck(@"lanes: on devices that run, each ticked is a lane, every file on each where asked, measured after", [ticked isEqual:@{@"op": @"hub",
                                                                                                                                  @"action": @"clients",
                                                                                                                                  @"do": @"run",
                                                                                                                                  @"name": @"lanes",
                                                                                                                                  @"folder": @"/My Flows",
                                                                                                                                  @"devices": @"emulator-5554",
                                                                                                                                  @"each": @YES,
                                                                                                                                  @"measure": @YES}] &&
                                                                                                                    sheetOn(window, NO),
          ticked.description);
  [hub showClients:@{@"run": @{@"name": @"lanes", @"started": @YES, @"command": @"appdyno test --parallel"}}];
  [hub showClients:@{@"run": @{@"name": @"lanes", @"text": @"appdyno: 6 devices up would pass 5, one for each two of this Mac's 10 cores\n  --force goes past it\n"}}];
  [hub showClients:@{@"run": @{@"name": @"lanes", @"code": @1}}];
  MVPump(0.1);
  BOOL armed = [MVFindControl(window.contentView, @"run:lanes").title isEqual:MVWord(@"Run Anyway")];
  NSDictionary *again = clicked(hub, @"run:lanes");
  MVCheck(@"lanes: past this Mac's cores, Run Anyway asks the same again, forced", armed && [again[@"force"] boolValue] && [again[@"devices"] isEqual:@"emulator-5554"] && !window.attachedSheet, again.description);
  // exit 3: a file measured after the lanes the gate could not decide, which the tally counts with the failed
  [hub showClients:@{@"run": @{@"name": @"lanes", @"started": @YES, @"command": @"appdyno test --parallel --measure"}}];
  [hub showClients:@{@"run": @{@"name": @"lanes", @"code": @3, @"count": @{@"passed": @1, @"failed": @1, @"all": @2}}}];
  MVPump(0.1);
  MVCheck(@"lanes: what the gate could not decide is said so, and is no failure", [wordsOf(hub) containsString:MVWord(@"Could not judge")] && ![wordsOf(hub) containsString:MVFormat(@"%@ of %@ flows passed.", @[@"1", @"2"])], wordsOf(hub));
  MVCheckRunSheetFed(window);
}

static void checkLanes(MVHub *hub, MVToolsPane *tools) {
  NSString *folder = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"appdyno-pool-%d/appdyno-artifacts", getpid()]];
  [NSFileManager.defaultManager createDirectoryAtPath:folder withIntermediateDirectories:YES attributes:nil error:NULL];
  NSString *page = [folder stringByAppendingPathComponent:@"index.html"];
  for (NSString *file in @[page, [folder stringByAppendingPathComponent:@"run.json"]]) [@"{}" writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:NULL];
  // a lane that says something before it leases a device has a row by its number, which kept it to the run's end
  [tools.poolPane heard:@{@"started": @YES}];
  [tools.poolPane heard:@{@"text": @"[lane 1] waiting for a device\n[lane 1] C1:\n[C1]   starting a.flow\n"}];
  MVCheck(@"lanes: a lane's row goes by the device it leased, also where it spoke before", [wordsOf(hub) containsString:@"|C1|starting a.flow"] && ![wordsOf(hub) containsString:@"lane 1"], wordsOf(hub));
  [hub showClients:@{@"run": @{@"name": @"lanes", @"started": @YES, @"command": @"appdyno test /My Flows --parallel --device pool:ios:2"}}];
  // lines come in pieces, a lane's split across two
  [hub showClients:@{@"run": @{@"name": @"lanes", @"text": @"[lane 1] C1:\n[C1]   starting a.flow\n[lane 2] C"}}];
  [hub showClients:@{@"run": @{@"name": @"lanes", @"text": @"2:\n[C2]   ok   b.flow (3 steps, 900 ms)\n"}}];
  MVPump(0.1);
  NSArray<NSString *> *lanes = tools.poolPane.laneLines;
  NSArray<NSString *> *groups = headings(tools.poolPane.view);
  MVCheck(@"pool: a run's lanes are the last group while it runs", [groups isEqual:(@[MVWord(@"Devices"), MVWord(@"Size"), MVWord(@"Lanes")])], [groups componentsJoinedByString:@", "]);
  MVCheck(@"lanes: each lane's newest line under the device it leased, whole however it came", [lanes isEqual:@[@"C1 starting a.flow", @"C2 ok   b.flow (3 steps, 900 ms)"]], lanes.description);
  [hub showClients:@{@"run": @{@"name": @"lanes", @"text": @"lane 1: C1, booted in 12 s, 1 files\nhost load 2.0 at the start, 3.1 at the peak, 2.2 at the end; free memory 9.5 GB at the lowest\n"}}];
  [hub showClients:@{@"run": @{@"name": @"lanes", @"code": @1, @"file": page, @"count": @{@"passed": @1, @"failed": @1, @"all": @2}}}];
  MVPump(0.2);
  NSString *said = wordsOf(hub);
  MVCheck(@"lanes: the run's last lines say each lane's boot and the lowest free memory", [tools.poolPane.laneLines.lastObject hasSuffix:@"free memory 9.5 GB at the lowest"] && [said containsString:MVFormat(@"%@ of %@ flows passed.", @[@"1", @"2"])], said);
  MVCheck(@"lanes: the run's page opens at its end, failed or not, on the run page", [MVRunPage.shown.file isEqual:page], MVRunPage.shown.file);
  // a lane's file run again, whose device would not open: it did not run, which is no failure
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"started": @YES, @"command": @"appdyno test /f/a.flow --device C1"}});
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"text": @"C1:\n  NOT RUN a.flow: simulator C1 is not up\n0 passed, 0 flaky, 0 failed, 1 not run\n"}});
  MVRunPageHeard(@{@"run": @{@"name": @"again", @"code": @1}});
  MVCheck(@"run page: a file run again that its device kept from running is said not run, not failed", [MVRunPage.shown.status isEqual:MVWord(@"Not run: its device did not open.")], MVRunPage.shown.status);
  [MVRunPage.shown.window close];
  [NSFileManager.defaultManager removeItemAtPath:folder.stringByDeletingLastPathComponent error:NULL];
}

/// Nothing of the window's own words cut in the Tools page, and in each sheet, in either language and look.
static void checkFits(MVHub *hub) {
  NSWindow *window = hub.room.window;
  for (NSString *look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua])
    for (NSNumber *turkish in @[@NO, @YES]) {
      window.appearance = [NSAppearance appearanceNamed:look];
      MVTestTurkish(turkish.boolValue);
      // the page made anew in each language, as wide as the hub's room is with its sidebar given way
      MVToolsPane *fresh = [MVToolsPane new];
      [fresh showPool:status()];
      [fresh heard:@{@"name": @"lanes",
                     @"started": @YES,
                     @"command": @"appdyno test"}];
      [fresh heard:@{@"name": @"lanes", @"text": @"[C1]   ok   a-long-name-for-a-flow.flow (12 steps, 8412 ms)\n"}];
      MVOffscreenWindow *page = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, kNarrow, 900) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
      page.releasedWhenClosed = NO;
      page.appearance = window.appearance;
      page.contentView = fresh;
      MVPresent(page, MVShowBehind);
      // its sections past its first pass, the pool's among them, come a pass at a time
      for (int pass = 0; pass < 50 && !fresh.poolPane.view.window; pass++) MVPump(0.02);
      [page layoutIfNeeded];
      NSMutableArray<NSString *> *found = [NSMutableArray array];
      // the Pool section: what the pool holds, and its rows
      MVCutWords(fresh.poolPane.view.superview, fresh, found);
      NSString *said = [[MVWindowParts(page) valueForKey:@"text"] componentsJoinedByString:@"|"];
      picture(page, [NSString stringWithFormat:@"pool-%@-%@", turkish.boolValue ? @"tr" : @"en", look]);
      // the hub's own, as a person sees it there
      [hub.toolsPane.poolPane.view scrollRectToVisible:hub.toolsPane.poolPane.view.bounds];
      MVPump(0.1);
      picture(window, [NSString stringWithFormat:@"hub-%@", look]);
      [hub pokeClick:@"run:lanes"];
      sheetOn(window, YES);
      NSView *sheet = window.attachedSheet.contentView;
      [sheet layoutSubtreeIfNeeded];
      MVCutWords(sheet, sheet, found);
      picture(window.attachedSheet, [NSString stringWithFormat:@"lanes-%@-%@", turkish.boolValue ? @"tr" : @"en", look]);
      if (turkish.boolValue && ![[[MVWindowParts(window.attachedSheet) valueForKey:@"text"] componentsJoinedByString:@"|"] containsString:@"Flow'ları Lane'lerde Çalıştır"]) [found addObject:@"the sheet in English"];
      [hub pokeClick:@"runSheetCancel"];
      sheetOn(window, NO);
      [hub pokeClick:@"run:pool-remove"];
      sheetOn(window, YES);
      sheet = window.attachedSheet.contentView;
      MVCutWords(sheet, sheet, found);
      picture(window.attachedSheet, [NSString stringWithFormat:@"remove-%@-%@", turkish.boolValue ? @"tr" : @"en", look]);
      MVCheckAlertKeys([NSString stringWithFormat:@"Remove the Pool, in %@, %@", turkish.boolValue ? @"Turkish" : @"English", look], window, @"poolRemoveGo", NO);
      sheetOn(window, NO);
      [page close];
      MVCheck([NSString stringWithFormat:@"pool: in %@, %@, no word of the page or its sheets is cut", turkish.boolValue ? @"Turkish" : @"English", look], !found.count && (!turkish.boolValue || [said containsString:@"Pool'u Başlat"]), [found componentsJoinedByString:@" | "]);
    }
  MVTestTurkish(NO);
  window.appearance = nil;
}

void MVCheckPool(void) {
  MVCheckPoolFed();
  MVPlaceBehind(YES);
  gAsked = [NSMutableArray array];
  MVTapAsks(^(NSDictionary *message) {
    [gAsked addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[]}];
  MVPump(0.2);
  MVChooseHubRowForSetUp(hub, @"Tools");
  MVPump(0.2);
  // Tools shows its sections a few a pass, later on a busy Mac: the pool's stands before it is looked for
  NSView *content = hub.room.window.contentView;
  for (int tries = 0; tries < 100 && !MVFindControl(content, @"run:pool-up"); tries++) MVPump(0.05);
  MVToolsPane *tools = hub.toolsPane;
  NSDictionary *watch = [gAsked filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"do == 'pool'"]].lastObject;
  MVCheck(@"pool: Tools asks the hub to tell it the pool while it shows", [watch[@"watch"] boolValue], watch.description);
  MVCheck(@"pool: a section of its own in Tools", MVFindControl(tools.poolPane.view.superview, @"run:pool-up") && !MVFindControl(tools.poolPane.view.superview, @"run:flows"), nil);
  checkStatus(hub);
  checkNoTarget(hub, tools);
  checkTarget(hub, tools);
  checkBoot(hub, tools);
  checkRemove(hub, tools);
  checkSheet(hub, tools);
  checkLanes(hub, tools);
  checkFits(hub);
  [gAsked removeAllObjects];
  MVChooseHubRowForSetUp(hub, @"Help");
  MVPump(0.2);
  watch = [gAsked filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"do == 'pool'"]].lastObject;
  MVCheck(@"pool: and to stop once it has left", watch && ![watch[@"watch"] boolValue], watch.description);
  MVTapAsks(nil);
}
