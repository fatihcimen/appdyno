// A goal opened from Tests and its steps with no parent: what each real click asks of it, what a state it is told shows, and that no
// word of the window's own is cut, in English or Turkish, at a narrow width.
#import "HubParts.h"
#import "Paths.h"
#import "SelfTest.h"
#import "SelfTestPanesFed.h"
#import "SelfTestTestsPage.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gSent;

/// What the window last asked of a goal.
static NSDictionary *asked(void) {
  for (NSDictionary *m in gSent.reverseObjectEnumerator)
    if ([m[@"action"] isEqual:@"path"]) return m;
  return @{};
}

static NSMutableDictionary *step(NSString *id, NSString *title, NSString *pane, BOOL done) {
  NSMutableDictionary *one = [@{@"id": id,
                                @"title": title,
                                @"why": @"The steps become a flow that replays.",
                                @"doneWhen": @"a recording is open",
                                @"person": @NO,
                                @"optional": @NO,
                                @"done": @(done)} mutableCopy];
  if (pane) one[@"pane"] = pane;
  return one;
}

/// A goal as the parent tells it, the first `done` steps done.
static NSDictionary *goal(NSUInteger done) {
  NSMutableArray *steps = [@[step(@"start", @"Start from a known place", @"apps", done > 0), step(@"keep", @"Keep the last seconds", nil, done > 1), step(@"record", @"Record what you do", @"flow", done > 2)] mutableCopy];
  steps[1][@"act"] = @"Turn On the Flight Recorder";
  steps[2][@"act"] = @"Record";
  steps[0][@"seen"] = @{@"what": @"driving the app",
                        @"verified": @YES,
                        @"date": @"2026-11-17"};
  NSMutableDictionary *replay = step(@"replay", @"Does it happen again?", nil, YES);
  replay[@"said"] = @"reproduced on replay: it failed, at step 3";
  replay[@"act"] = @"Run It Again";
  [steps addObject:replay];
  NSMutableDictionary *why = step(@"why", @"Find why", nil, NO);
  why[@"optional"] = @YES;
  [steps addObject:why];
  NSMutableDictionary *ci = step(@"ci", @"Hand it to CI", nil, NO);
  ci[@"act"] = @"Copy";
  ci[@"command"] = @"appdyno test flows --retries 1 --fail-on-flaky";
  [steps addObject:ci];
  NSMutableDictionary *bundle = step(@"bundle", @"Review and share", nil, done > 3);
  bundle[@"act"] = @"Review and Share";
  [steps addObject:bundle];
  return @{@"path": @"reproduce_bug", @"title": @"Reproduce a bug", @"dir": @"/x/appdyno-repro/1", @"began": @"2026-11-18T10:00:00.000Z", @"steps": steps};
}

static NSString *states(MVPathPane *pane) {
  return [[pane.items valueForKey:@"state"] componentsJoinedByString:@" "];
}

/// Nothing of the window's own words cut, made anew in each language in a window of that width, which never shows.
static void checkFits(CGFloat wide, NSString *name, NSView * (^make)(void)) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSView *view = make();
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, wide, 900) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
    window.releasedWhenClosed = NO;
    window.contentView = view;
    [window layoutIfNeeded];
    NSMutableArray<NSString *> *found = [NSMutableArray array];
    MVCutWords(view, view, found);
    MVCheck([NSString stringWithFormat:@"goals: %@ cuts no word at %.0f wide, in %@", name, wide, turkish.boolValue ? @"Turkish" : @"English"], found.count == 0, [found componentsJoinedByString:@" | "]);
  }
  MVTestTurkish(NO);
}

/// Each goal is opened by a button of its own page of Tests, by what it is chosen to do.
static void checkPlace(MVHub *hub) {
  MVOpenTests(hub);
  MVTestsPane *tests = hub.testsPane;
  NSMutableArray<NSString *> *named = [NSMutableArray arrayWithObject:MVFindControl(tests, @"goal:reproduce_bug").title ?: @""];
  [tests openPage:@"run"];
  MVPressTests(hub, @"testsRegression");
  [named addObject:MVFindControl(tests, @"goal:make_regression_test").title ?: @""];
  [tests openPage:@"slower"];
  MVPump(0.1);
  NSButton *slower = MVFindControl(tests, @"goal:check_slowdown");
  [named addObject:slower.title ?: @""];
  [tests chooseFlow:@"/x/pay.flow" for:@"check_slowdown"];
  [named addObject:slower.title ?: @""];
  MVCheck(@"goals: each goal's button says what comes of it, a slowdown's by what it measures, and no two say the same", [named isEqual:@[MVWord(@"Start Recording"), MVWord(@"Make the Test"), MVWord(@"Measure Launch Time"), MVWord(@"Measure the Flow")]], [named componentsJoinedByString:@"|"]);
  MVPressTests(hub, @"measure:scroll");
  // left for another page and come back to, it stands as it was filled in
  [hub goTo:@"Help"];
  MVOpenTests(hub);
  MVCheck(@"goals: left and come back to, the goal's choice stands as it was made", [tests.page isEqual:@"slower"] && [slower.title isEqual:MVWord(@"Measure Scrolling")] && slower.enabled, slower.title);
  MVPressTests(hub, @"goal:check_slowdown");
  NSDictionary *slow = asked();
  MVCheck(@"goals: a slowdown opens on the device chosen, measured as chosen", [slow[@"do"] isEqual:@"open"] && [slow[@"path"] isEqual:@"check_slowdown"] && [slow[@"serial"] isEqual:@"u"] && [slow[@"measure"] isEqual:@"scroll"], slow.description);
  [hub showPath:@{@"serial": @"u", @"other": @"reproduce_bug", @"view": goal(1)}];
  MVPump(0.1);
  MVCheck(@"goals: another goal open on the device brings no one there, and the place stays", hub.placeShown == tests && [MVTestsWords(hub) containsString:MVFormat(@"%@ is open on this device.", @[MVWord(@"Reproduce a bug")])], MVTestsWords(hub));
  [tests goBack];
  MVPump(0.1);
}

/// A step's row, or none where the pane shows fewer: a check then fails by its name, where an index past the end ended the run.
static NSDictionary *itemOf(MVPathPane *pane, NSUInteger at) {
  return at < pane.items.count ? pane.items[at] : @{};
}

static void checkSteps(MVHub *hub) {
  MVPathPane *pane = [hub valueForKey:@"pathPane"];
  [hub pokeClick:@"goal:reproduce_bug"];
  MVPump(0.1);
  [hub showPath:@{@"serial": @"u", @"view": goal(0)}];
  MVPump(0.2);
  MVCheck(@"steps: the goal just opened stands its device up, with its steps beside it", hub.placeShown == nil && [hub.chosen isEqual:@"u"] && ((MVRoomView *)hub.room).path == pane, hub.chosen);
  MVCheck(@"steps: the first not done is now; done, later and the one to leave out read so", [states(pane) isEqual:@"now later later done later later later"], states(pane));
  NSString *first = itemOf(pane, 0)[@"detail"];
  MVCheck(@"steps: the one now says why", [first containsString:MVSentence(@"The steps become a flow that replays.")], first);
  MVCheck(@"steps: and that it is verified on this kind of device, with when", [first containsString:MVFormat(@"%@: verified on this kind of device, %@", @[MVWord(@"driving the app"), @"2026-11-17"])], first);
  MVCheck(@"steps: what came of a step stands under it", [itemOf(pane, 3)[@"detail"] isEqual:MVSentence(@"reproduced on replay: it failed, at step 3")], itemOf(pane, 3)[@"detail"]);
  MVCheck(@"steps: one that may be left out says so", [itemOf(pane, 4)[@"title"] isEqual:MVFormat(@"%@ (optional)", @[MVWord(@"Find why")])], itemOf(pane, 4)[@"title"]);
  [hub showPath:@{@"serial": @"u", @"view": goal(1)}];
  MVCheck(@"steps: a state told ticks a step, and the next is now", [states(pane) isEqual:@"done now later done later later later"], states(pane));
  MVCheck(@"steps: a step done has no button left, but one done again by it", !MVFindControl(pane, @"pane:start") && MVFindControl(pane, @"step:record") && MVFindControl(pane, @"pane:record") && MVFindControl(pane, @"step:replay"), nil);
  [(NSButton *)MVFindControl(pane, @"step:record") performClick:nil];
  NSDictionary *did = asked();
  MVCheck(@"steps: a step's button asks for that step of that goal on that device", [did[@"do"] isEqual:@"step"] && [did[@"step"] isEqual:@"record"] && [did[@"path"] isEqual:@"reproduce_bug"] && [did[@"serial"] isEqual:@"u"], did.description);
  [gSent removeAllObjects];
  [(NSButton *)MVFindControl(pane, @"pane:record") performClick:nil];
  MVCheck(@"steps: the pane's button opens the pane, and asks the parent for nothing", asked().count == 0, asked().description);
  [(NSButton *)MVFindControl(pane, @"step:ci") performClick:nil];
  NSString *board = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  MVCheck(@"steps: Copy takes the command to the board, and says so to the parent", [board isEqual:@"appdyno test flows --retries 1 --fail-on-flaky"] && [asked()[@"step"] isEqual:@"ci"], board);
  NSMutableDictionary *under = [goal(1) mutableCopy];
  under[@"doing"] = @"keep";
  [hub showPath:@{@"serial": @"u", @"view": under}];
  NSButton *record = (NSButton *)MVFindControl(pane, @"step:record");
  MVCheck(@"steps: one under way says so, and no button asks for another meanwhile", [itemOf(pane, 1)[@"detail"] hasPrefix:MVWord(@"Under way…")] && !record.enabled, itemOf(pane, 1)[@"detail"]);
  [hub showPath:@{@"serial": @"u", @"view": goal(1)}];
  [(NSButton *)MVFindControl(pane, @"step:bundle") performClick:nil];
  NSMutableDictionary *writing = [goal(1) mutableCopy];
  writing[@"doing"] = @"bundle";
  [hub showPath:@{@"serial": @"u", @"view": writing}];
  MVCheck(@"steps: the page is not opened while it is being written", ![MVLastOpened() hasSuffix:@"index.html"], MVLastOpened());
  [hub showPath:@{@"serial": @"u", @"view": goal(4)}];
  MVCheck(@"steps: Review and Share opens the folder's page once it is written", [MVLastOpened() isEqual:@"/x/appdyno-repro/1/index.html"], MVLastOpened());
  [hub showPath:@{@"serial": @"u", @"view": goal(1)}];
  [hub showPath:@{@"serial": @"v", @"view": goal(3)}];
  MVCheck(@"steps: a goal told of another device leaves these as they are", [states(pane) isEqual:@"done now later done later later later"], states(pane));
  MVRoomView *room = (MVRoomView *)hub.room;
  [gSent removeAllObjects];
  room.tookBar(@"v", NO);
  MVCheck(@"hub: a stream alone of a device left already takes the bar, not the choice: that device chosen again is told", [hub.chosen isEqual:@"u"] && asked().count == 0, hub.chosen);
  [hub pairWith:@{@"id": @"v"}];
  [gSent removeAllObjects];
  room.tookBar(@"v", YES);
  MVCheck(@"steps: the other of two taking the bar asks for its goal, and the first one's steps go", [asked()[@"do"] isEqual:@"state"] && [asked()[@"serial"] isEqual:@"v"] && room.path == nil, asked().description);
  [hub showPath:@{@"serial": @"v", @"view": goal(3)}];
  MVCheck(@"steps: and its own stand there", room.path == pane && [states(pane) isEqual:@"done done done done later now later"], states(pane));
  [(NSButton *)MVFindControl(pane, @"closeGoal") performClick:nil];
  MVCheck(@"steps: Close Goal asks for it, on the device it stands beside", [asked()[@"do"] isEqual:@"close"] && [asked()[@"serial"] isEqual:@"v"], asked().description);
  [hub showPath:@{@"serial": @"v"}];
  MVCheck(@"steps: a device with no goal has no steps beside it", ((MVRoomView *)hub.room).path == nil, nil);
  MVChooseHubRowForSetUp(hub, @"Tests");
  MVPump(0.2);
  [hub showPath:@{@"serial": @"u", @"view": goal(2)}];
  MVCheck(@"steps: a goal told of while a place stands takes no one from it", [hub.placeShown isKindOfClass:MVTestsPane.class], nil);
  checkFits(340, @"a goal's steps", ^NSView * {
    MVPathPane *fresh = [MVPathPane new];
    [fresh show:goal(1) serial:@"u"];
    return fresh;
  });
}

void MVCheckPaths(void) {
  MVCheckPathFed();
  MVPlaceBehind(YES);
  gSent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [gSent addObject:message];
  });
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[@{@"id": @"u", @"serial": @"u", @"kind": @"simulator", @"state": @"running", @"name": @"A Simulator"}, @{@"id": @"v", @"serial": @"v", @"kind": @"simulator", @"state": @"running", @"name": @"Another Simulator"}]}];
  MVPump(0.2);
  MVCheck(@"goals: a device chosen has no steps beside it until the parent tells of its goal", [hub.chosen isEqual:@"u"] && ((MVRoomView *)hub.room).path == nil, hub.chosen);
  checkPlace(hub);
  checkSteps(hub);
  MVTapEmits(nil);
}
