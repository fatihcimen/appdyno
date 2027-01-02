// The card of Tests with its device and its app, on the pages behind the first one: that it stands on each, what its line
// says there, and that what is chosen on one page is chosen on them all.
#import "HubParts.h"
#import "Passes.h"
#import "SelfTest.h"
#import "SelfTestTestsPage.h"
#import "Words.h"

static NSString *foundAs(MVHub *hub, NSString *name) {
  return MVFoundAs(MVViewNamed(hub.testsPane, name), hub.room.window.contentView);
}

static NSTextField *appField(MVHub *hub) {
  return (NSTextField *)MVViewNamed(hub.testsPane, @"app");
}

static NSString *deviceShown(MVHub *hub) {
  return ((NSPopUpButton *)MVViewNamed(hub.testsPane, @"deviceChoice")).titleOfSelectedItem;
}

static void openPage(MVHub *hub, NSString *page) {
  [hub.testsPane openPage:page];
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  MVPump(0.05);
}

/// It stands on both pages, under the head and over what they do, and offers what the first page's does.
static void checkStands(MVHub *hub) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *page in @[@"run", @"slower"]) {
    openPage(hub, page);
    NSView *root = hub.room.window.contentView, *plate = MVViewNamed(hub.testsPane, @"app"), *next = MVViewNamed(hub.testsPane, [page isEqual:@"run"] ? @"folder" : @"measure:launch");
    [root layoutSubtreeIfNeeded];
    double card = NSMidY([plate convertRect:plate.bounds toView:nil]), under = NSMidY([next convertRect:next.bounds toView:nil]);
    for (NSString *part in @[@"deviceChoice", @"app", @"appList"])
      if (![foundAs(hub, part) isEqual:@"stands"]) [wrong addObject:[NSString stringWithFormat:@"%@ on %@ %@", part, page, foundAs(hub, part)]];
    if (!(card > under)) [wrong addObject:[NSString stringWithFormat:@"%@: %.0f, %.0f", page, card, under]];
    if (![deviceShown(hub) hasPrefix:@"iPhone 17"] || ![appField(hub).stringValue isEqual:@"Acme Shop"] || [hub.testsPane.appMenu indexOfItemWithRepresentedObject:@"com.acme.news"] < 0) [wrong addObject:[NSString stringWithFormat:@"%@ shows %@, %@", page, deviceShown(hub), appField(hub).stringValue]];
  }
  MVCheck(@"tests: the device and the app stand on the pages behind too, over what those do, as they are chosen", wrong.count == 0, [wrong componentsJoinedByString:@"; "]);
}

/// Each page's line says what that page needs: a run of tests goes by the device alone.
static void checkSaid(MVHub *hub) {
  MVTestsPane *tests = hub.testsPane;
  NSString *choose = MVWord(@"Choose the device and the app to work on."), *off = MVFormat(@"%@ is not running. Start it from the sidebar.", @[@"iPhone 17"]), *front = MVWord(@"With no app chosen, the one in front is used.");
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  for (NSString *page in @[@"slower", @"run"]) {
    openPage(hub, page);
    NSMutableString *said = [NSMutableString string];
    void (^say)(NSString *) = ^(NSString *sentence) {
      MVPump(0.05);
      NSButton *begins = MVFindControl(tests, [page isEqual:@"run"] ? @"run:flows" : @"goal:check_slowdown");
      [said appendFormat:@"%d%d ", [MVTestsWords(hub) containsString:sentence], begins.enabled];
    };
    [tests chooseApp:@"" folder:@"/flows"];
    say(front);
    [tests fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"shutdown")];
    say(off);
    [tests fillDevice:nil];
    say(choose);
    [tests fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
    [tests chooseApp:@"com.acme.shop" folder:@"/flows"];
    for (NSString *one in @[choose, off, front]) say(one);
    [all addObject:said];
  }
  MVCheck(@"tests: with no app the one in front is measured, and only with no device that runs is there one to choose first", [all[0] isEqual:@"11 10 10 01 01 01 "], all[0]);
  MVCheck(@"tests: Run My Tests asks for no app, which its tests name themselves", [all[1] isEqual:@"01 10 10 01 01 01 "], all[1]);
  // on several devices the one chosen is none of them, so nothing is asked of it
  [tests fillDevice:nil];
  MVPressTests(hub, @"on:several");
  BOOL quiet = ![MVTestsWords(hub) containsString:choose];
  MVPressTests(hub, @"on:one");
  BOOL again = [MVTestsWords(hub) containsString:choose];
  [tests fillDevice:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  MVCheck(@"tests: nor is a device asked for where the tests run on several", quiet && again, [NSString stringWithFormat:@"%d %d", quiet, again]);
}

/// Chosen on one page, it is chosen on them all, and a device is the hub's choice from any of them.
static void checkChosen(MVHub *hub, MVTestsHeard *heard) {
  MVTestsPane *tests = hub.testsPane;
  [hub showClients:@{@"apps": @{@"of": @"SIM-A", @"front": @"com.acme.shop", @"own": @[@{@"id": @"com.acme.shop", @"name": @"Acme Shop"}, @{@"id": @"com.acme.news", @"name": @"Acme News"}], @"listed": @[]}}];
  openPage(hub, @"front");
  // left with the caret in the field, as a press on a row leaves it
  NSTextField *field = appField(hub);
  [hub.room.window makeFirstResponder:field];
  [(NSTextView *)field.currentEditor insertText:@"com.acme.typed" replacementRange:NSMakeRange(0, field.stringValue.length)];
  openPage(hub, @"slower");
  BOOL typed = [appField(hub).stringValue isEqual:@"com.acme.typed"];
  [heard forget];
  MVPressTests(hub, @"appList");
  BOOL reads = [[heard asked:@"apps"][@"device"] isEqual:@"SIM-A"];
  NSMenu *menu = tests.appMenu;
  [menu performActionForItemAtIndex:[menu indexOfItemWithRepresentedObject:@"com.acme.news"]];
  BOOL picked = [appField(hub).stringValue isEqual:@"Acme News"] && [[heard asked:@"results"][@"app"] isEqual:@"com.acme.news"];
  MVPressTests(hub, @"testsByHand");
  MVPressTests(hub, @"goal:check_slowdown");
  BOOL measured = [heard.goals.lastObject[@"app"] isEqual:@"com.acme.news"];
  [hub sayNote:@"The device did not come up here."];
  openPage(hub, @"front");
  BOOL front = [appField(hub).stringValue isEqual:@"Acme News"];
  openPage(hub, @"run");
  BOOL run = [appField(hub).stringValue isEqual:@"Acme News"];
  MVCheck(@"tests: an app typed or picked on one page is the one of them all, and the one measured", typed && reads && picked && measured && front && run, [NSString stringWithFormat:@"typed %d, reads %d, picked %d, measured %d, front %d, run %d: %@", typed, reads, picked, measured, front, run, appField(hub).stringValue]);

  NSMutableArray<NSString *> *stands = [NSMutableArray array];
  for (NSString *page in @[@"run", @"slower"]) {
    openPage(hub, page);
    NSPopUpButton *choice = (NSPopUpButton *)MVViewNamed(tests, @"deviceChoice");
    [choice.menu.delegate menuNeedsUpdate:choice.menu];
    NSString *other = [hub.chosen isEqual:@"SIM-A"] ? @"iPad Air" : @"iPhone 17";
    for (NSMenuItem *item in choice.itemArray)
      if ([item.title hasPrefix:other]) [choice selectItem:item];
    [NSApp sendAction:choice.action to:choice.target from:choice];
    MVPump(0.05);
    [stands addObject:[NSString stringWithFormat:@"%@ %@ %d %@", hub.chosen, tests.page, [deviceShown(hub) hasPrefix:other], hub.placeShown == tests ? @"stays" : @"left"]];
  }
  MVCheck(@"tests: a device chosen on a page behind is the hub's choice, and the page stays", [stands isEqual:@[@"SIM-B run 1 stays", @"SIM-A slower 1 stays"]], [stands componentsJoinedByString:@", "]);
}

/// A page left is out of sight as the next comes, and let go of a pass later; gone back to before that, it stays. The
/// folds at a page's foot, which few open, are made once the page stands.
static void checkLeft(void) {
  MVTestsPane *pane = [MVTestsPane new];
  NSWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 760, 700) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  pane.frame = window.contentView.bounds;
  [window.contentView addSubview:pane];
  NSView *front = pane.subviews.firstObject;
  [pane openPage:@"slower"];
  NSView *slower = pane.subviews.firstObject;
  BOOL hidden = front != slower && front.hidden && front.superview && !slower.hidden, folded = MVFindControl(pane, @"testsByHand") != nil;
  MVPumpUntil(2, ^BOOL { return !MVPassesDue(); });
  BOOL gone = !front.superview && pane.subviews.count == 1, made = MVFindControl(pane, @"testsByHand") != nil;
  MVCheck(@"tests: a page left is hidden as the next comes and taken out a pass later, and the next's folds are made then", hidden && gone && !folded && made, [NSString stringWithFormat:@"hidden %d, gone %d; folds %d, then %d", hidden, gone, folded, made]);
  [pane openPage:@"front"];
  [pane openPage:@"slower"];
  MVPumpUntil(2, ^BOOL { return !MVPassesDue(); });
  MVCheck(@"tests: a page gone back to before it was taken out stays", slower.superview == pane && !slower.hidden && pane.subviews.count == 1, [NSString stringWithFormat:@"%lu pages stand", (unsigned long)pane.subviews.count]);
  [window close];
}

void MVCheckTestsChoice(void) {
  checkLeft();
  MVTestsHeard *heard = MVHearTests();
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"running"), MVTestsDevice(@"SIM-B", @"iPad Air", @"running")]}];
  MVOpenTests(hub);
  [hub placeChose:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  [hub showClients:@{@"apps": @{@"of": @"SIM-A", @"front": @"com.acme.shop", @"own": @[@{@"id": @"com.acme.shop", @"name": @"Acme Shop"}, @{@"id": @"com.acme.news", @"name": @"Acme News"}], @"listed": @[]}}];
  MVPump(0.05);
  [hub.testsPane chooseApp:@"com.acme.shop" folder:@"/flows"];
  [hub showClients:@{@"results": @{@"flows": @{@"folder": @"/flows", @"count": @6}}}];
  checkStands(hub);
  checkSaid(hub);
  checkChosen(hub, heard);
  MVTapEmits(nil);
  MVTapAsks(nil);
}
