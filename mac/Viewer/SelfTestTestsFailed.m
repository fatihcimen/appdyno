// What Run My Tests says of a run that failed: each test that did, why and at which step, and the way to that step in the
// Flow pane of a device that runs.
#import "FlowPane.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestTestsPage.h"
#import "Words.h"

static NSButton *control(MVHub *hub, NSString *name) {
  return MVFindControl(hub.testsPane, name);
}

static NSString *foundAs(MVHub *hub, NSString *name) {
  return MVFoundAs(control(hub, name), hub.room.window.contentView);
}

static NSDictionary *failure(int at, NSString *name, NSArray *says, id step, NSString *device) {
  NSMutableDictionary *one = [@{@"run": @"r1",
                                @"case": @(at),
                                @"name": name,
                                @"says": says,
                                @"device": device} mutableCopy];
  if ([step isKindOfClass:NSNumber.class]) one[@"step"] = step;
  if ([step isEqual:@"setup"]) [one addEntriesFromDictionary:@{@"step": @2,
                                                               @"setup": @YES}];
  return one;
}

/// A run of `name` that began and ended with `failed` of its tests failed, those in `failures` said.
static void ends(MVHub *hub, NSString *name, int failed, NSArray *failures) {
  [hub showClients:@{@"run": @{@"name": name, @"started": @YES, @"command": @"appdyno test /flows"}}];
  MVPump(0.05);
  NSMutableDictionary *run = [@{@"name": name,
                                @"code": @(failed ? 1 : 0),
                                @"file": @"/x/a run/index.html",
                                @"count": @{@"passed": @3, @"failed": @(failed), @"all": @(3 + failed)}} mutableCopy];
  if (failures.count) run[@"failures"] = failures;
  [hub showClients:@{@"run": run}];
  MVPump(0.05);
}

static void checkLines(MVHub *hub) {
  NSArray *failures = @[failure(4, @"checkout", @[@"“%@” is not on the screen", @"Pay"], @4, @"SIM-A"), failure(5, @"login", @[@"“%@” did not show in %@ s", @"Welcome", @"4.5"], @"setup", @"SIM-A"), failure(9, @"cart", @[@"Not run"], nil, @"SIM-A")];
  ends(hub, @"flows", 5, failures);
  NSString *words = MVTestsWords(hub);
  NSArray *wanted = @[MVFormat(@"%@: %@, step %@", @[@"checkout", MVFormat(@"“%@” is not on the screen", @[@"Pay"]), @"4"]), MVFormat(@"%@: %@, setup step %@", @[@"login", MVFormat(@"“%@” did not show in %@ s", @[@"Welcome", @"4.5"]), @"2"]), [@"cart: " stringByAppendingString:MVWord(@"Not run")], MVFormat(@"and %@ more", @[@"2"])];
  NSMutableArray *missing = [NSMutableArray array];
  for (NSString *line in wanted)
    if (![words containsString:line]) [missing addObject:line];
  MVCheck(@"tests: a run that failed says each test under its count, why and at which step, and how many more", !missing.count, [missing componentsJoinedByString:@"; "]);
  MVCheck(@"tests: each that failed at a step has the way to it, and one that never ran has none", [foundAs(hub, @"step:flows:0") isEqual:@"stands"] && [foundAs(hub, @"step:flows:1") isEqual:@"stands"] && !control(hub, @"step:flows:2") && [control(hub, @"step:flows:0").title isEqual:MVWord(@"Show the Step")] && [control(hub, @"step:flows:0").accessibilityLabel containsString:@"checkout"], [NSString stringWithFormat:@"%@, %@", foundAs(hub, @"step:flows:0"), foundAs(hub, @"step:flows:1")]);
  MVCheck(@"tests: what opens a run's page says it is the report", [control(hub, @"open:flows").title isEqual:MVWord(@"Open the Report")] && [control(hub, @"open:lanes").title isEqual:MVWord(@"Open the Report")], control(hub, @"open:flows").title);
  MVTestTurkish(YES);
  NSString *waited = MVStepWords(@[@"“%@” did not show in %@ s", @"1.5 litre", @"4.5"]);
  MVTestTurkish(NO);
  MVCheck(@"tests: how long it waited is written as the Mac's language writes a number, and what it looked for as the app does", [waited isEqual:@"“1.5 litre” 4,5 sn içinde görünmedi"], waited);
  [hub showClients:@{@"run": @{@"name": @"flows", @"started": @YES, @"command": @"appdyno test /flows"}}];
  MVPump(0.05);
  BOOL gone = ![MVTestsWords(hub) containsString:wanted[0]] && !control(hub, @"step:flows:0");
  ends(hub, @"flows", 0, @[]);
  MVCheck(@"tests: they go as the tests run again, and a run that passed says none", gone && !control(hub, @"step:flows:0") && ![MVTestsWords(hub) containsString:MVFormat(@"and %@ more", @[@"2"])], MVTestsWords(hub));
}

/// The step asked of the parent, by the device's own window.
static NSDictionary *_Nullable stepAsked(MVTestsHeard *heard) {
  return [heard.sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'failedStep'"]].lastObject;
}

static void checkStep(MVHub *hub, MVTestsHeard *heard) {
  NSArray *failures = @[failure(4, @"checkout", @[@"Not on the screen"], @4, @"SIM-A"), failure(6, @"login", @[@"Not on the screen"], @2, @"SIM-GONE")];
  ends(hub, @"flows", 2, failures);
  // it ran on this one, and another is chosen meanwhile
  [hub.testsPane fillDevice:MVTestsDevice(@"SIM-B", @"iPad Air", @"running")];
  [heard forget];
  MVPressTests(hub, @"step:flows:0");
  BOOL waits = !stepAsked(heard) && !hub.placeShown && [hub.chosen isEqual:@"SIM-A"];
  MVStage *stage = MVStandTests(hub);
  MVWindow *window = [hub holder];
  NSDictionary *asked = stepAsked(heard);
  MVCheck(@"tests: Show the Step brings up the device the test ran on, and asks for the step in its Flow pane once it stands", waits && window && window.inspector.chosen == MVPaneFlow && [asked[@"op"] isEqual:@"control"] && [asked[@"folder"] isEqual:@"/x/a run"] && [asked[@"run"] isEqual:@"r1"] && [asked[@"case"] isEqual:@4], [NSString stringWithFormat:@"waits %d, pane %ld, %@", waits, (long)window.inspector.chosen, asked]);
  [window showFlow:@{@"on": @NO,
                     @"file": @"/x/flows/checkout.flow",
                     @"steps": @[@{@"says": @[@"Open the app"],
                                   @"ran": @"passed"},
                                 @{@"says": @[@"Tap “%@”", @"Pay"],
                                   @"ran": @"failed"}],
                     @"run": @{@"state": @"failed", @"why": @[@"Not on the screen"], @"at": @2}}];
  MVPump(0.05);
  MVCheck(@"tests: the pane then says the step failed, as after a replay", [window.inspector.flow.stateShown containsString:MVFormat(@"Replay failed at step %@", @[@"2"])], window.inspector.flow.stateShown);
  MVOpenTests(hub);
  [heard forget];
  // the device of the other is not here any more: the one chosen shows its step
  MVPressTests(hub, @"step:flows:1");
  MVCheck(@"tests: a test whose device is gone shows its step on the one chosen", !hub.placeShown && [stepAsked(heard)[@"case"] isEqual:@6], [NSString stringWithFormat:@"%@, %@", hub.chosen, stepAsked(heard)]);
  [stage handle:@"quit" message:@{}];
  MVPump(0.1);
  MVOpenTests(hub);
  [hub show:@{@"devices": @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"shutdown")]}];
  [hub.testsPane fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"shutdown")];
  NSButton *step = control(hub, @"step:flows:0");
  MVCheck(@"tests: with no device that runs a step waits, and says for what", step && !step.enabled && [step.toolTip isEqual:MVWord(@"Needs a running device")], step.toolTip);
}

void MVCheckTestsFailed(void) {
  MVTestsHeard *heard = MVHearTests();
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"running"), MVTestsDevice(@"SIM-B", @"iPad Air", @"running")]}];
  MVOpenTests(hub);
  [hub placeChose:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  [hub.testsPane chooseApp:@"com.acme.shop" folder:@"/flows"];
  [hub showClients:@{@"results": @{@"rows": @[], @"flows": @{@"folder": @"/flows", @"count": @8}}}];
  MVPressTests(hub, @"testsRun");
  checkLines(hub);
  checkStep(hub, heard);
  MVCheckTestsFits(@"a failed run's page", ^NSView * {
    MVTestsPane *pane = [MVTestsPane new];
    pane.devices = @[MVTestsDevice(@"SIM-A", @"iPhone 17 Pro Max (iOS 27.2)", @"running")];
    [pane fillDevice:pane.devices.firstObject];
    [pane chooseApp:@"com.acme.shop" folder:@"/Users/person/Projects/shop/flows"];
    [pane openPage:@"run"];
    [pane showResults:@{@"rows": @[],
                        @"flows": @{@"count": @6}}];
    [pane heard:@{@"name": @"flows",
                  @"code": @1,
                  @"file": @"/x/index.html",
                  @"count": @{@"passed": @3, @"failed": @5, @"all": @8},
                  @"failures": @[failure(1, @"checkout-with-a-new-card", @[@"“%@” did not show in %@ s", @"Your order was placed and paid for", @"12.5"], @14, @"SIM-A")]}];
    return pane;
  });
  MVTapEmits(nil);
  MVTapAsks(nil);
}
