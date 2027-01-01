// The pages behind Tests' first one: Run My Tests with the pool, and Did the App Get Slower? with what two builds came
// to. What each shows, asks and says why it waits, the ways back, and that each stands as it was left.
#import "HubParts.h"
#import "RowButton.h"
#import "SelfTest.h"
#import "SelfTestTestsPage.h"
#import "ToolRows.h"
#import "Words.h"

static NSButton *control(MVHub *hub, NSString *name) {
  return MVFindControl(hub.testsPane, name);
}

static NSString *foundAs(MVHub *hub, NSString *name) {
  return MVFoundAs(control(hub, name), hub.room.window.contentView);
}

static void settle(void) {
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  MVPump(0.05);
}

/// A row of the first page pressed, and its page stood.
static void openRow(MVHub *hub, NSString *row) {
  MVPressTests(hub, row);
  settle();
}

static BOOL key(MVHub *hub, NSString *character, NSEventModifierFlags held) {
  NSWindow *window = hub.room.window;
  NSEvent *event = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:held timestamp:0 windowNumber:window.windowNumber context:nil characters:character charactersIgnoringModifiers:character isARepeat:NO keyCode:0];
  BOOL took = [window performKeyEquivalent:event];
  MVPump(0.05);
  return took;
}

static void checkBack(MVHub *hub) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray<NSString *> *one in @[@[@"testsRun", @"run", @"Run My Tests"], @[@"testsSlower", @"slower", @"Did the App Get Slower?"]]) {
    for (NSString *way in @[@"button", @"Esc", @"⌘["]) {
      openRow(hub, one[0]);
      BOOL there = [hub.testsPane.page isEqual:one[1]] && [MVTestsWords(hub) containsString:MVWord(one[2])] && [MVLastAnnounced() isEqual:MVWord(one[2])];
      if ([way isEqual:@"button"]) MVPressTests(hub, @"testsBack");
      else if ([way isEqual:@"Esc"]) key(hub, @"\e", 0);
      else key(hub, @"[", NSEventModifierFlagCommand);
      if (!there || ![hub.testsPane.page isEqual:@"front"] || ![foundAs(hub, @"testsRun") isEqual:@"stands"]) [wrong addObject:[NSString stringWithFormat:@"%@ by %@: there %d, then %@", one[1], way, there, hub.testsPane.page]];
    }
  }
  MVCheck(@"tests: each page behind the first is said as it comes, and left by its button, Esc and ⌘[", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  MVCheck(@"tests: on the first page neither key is taken", !key(hub, @"[", NSEventModifierFlagCommand) && [hub.testsPane.page isEqual:@"front"], hub.testsPane.page);
}

static void results(MVHub *hub, NSDictionary *more) {
  NSMutableDictionary *all = [@{@"rows": @[]} mutableCopy];
  [all addEntriesFromDictionary:more];
  [hub showClients:@{@"results": all}];
  MVPump(0.05);
}

/// These words stand in sight on one line, in all the room they take: a label with no room for its words holds them still.
static BOOL onOneLine(NSView *view, NSString *words) {
  NSTextField *field = [view isKindOfClass:NSTextField.class] ? (NSTextField *)view : nil;
  if ([field.stringValue isEqual:words] && !field.hiddenOrHasHiddenAncestor) return NSWidth(field.frame) >= [words sizeWithAttributes:@{NSFontAttributeName: field.font}].width && NSHeight(field.frame) < 2 * field.font.pointSize;
  for (NSView *sub in view.subviews)
    if (onOneLine(sub, words)) return YES;
  return NO;
}

/// With nothing to run there is one thing to do, and with a folder of flows, Run.
static void checkRun(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  [tests chooseApp:@"com.acme.shop" folder:@""];
  openRow(hub, @"testsRun");
  NSString *words = MVTestsWords(hub);
  MVCheck(@"tests: with no folder, Run My Tests says there is none yet and offers to record one", [words containsString:MVWord(@"No tests yet")] && [words containsString:MVWord(@"Record one on the device, or choose a folder of .flow files.")] && [foundAs(hub, @"testsRecord") isEqual:@"stands"] && [foundAs(hub, @"run:flows") isEqual:@"hidden"], words);
  MVCheck(@"tests: it says which device its tests run on", [words containsString:MVWord(@"Runs on the device chosen here.")], words);
  [heard forget];
  [tests chooseApp:@"com.acme.shop" folder:@"/flows"];
  BOOL asked = [[heard asked:@"results"][@"folder"] isEqual:@"/flows"];
  results(hub, @{@"flows": @{@"folder": @"/flows", @"count": @0}});
  BOOL none = [MVTestsWords(hub) containsString:MVWord(@"This folder has no .flow file. Record a test, or choose another folder.")] && [foundAs(hub, @"run:flows") isEqual:@"hidden"];
  results(hub, @{@"flows": @{@"folder": @"/flows", @"count": @6}});
  MVAccentButton *run = (MVAccentButton *)control(hub, @"run:flows");
  MVCheck(@"tests: a folder's flows are counted, one with none is said so, and with some Run is the page's one filled button", asked && none && [foundAs(hub, @"run:flows") isEqual:@"stands"] && [foundAs(hub, @"testsRecord") isEqual:@"hidden"] && !run.quiet && [MVTestsWords(hub) containsString:MVWord(@"Each test runs in turn.")] && ![MVTestsWords(hub) containsString:MVWord(@"Runs on the devices you pick, side by side.")], [NSString stringWithFormat:@"asked %d, none %d, %@", asked, none, foundAs(hub, @"run:flows")]);
  [heard forget];
  MVPressTests(hub, @"run:flows");
  NSDictionary *ask = [heard asked:@"run"];
  MVCheck(@"tests: Run runs the folder on the device chosen", [ask[@"name"] isEqual:@"flows"] && [ask[@"folder"] isEqual:@"/flows"] && [ask[@"device"] isEqual:@"SIM-A"], ask.description);
  [hub showClients:@{@"run": @{@"name": @"flows", @"started": @YES, @"command": @"appdyno test /flows --device SIM-A"}}];
  MVPump(0.05);
  BOOL drawn = onOneLine(tests, MVWord(@"Running…"));
  MVPressTests(hub, @"testsBack");
  BOOL goesOn = [MVTestsWords(hub) containsString:MVWord(@"Running…")];
  openRow(hub, @"testsRun");
  BOOL stops = [control(hub, @"run:flows").title isEqual:MVWord(@"Stop")] && run.quiet;
  [heard forget];
  MVPressTests(hub, @"run:flows");
  stops = stops && [[heard asked:@"run"][@"stop"] boolValue];
  MVCheck(@"tests: a run under way is said on the first page, and its button stops it", goesOn && stops, heard.asks.description);
  [heard forget];
  [hub showClients:@{@"run": @{@"name": @"flows", @"code": @1, @"file": @"/x/run/index.html", @"count": @{@"passed": @3, @"failed": @1, @"all": @4}}}];
  MVPump(0.05);
  NSString *ended = MVFormat(@"%@ of %@ flows passed.", @[@"3", @"4"]);
  MVCheck(@"tests: what a run is at, and what it came to, are drawn whole on one line", drawn && onOneLine(tests, ended), [NSString stringWithFormat:@"under way %d, ended %d", drawn, onOneLine(tests, ended)]);
  MVCheck(@"tests: a run that ends says how it came out under what it runs, which stays, on what, and its row is asked for", [MVTestsWords(hub) containsString:MVFormat(@"%@ of %@ flows passed.", @[@"3", @"4"])] && [MVTestsWords(hub) containsString:MVWord(@"Each test runs in turn.")] && [foundAs(hub, @"open:flows") isEqual:@"stands"] && [heard asked:@"results"] && !run.quiet, MVTestsWords(hub));
  [hub pokeClick:@"chooseFolder"];
  MVCheck(@"tests: Choose… asks for a folder in a panel", [MVLastOpened() isEqual:@"folder panel"], MVLastOpened());
  [tests fillDevice:nil];
  NSButton *waits = control(hub, @"run:flows");
  MVCheck(@"tests: with no device Run waits, and says for what", !waits.enabled && [waits.toolTip isEqual:MVWord(@"Needs a device")] && [MVTestsWords(hub) containsString:MVWord(@"Choose the device and the app to work on.")], waits.toolTip);
  [tests fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"shutdown")];
  MVCheck(@"tests: with a device that is off Run waits too, and says for what", !waits.enabled && [waits.toolTip isEqual:MVWord(@"Needs a running device")] && [MVTestsWords(hub) containsString:MVFormat(@"%@ is not running. Start it from the sidebar.", @[@"iPhone 17"])], waits.toolTip);
  [tests fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
}

static NSDictionary *pool(NSArray *devices, NSArray *waiting) {
  return @{@"devices": devices,
           @"waiting": waiting,
           @"bases": @[]};
}

/// The pool is a fold that says how many devices are ready, and is open by itself only while a run waits for one.
static void checkPoolFold(MVHub *hub) {
  MVRowButton *fold = (MVRowButton *)control(hub, @"testsPool");
  NSDictionary *held = @{@"pid": @1,
                         @"tool": @"appdyno test",
                         @"since": @"10:02"};
  NSDictionary * (^device)(NSString *, BOOL) = ^NSDictionary *(NSString *name, BOOL isHeld) {
    NSMutableDictionary *one = [@{@"serial": name, @"name": name, @"platform": @"ios", @"state": @"running"} mutableCopy];
    if (isHeld) one[@"heldBy"] = held;
    return one;
  };
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  void (^tell)(NSArray *, NSArray *) = ^(NSArray *devices, NSArray *waiting) {
    [hub showClients:@{@"pool": pool(devices, waiting)}];
    MVPump(0.05);
    [said addObject:[NSString stringWithFormat:@"%@%@", fold.tells, fold.open ? @", open" : @""]];
  };
  NSArray *line = @[@{@"for": @"pool:ios",
                      @"pid": @2,
                      @"tool": @"appdyno test",
                      @"since": @"10:05"}];
  BOOL unread = !fold.tells.length;
  tell(@[], @[]);
  tell(@[device(@"P1", NO)], @[]);
  tell(@[device(@"P1", YES), device(@"P2", NO), device(@"P3", NO)], @[]);
  tell(@[device(@"P1", YES)], line);
  tell(@[device(@"P1", NO)], @[]);
  // put away by the person while a run waits, it stays so; opened by them, it stays open once none waits
  tell(@[device(@"P1", YES)], line);
  MVPressTests(hub, @"testsPool");
  tell(@[device(@"P1", YES)], line);
  MVPressTests(hub, @"testsPool");
  tell(@[device(@"P1", NO)], @[]);
  MVPressTests(hub, @"testsPool");
  NSString *open = MVWord(@"All in use"), *one = MVWord(@"1 ready");
  NSArray *want = @[MVWord(@"None yet"), one, MVFormat(@"%@ ready", @[@"2"]), [open stringByAppendingString:@", open"], one, [open stringByAppendingString:@", open"], open, [one stringByAppendingString:@", open"]];
  MVCheck(@"tests: the pool's fold says how many devices are ready, opens by itself while a run waits for one, and is the person's once they press it", unread && [said isEqual:want], [said componentsJoinedByString:@" / "]);
}

/// The pool stands where several devices are what a run is for, and is told only while it does.
static void checkSeveral(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  BOOL (^told)(BOOL) = ^BOOL(BOOL on) {
    NSDictionary *ask = [heard asked:@"pool"];
    return ask && [ask[@"watch"] boolValue] == on;
  };
  NSString *hidden = foundAs(hub, @"testsPool");
  [heard forget];
  MVPressTests(hub, @"on:several");
  NSString *words = MVTestsWords(hub);
  MVCheck(@"tests: on several devices one row runs them, in the card that says what and where, and the pool is a closed fold", [foundAs(hub, @"run:lanes") isEqual:@"stands"] && !((MVAccentButton *)control(hub, @"run:lanes")).quiet && [words containsString:MVWord(@"The tests are shared out. One page opens at the end.")] && ![words containsString:MVWord(@"Run on Several Devices")] && ![words containsString:MVWord(@"Each test runs in turn.")] && [foundAs(hub, @"testsPool") isEqual:@"stands"] && [foundAs(hub, @"run:pool-up") isEqual:@"hidden"], words);
  checkPoolFold(hub);
  MVPressTests(hub, @"testsPool");
  NSString *what = MVWord(@"Appdyno's own simulators and emulators, copies made to run tests side by side. Your devices stay as they are.");
  NSMutableArray<NSString *> *away = [NSMutableArray array];
  for (NSString *name in @[@"run:lanes", @"run:pool-up", @"run:pool-down", @"run:pool-remove"])
    if (![@[@"stands", @"waits"] containsObject:foundAs(hub, name)]) [away addObject:name];
  MVCheck(@"tests: Several Devices has the run in lanes and the pool, says what the pool is, and hides Run", [hidden isEqual:@"hidden"] && !away.count && [MVTestsWords(hub) containsString:what] && [foundAs(hub, @"run:flows") isEqual:@"hidden"], [away componentsJoinedByString:@", "]);
  BOOL watched = told(YES);
  [heard forget];
  MVPressTests(hub, @"testsBack");
  BOOL let = told(NO);
  [heard forget];
  openRow(hub, @"testsRun");
  BOOL again = told(YES) && [foundAs(hub, @"run:lanes") isEqual:@"stands"];
  [heard forget];
  [hub goTo:@"Help"];
  // at once, not as the page is taken out a pass or two later
  BOOL left = told(NO);
  settle();
  [heard forget];
  [hub goTo:@"Tests"];
  settle();
  MVCheck(@"tests: the pool is told only while it shows, and the page stands as it was left", watched && let && again && left && told(YES) && [hub.testsPane.page isEqual:@"run"], [NSString stringWithFormat:@"%d %d %d %d %@", watched, let, again, left, heard.asks]);
  [heard forget];
  [hub showClients:@{@"run": @{@"name": @"pool-down", @"started": @YES, @"command": @"appdyno pool down"}}];
  [hub showClients:@{@"run": @{@"name": @"pool-down", @"code": @0}}];
  MVCheck(@"tests: a command of the pool ended has the pool read again", told(YES), heard.asks.description);
  [tests chooseApp:@"com.acme.shop" folder:@""];
  MVPump(0.05);
  MVCheck(@"tests: with no folder several devices have nothing to run either, and a first test is offered", [foundAs(hub, @"run:lanes") isEqual:@"hidden"] && [foundAs(hub, @"testsRecord") isEqual:@"stands"] && [MVTestsWords(hub) containsString:MVWord(@"No tests yet")], MVTestsWords(hub));
  [tests chooseApp:@"com.acme.shop" folder:@"/flows"];
  MVPressTests(hub, @"on:one");
}

/// A flow made a regression test: in a fold, its goal dim till its flow is chosen.
static void checkRegression(MVHub *hub, MVTestsHeard *heard) {
  NSString *name = @"goal:make_regression_test", *folded = foundAs(hub, name);
  MVPressTests(hub, @"testsRegression");
  NSButton *make = control(hub, name);
  BOOL waits = !make.enabled && [make.toolTip isEqual:MVWord(@"Needs a flow")] && [MVTestsWords(hub) containsString:MVWord(@"No flow chosen")];
  MVPressTests(hub, @"flow:make_regression_test");
  BOOL panel = [MVLastOpened() isEqual:@"flow panel"];
  [hub.testsPane chooseFlow:@"/flows/pay.flow" for:@"make_regression_test"];
  [heard forget];
  MVPressTests(hub, name);
  NSDictionary *ask = heard.goals.lastObject;
  MVCheck(@"tests: a flow is made a regression test from a fold, once the flow is chosen", [folded isEqual:@"hidden"] && waits && panel && [ask[@"path"] isEqual:@"make_regression_test"] && [ask[@"flow"] isEqual:@"/flows/pay.flow"], [NSString stringWithFormat:@"%@, waits %d, panel %d, %@", folded, waits, panel, ask]);
  [hub showPath:@{@"serial": @"SIM-A", @"other": @"reproduce_bug"}];
  MVPump(0.05);
  MVCheck(@"tests: another goal open there is said in the fold, with the way to close it", [foundAs(hub, @"reopen:make_regression_test") isEqual:@"stands"], MVTestsWords(hub));
  [heard forget];
  MVPressTests(hub, @"reopen:make_regression_test");
  MVCheck(@"tests: which closes that one and opens this one with its flow", [[heard.goals valueForKey:@"do"] isEqual:@[@"close", @"open"]] && [heard.goals.lastObject[@"flow"] isEqual:@"/flows/pay.flow"], heard.sent.description);
  // put away again, for a goal in it to be led to all the same
  MVPressTests(hub, @"testsRegression");
}

static void checkSlower(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  [tests goBack];
  results(hub, @{});
  openRow(hub, @"testsSlower");
  NSString *name = @"goal:check_slowdown";
  BOOL away = [foundAs(hub, name) isEqual:@"hidden"];
  MVPressTests(hub, @"testsByHand");
  NSString *words = MVTestsWords(hub);
  MVAccentButton *begin = (MVAccentButton *)control(hub, name);
  MVCheck(@"tests: what it does is said, with the steps for who installs by themselves in a fold", away && [words containsString:MVWord(@"Measures two builds the same way and says the difference.")] && [words containsString:MVWord(@"Measure the old build")] && [begin.title isEqual:MVWord(@"Measure Launch Time")] && !MVViewNamed(hub.testsPane, @"testsAnswer"), words);
  MVCheck(@"tests: comparing two builds in one go is its one filled button", begin.quiet && !((MVAccentButton *)control(hub, @"testsCompare")).quiet, nil);
  [heard forget];
  MVPressTests(hub, @"measure:scroll");
  BOOL scroll = [begin.title isEqual:MVWord(@"Measure Scrolling")] && [[heard asked:@"results"][@"by"] isEqual:@"scroll"] && [foundAs(hub, @"flow:check_slowdown") isEqual:@"hidden"];
  MVPressTests(hub, @"measure:flow");
  // a flow is chosen in a panel: the choice stands where it stood until one is
  BOOL stays = [begin.title isEqual:MVWord(@"Measure Scrolling")] && [MVLastOpened() isEqual:@"flow panel"];
  [tests chooseFlow:@"/flows/pay.flow" for:@"check_slowdown"];
  BOOL flow = [begin.title isEqual:MVWord(@"Measure the Flow")] && [foundAs(hub, @"flow:check_slowdown") isEqual:@"stands"] && [MVTestsWords(hub) containsString:@"/flows/pay.flow"];
  MVCheck(@"tests: a comparison goes by a launch, a scroll or a flow, and its button says which", scroll && stays && flow, [NSString stringWithFormat:@"%d %d %d %@", scroll, stays, flow, begin.title]);
  [heard forget];
  MVPressTests(hub, name);
  NSDictionary *ask = heard.goals.lastObject;
  MVCheck(@"tests: it begins the comparison by what is chosen", [ask[@"do"] isEqual:@"begin"] && !ask[@"step"] && [ask[@"path"] isEqual:@"check_slowdown"] && [ask[@"measure"] isEqual:@"/flows/pay.flow"] && [ask[@"app"] isEqual:@"com.acme.shop"], ask.description);
  // the parent never answers this one: another device's word is none of it, and a note ends its wait
  [hub sayNote:@"The device did not come up here."];
  MVPressTests(hub, @"measure:launch");
}

void MVTellComparison(MVHub *hub, NSArray<NSString *> *done, NSDictionary *more) {
  NSMutableArray *steps = [NSMutableArray array];
  for (NSString *step in @[@"what", @"before", @"measure-before", @"install", @"measure-after", @"verdict"])
    [steps addObject:@{@"id": step,
                       @"title": step,
                       @"why": @"",
                       @"doneWhen": @"",
                       @"person": @NO,
                       @"optional": @NO,
                       @"done": @([done containsObject:step])}];
  NSMutableDictionary *view = [@{@"path": @"check_slowdown", @"title": @"Did the App Get Slower?", @"dir": @"/x", @"began": @"2026-12-31T10:00:00.000Z", @"app": @"com.acme.shop", @"measure": @"launch", @"steps": steps} mutableCopy];
  [view addEntriesFromDictionary:more];
  [hub showPath:@{@"serial": @"SIM-A", @"view": view}];
  MVPump(0.05);
}

/// How each step stands on the page, by one letter each: done, now, later or under way.
static NSString *standing(MVHub *hub) {
  NSMutableString *all = [NSMutableString string];
  for (NSDictionary *item in hub.testsPane.comparing) [all appendString:[item[@"state"] substringToIndex:1]];
  return all;
}

/// The measures of two builds, made from the page and followed on it.
static void checkMeasuring(MVHub *hub, MVTestsHeard *heard) {
  NSString *name = @"goal:check_slowdown";
  results(hub, @{});
  MVAccentButton *act = (MVAccentButton *)control(hub, name);
  MVCheck(@"tests: before the first press it says that measures restart the app", [MVTestsWords(hub) containsString:MVWord(@"Measures restart the app.")] && [standing(hub) isEqual:@"nlll"], standing(hub));
  [heard forget];
  MVPressTests(hub, name);
  BOOL one = [heard.goals.lastObject[@"do"] isEqual:@"begin"] && [heard.goals.lastObject[@"measure"] isEqual:@"launch"];
  MVPressTests(hub, name);
  MVCheck(@"tests: the press is answered at once by the step's wheel, and a second one asks nothing", one && heard.goals.count == 1 && !act.enabled && [standing(hub) isEqual:@"rlll"], [NSString stringWithFormat:@"%@ %@", standing(hub), heard.goals]);
  MVTellComparison(hub, @[@"what", @"before"], @{@"doing": @"measure-before",
                                                 @"run": @{@"at": @2, @"of": @3}});
  MVCheck(@"tests: a measure under way says which run it is at, and the page stays", [MVTestsWords(hub) containsString:MVFormat(@"Run %@ of %@", @[@"2", @"3"])] && [standing(hub) isEqual:@"rlll"] && !act.enabled && hub.placeShown == hub.testsPane, [NSString stringWithFormat:@"%@ %@", standing(hub), MVTestsWords(hub)]);
  [heard forget];
  MVTellComparison(hub, @[@"what", @"before", @"measure-before"], @{});
  BOOL waits = [standing(hub) isEqual:@"dnll"] && [act.title isEqual:MVWord(@"Measure the New Build")] && !act.enabled && [act.toolTip isEqual:MVWord(@"Install the new build first")];
  MVCheck(@"tests: with the old build measured the next button waits for the new one, and what was measured is read again", waits && [heard asked:@"results"], [NSString stringWithFormat:@"%@ %@ %@", standing(hub), act.title, act.toolTip]);
  MVTellComparison(hub, @[@"what", @"before", @"measure-before", @"install"], @{});
  BOOL ready = act.enabled && [standing(hub) isEqual:@"ddnl"];
  [heard forget];
  MVPressTests(hub, name);
  NSDictionary *ask = heard.goals.lastObject;
  MVCheck(@"tests: the new build noticed, the button measures it, and the comparison goes on from there", ready && [ask[@"do"] isEqual:@"begin"] && [ask[@"step"] isEqual:@"measure-after"] && [standing(hub) isEqual:@"ddrl"], [NSString stringWithFormat:@"%d %@ %@", ready, standing(hub), ask]);
  MVTellComparison(hub, @[@"what", @"before", @"measure-before", @"install"], @{@"failed": @{@"step": @"measure-after", @"said": @"This Mac was too busy for a fair measure. Measure again when it is quiet."}});
  MVCheck(@"tests: a measure that failed says why under its step, and can be pressed again", [MVTestsWords(hub) containsString:MVWord(@"This Mac was too busy for a fair measure. Measure again when it is quiet.")] && act.enabled && [standing(hub) isEqual:@"ddfl"], [NSString stringWithFormat:@"%@ %@", standing(hub), MVTestsWords(hub)]);
  MVTellComparison(hub, @[@"what", @"before", @"measure-before", @"install", @"measure-after"], @{@"doing": @"verdict"});
  BOOL last = [standing(hub) isEqual:@"dddr"];
  MVTellComparison(hub, @[@"what", @"before", @"measure-before", @"install", @"measure-after", @"verdict"], @{});
  MVCheck(@"tests: the result is a step of its own", last && [standing(hub) isEqual:@"dddd"], standing(hub));
}

static NSDictionary *compared(NSString *verdict, NSDictionary *more) {
  NSMutableDictionary *all = [@{@"app": @"com.acme.shop",
                                @"measure": @"launch",
                                @"stands": @"compared",
                                @"verdict": verdict,
                                @"before": @812,
                                @"now": @958,
                                @"unit": @"ms",
                                @"builds": @{@"before": @{@"version": @"1.4.2 (318)", @"runs": @3}, @"now": @{@"version": @"1.5 (320)", @"runs": @3}},
                                @"at": @((NSDate.date.timeIntervalSince1970 - 3700) * 1000)} mutableCopy];
  [all addEntriesFromDictionary:more];
  return @{@"compared": all};
}

/// What two builds came to is said before the steps, by the numbers the parent gave, and no other.
static void checkAnswer(MVHub *hub, MVTestsHeard *heard) {
  results(hub, @{@"compared": @{@"app": @"com.acme.shop", @"measure": @"launch", @"stands": @"measured", @"builds": @{@"before": @{@"runs": @3}}, @"at": @0}});
  MVCheck(@"tests: with the old build alone measured there is no answer yet", !MVViewNamed(hub.testsPane, @"testsAnswer"), MVTestsWords(hub));
  results(hub, compared(@"slower", @{@"percent": @18}));
  NSString *words = MVTestsWords(hub);
  MVAccentButton *why = (MVAccentButton *)control(hub, @"testsWhy"), *begin = (MVAccentButton *)control(hub, @"goal:check_slowdown");
  NSUInteger answer = [words rangeOfString:MVFormat(@"Launch got %@% slower", @[@"18"])].location, steps = [words rangeOfString:MVWord(@"Compare Another Build")].location;
  MVCheck(@"tests: a slower build is said first, with both builds by name, their numbers and how many runs they are of", answer != NSNotFound && steps != NSNotFound && answer < steps && [words containsString:@"812 ms"] && [words containsString:@"958 ms"] && [words containsString:@"Old build 1.4.2 (318)"] && [words containsString:@"New build 1.5 (320)"] && [words containsString:@"3 runs each. Measured 1 hour ago."], words);
  MVCheck(@"tests: finding why is then the one filled button", why && !why.quiet && begin.quiet && ((MVAccentButton *)control(hub, @"testsMeasureAgain")).quiet, nil);
  [heard forget];
  MVPressTests(hub, @"testsWhy");
  settle();
  NSDictionary *run = [heard asked:@"run"];
  NSView *row = [hub.testsPane.toolRows rowNamed:@"why"].view;
  BOOL seen = NSContainsRect(row.enclosingScrollView.documentVisibleRect, [row convertRect:row.bounds toView:row.enclosingScrollView.documentView]);
  MVCheck(@"tests: Find Why runs the command that finds a cause, by its own row in sight", [run[@"name"] isEqual:@"why"] && [run[@"app"] isEqual:@"com.acme.shop"] && [run[@"device"] isEqual:@"SIM-A"] && seen, [NSString stringWithFormat:@"%@, in sight %d", run, seen]);
  // a run under way tells the page often: the button pressed is still the one there, or the keyboard loses its place
  [hub showClients:@{@"run": @{@"name": @"why", @"started": @YES, @"command": @"appdyno perf why"}}];
  MVCheck(@"tests: the answer's buttons stand as a run is told", control(hub, @"testsWhy") == why, nil);
  [hub showClients:@{@"run": @{@"name": @"why", @"code": @0}}];
  [heard forget];
  MVPressTests(hub, @"testsMeasureAgain");
  NSDictionary *more = heard.goals.lastObject;
  BOOL begun = [more[@"do"] isEqual:@"begin"] && [more[@"step"] isEqual:@"measure-after"] && hub.placeShown == hub.testsPane;
  NSArray *all = @[@"what", @"before", @"measure-before", @"install", @"measure-after", @"verdict"];
  MVTellComparison(hub, all, @{@"doing": @"measure-after"});
  MVCheck(@"tests: Measure Again measures the new build there and then, with its step's wheel in the answer's place", begun && [standing(hub) isEqual:@"ddrl"] && !MVViewNamed(hub.testsPane, @"testsAnswer"), [NSString stringWithFormat:@"%@ %@", more, standing(hub)]);
  MVTellComparison(hub, all, @{});
  results(hub, compared(@"slower", @{@"percent": @18}));
  MVCheck(@"tests: then the new answer stands, over the steps of another comparison", MVViewNamed(hub.testsPane, @"testsAnswer") && [standing(hub) isEqual:@"nlll"] && [begin.title isEqual:MVWord(@"Measure Launch Time")] && begin.quiet, standing(hub));
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSDictionary *reasons = @{@"few": @"There are too few measures to decide. Measure the new build again.", @"busy": @"This Mac was too busy for a fair measure. Measure again when it is quiet.", @"varies": @"The measures vary too much. Measure the new build again.", @"unlike": @"The two builds were not measured the same way, so they cannot be compared.", @"steps": @"The flow's steps changed after the old build was measured."};
  for (NSString *reason in reasons) {
    results(hub, compared(@"undecided", @{@"why": reason}));
    NSString *says = MVTestsWords(hub);
    if (![says containsString:MVWord(@"Could not tell")] || ![says containsString:MVWord(reasons[reason])] || control(hub, @"testsWhy") || ((MVAccentButton *)control(hub, @"testsMeasureAgain")).quiet) [wrong addObject:reason];
  }
  MVCheck(@"tests: what could not be told is said so, with its reason, and only measuring again is offered", !wrong.count, [wrong componentsJoinedByString:@", "]);
  NSMutableDictionary *bare = [compared(@"undecided", @{@"why": @"few"})[@"compared"] mutableCopy];
  [bare removeObjectsForKeys:@[@"before", @"now", @"builds"]];
  results(hub, @{@"compared": bare});
  // the answer alone: the rows under it name the builds of the next comparison
  NSString *said = [MVTestsWords(hub) componentsSeparatedByString:MVWord(@"Compare Another Build")].firstObject;
  MVCheck(@"tests: a number the parent did not give is not made up", ![said containsString:MVWord(@"Old build")] && [said containsString:MVWord(@"Could not tell")], said);
}

/// Every other measure is in the fold, each with what it waits for.
static void checkOthers(MVHub *hub, MVTestsHeard *heard) {
  NSMutableArray<NSString *> *away = [NSMutableArray array];
  for (NSString *name in @[@"survey", @"measure", @"baseline", @"compare", @"why", @"timeline", @"flight", @"dashboard"])
    if (![foundAs(hub, [@"run:" stringByAppendingString:name]) isEqual:@"stands"]) [away addObject:name];
  MVCheck(@"tests: every other measure is in the fold", !away.count, [away componentsJoinedByString:@", "]);
  [hub.testsPane chooseApp:@"" folder:@"/flows"];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *name in @[@"survey", @"measure", @"baseline", @"compare", @"why", @"timeline", @"flight"]) {
    NSButton *button = control(hub, [@"run:" stringByAppendingString:name]);
    if (button.enabled || ![button.toolTip isEqual:MVWord(@"Needs an app")]) [wrong addObject:name];
  }
  MVCheck(@"tests: with no app each waits and says so, and the dashboard of them all does not", !wrong.count && control(hub, @"run:dashboard").enabled, [wrong componentsJoinedByString:@", "]);
  [hub.testsPane chooseApp:@"com.acme.shop" folder:@"/flows"];
  [heard forget];
  MVPressTests(hub, @"run:timeline");
  BOOL kept = [hub.chosen isEqual:@"SIM-A"] && [[heard asked:@"run"][@"seconds"] isEqual:@"30"];
  [heard forget];
  MVPressTests(hub, @"run:measure");
  MVCheck(@"tests: the device stays behind the page as a measure runs, but for a person's own tests, which it is let go for first", kept && !hub.chosen && [[heard asked:@"run"][@"device"] isEqual:@"SIM-A"] && [hub.testsPane.page isEqual:@"slower"], [NSString stringWithFormat:@"kept %d, now %@, %@", kept, hub.chosen, heard.asks]);
}

static NSView *filled(NSString *page) {
  MVTestsPane *pane = [MVTestsPane new];
  pane.devices = @[MVTestsDevice(@"SIM-A", @"iPhone 17 Pro Max (iOS 27.2)", @"running")];
  [pane fillDevice:pane.devices.firstObject];
  [pane chooseApp:@"com.acme.shop" folder:@"/Users/person/Projects/shop/flows"];
  [pane openPage:page];
  for (NSString *name in @[@"testsRegression", @"testsByHand", @"testsMeasures"]) [MVFindControl(pane, name) performClick:nil];
  if ([page isEqual:@"run"]) [(MVSegments *)MVViewNamed(pane, @"on:several") accessibilityPerformPress];
  NSMutableDictionary *all = [compared(@"undecided", @{@"why": @"busy"}) mutableCopy];
  all[@"rows"] = @[];
  all[@"flows"] = @{@"count": @6};
  [pane showResults:all];
  return pane;
}

void MVCheckTestsBehind(void) {
  MVTestsHeard *heard = MVHearTests();
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"running"), MVTestsDevice(@"SIM-B", @"iPad Air", @"running")]}];
  MVOpenTests(hub);
  [hub placeChose:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  checkBack(hub);
  checkRun(hub, heard);
  checkSeveral(hub, heard);
  checkRegression(hub, heard);
  checkSlower(hub, heard);
  checkMeasuring(hub, heard);
  checkAnswer(hub, heard);
  checkOthers(hub, heard);
  for (NSString *page in @[@"run", @"slower"]) MVCheckTestsFits([page stringByAppendingString:@"'s page"], ^NSView * {
    return filled(page);
  });
  MVTapEmits(nil);
  MVTapAsks(nil);
}
