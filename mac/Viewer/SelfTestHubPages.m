// The hub's pages stand on their own ground: a title, headings, and rows with a line between, no box round a sentence and
// no colour behind a symbol. And the way through one of them: Tests' choice of what to measure.
#import "FirstRun.h"
#import "HubParts.h"
#import "Inspector.h"
#import "Passes.h"
#import "Paths.h"
#import "RowButton.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestPlaces.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

static NSArray<NSView *> *shownUnder(NSView *view) {
  NSMutableArray<NSView *> *all = [NSMutableArray arrayWithObject:view];
  for (NSUInteger at = 0; at < all.count; at++)
    for (NSView *sub in all[at].subviews)
      if (!sub.hidden) [all addObject:sub];
  return all;
}

/// What a group box is for: rows that are pressed, the controls of a form, or lines to be read exactly.
static BOOL holdsRowsOrCode(NSView *box) {
  for (NSView *one in shownUnder(box)) {
    if ([one isKindOfClass:NSButton.class] || [one isKindOfClass:NSStepper.class]) return YES;
    NSTextField *field = [one isKindOfClass:NSTextField.class] ? (NSTextField *)one : nil;
    if (field && (field.editable || field.font.fixedPitch)) return YES;
  }
  return NO;
}

static NSString *firstWords(NSView *view) {
  for (NSView *one in shownUnder(view))
    if ([one isKindOfClass:NSTextField.class] && ((NSTextField *)one).stringValue.length) return ((NSTextField *)one).stringValue;
  return @"no words";
}

/// A page as it stands with all of its parts come.
static NSView *pageOf(MVHub *hub, NSString *title) {
  [hub goTo:title];
  MVPumpUntil(5, ^BOOL {
    return !MVPassesDue();
  });
  [hub.room.window layoutIfNeeded];
  return hub.placeShown;
}

static void checkPlain(MVHub *hub) {
  NSMutableArray<NSString *> *tiled = [NSMutableArray array], *boxed = [NSMutableArray array], *titled = [NSMutableArray array];
  Class tile = NSClassFromString(@"MVTileView"), box = NSClassFromString(@"MVCardView");
  NSArray<NSString *> *pages = @[@"Connect a Phone", @"Network", @"Tests", @"AI Clients", @"Help"];
  for (NSString *title in pages) {
    // Network is a page until a device that runs was chosen, and its window after
    BOOL runs = ![title isEqual:@"Network"];
    [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", runs ? @"running" : @"stopped")]}];
    NSView *page = pageOf(hub, title);
    for (NSView *one in shownUnder(page)) {
      if ([one isKindOfClass:tile]) [tiled addObject:title];
      if ([one isKindOfClass:box] && !holdsRowsOrCode(one)) [boxed addObject:[NSString stringWithFormat:@"%@: %@", title, firstWords(one)]];
      NSTextField *field = [one isKindOfClass:NSTextField.class] ? (NSTextField *)one : nil;
      if (field && field.font.pointSize == 20) [titled addObject:field.stringValue];
    }
  }
  // Tests leads with the one thing a person comes there for first, and says so by the one tile of all the pages
  MVCheck(@"pages: no symbol of a page of the hub has a coloured tile behind it, but the act Tests leads with", tile && [tiled isEqual:@[@"Tests"]], [tiled componentsJoinedByString:@", "]);
  MVCheck(@"pages: a box holds rows that are pressed, a form's controls or lines of code, never words alone", box && !boxed.count, [boxed componentsJoinedByString:@" | "]);
  NSMutableArray<NSString *> *want = [NSMutableArray array];
  for (NSString *title in pages) [want addObject:MVWord(title)];
  double wide = NSWidth(((MVPageView *)((NSScrollView *)hub.placeShown.subviews.firstObject).documentView).subviews.firstObject.frame);
  MVCheck(@"pages: a page's column is as wide as it reads well, whatever its sentence takes", wide == 660, [NSString stringWithFormat:@"%.0f", wide]);
  MVCheck(@"pages: each has one title, its own", [titled isEqual:want], [titled componentsJoinedByString:@" | "]);
}

/// The welcome is a page of rows as the others, its dragon over them: one button asks to be pressed, the other ways to a
/// first device stand beside it under that step's words, and the way past the steps is under a line at the foot.
static void checkWelcome(MVHub *hub) {
  NSWindow *window = hub.room.window;
  NSRect was = window.frame;
  NSMutableArray<NSString *> *faults = [NSMutableArray array];
  Class box = NSClassFromString(@"MVCardView");
  MVResetFirstRun();
  for (NSNumber *wide in @[@1240, @520]) {
    [window setContentSize:NSMakeSize(wide.doubleValue, 560)];
    [hub show:@{@"devices": @[],
                @"kinds": MVTestKinds(YES, YES)}];
    [hub openWelcome:nil];
    MVPumpUntil(5, ^BOOL {
      return !MVPassesDue();
    });
    [window layoutIfNeeded];
    NSView *page = hub.placeShown;
    NSMutableArray<NSString *> *filled = [NSMutableArray array];
    for (NSView *one in shownUnder(page)) {
      if ([one isKindOfClass:box]) [faults addObject:[NSString stringWithFormat:@"%@: a box round %@", wide, firstWords(one)]];
      if ([one isKindOfClass:MVAccentButton.class] && !((MVAccentButton *)one).quiet) [filled addObject:((MVAccentButton *)one).title];
    }
    if (filled.count != 1) [faults addObject:[NSString stringWithFormat:@"%@: filled %@", wide, filled]];
    NSRect (^at)(NSString *) = ^(NSString *name) {
      NSView *button = MVFindControl(page, name);
      return [button convertRect:button.bounds toView:page];
    };
    NSRect first = at(@"welcomeFirst"), other = at(@"welcomeOther"), phone = at(@"welcomePhone"), skip = at(@"welcomeSkip");
    if (NSMidY(first) != NSMidY(other) || NSMidY(other) != NSMidY(phone)) [faults addObject:[NSString stringWithFormat:@"%@: the ways are not on one line, %@ %@ %@", wide, NSStringFromRect(first), NSStringFromRect(other), NSStringFromRect(phone)]];
    if (NSMaxX(first) > NSMinX(other) || NSMaxX(other) > NSMinX(phone) || NSMaxX(phone) > NSMaxX(skip)) [faults addObject:[NSString stringWithFormat:@"%@: they are not in order, %@ %@ %@", wide, NSStringFromRect(first), NSStringFromRect(other), NSStringFromRect(phone)]];
    if (NSMinY(skip) < 0 || NSMaxY(skip) > NSMinY(first)) [faults addObject:[NSString stringWithFormat:@"%@: it does not fit, %@", wide, NSStringFromRect(skip)]];
  }
  [hub skipWelcome:nil];
  [window setFrame:was display:YES];
  MVCheck(@"pages: the welcome's steps stand with no box, one main button and the other ways to a device beside it, down to 520 points", !faults.count, [faults componentsJoinedByString:@"; "]);
}

/// A row that is one button takes a press anywhere on it and says all it shows to VoiceOver; one that folds shows what is
/// under it, and is heard as open or closed.
static void checkRowButtons(NSWindow *window) {
  __block NSUInteger pressed = 0;
  MVRowButton *leads = [[MVRowButton alloc] initWithName:@"leads" symbol:@"play" title:@"Reports" says:@"A sentence of what stands there."];
  leads.onPress = ^{
    pressed++;
  };
  MVRowButton *fold = [[MVRowButton alloc] initWithFold:@"fold" title:@"Reports" says:@""];
  NSTextField *under = MVText(@"Off", MVStyleBody);
  NSStackView *column = MVPlaceColumn(@[leads, [fold over:under]], 8);
  NSView *ground = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 400, 300)];
  column.translatesAutoresizingMaskIntoConstraints = NO;
  [ground addSubview:column];
  [NSLayoutConstraint activateConstraints:@[[column.topAnchor constraintEqualToAnchor:ground.topAnchor], [column.leadingAnchor constraintEqualToAnchor:ground.leadingAnchor], [column.widthAnchor constraintEqualToConstant:400]]];
  [window.contentView addSubview:ground];
  [ground layoutSubtreeIfNeeded];
  NSMutableArray<NSString *> *faults = [NSMutableArray array];
  // on its title, its sentence, its chevron and the empty ground between
  for (NSNumber *part in @[@0.01, @0.12, @0.6, @0.99])
    for (NSNumber *down in @[@0.1, @0.4, @0.7]) {
      NSPoint at = [leads convertPoint:NSMakePoint(NSWidth(leads.bounds) * part.doubleValue, NSHeight(leads.bounds) * down.doubleValue) toView:ground.superview];
      if ([ground hitTest:at] != leads) [faults addObject:[NSString stringWithFormat:@"%@ %@ is on %@", part, down, [ground hitTest:at].class]];
    }
  [leads performClick:nil];
  leads.enabled = NO;
  [leads performClick:nil];
  leads.enabled = YES;
  if (pressed != 1) [faults addObject:[NSString stringWithFormat:@"sent %lu", (unsigned long)pressed]];
  leads.tells = @"Running…";
  NSString *heard = [NSString stringWithFormat:@"%@, %@, %@", MVWord(@"Reports"), MVWord(@"A sentence of what stands there."), MVWord(@"Running…")];
  if (![leads.accessibilityLabel isEqual:heard] || ![leads.accessibilityRole isEqual:NSAccessibilityButtonRole]) [faults addObject:[NSString stringWithFormat:@"heard as %@ %@", leads.accessibilityRole, leads.accessibilityLabel]];
  if (NSWidth(leads.frame) != 400 || NSHeight(leads.frame) < 44) [faults addObject:NSStringFromRect(leads.frame)];
  BOOL closed = under.hiddenOrHasHiddenAncestor && !fold.accessibilityExpanded && NSHeight(fold.frame) >= 28;
  [fold accessibilityPerformPress];
  [ground layoutSubtreeIfNeeded];
  // a rule may come next: what a fold shows does not stand on it
  double room = NSMinY([under convertRect:under.bounds toView:ground]) - NSMinY([column convertRect:column.bounds toView:ground]);
  BOOL opened = !under.hiddenOrHasHiddenAncestor && fold.accessibilityExpanded && fold.open && NSMinX([under convertRect:under.bounds toView:ground]) > 0 && fabs(room) >= 6;
  [fold performClick:nil];
  if (!closed || !opened || !under.hiddenOrHasHiddenAncestor) [faults addObject:[NSString stringWithFormat:@"the fold: closed %d, opened %d, closed again %d", closed, opened, under.hiddenOrHasHiddenAncestor]];
  [ground removeFromSuperview];
  MVCheck(@"pages: a row that is one button is pressed anywhere on it, once, and heard whole; a fold shows what is under it", !faults.count, [faults componentsJoinedByString:@"; "]);
}

static NSDictionary *served(NSDictionary *server) {
  return @{@"rows": MVTestClients()[@"rows"],
           @"browser": @[@"Six"],
           @"server": server};
}

/// How each of the server's buttons past its Start is found, and whether what its token gives is there to read.
static NSString *serverStands(NSView *page) {
  NSMutableArray<NSString *> *found = [NSMutableArray array];
  for (NSString *name in @[@"showToken", @"copyToken", @"newToken", @"copyAddress"]) [found addObject:MVFoundAs(MVFindControl(page, name), page)];
  NSMutableSet<NSString *> *words = [NSMutableSet set];
  for (NSView *one in shownUnder(page))
    if ([one isKindOfClass:NSTextField.class]) [words addObject:((NSTextField *)one).stringValue];
  NSUInteger said = 0;
  for (NSString *head in @[@"What a token gives", @"What a tunnel means"]) said += [words containsObject:MVWord(head)];
  [found addObject:[NSString stringWithFormat:@"%lu told", (unsigned long)said]];
  return [found componentsJoinedByString:@", "];
}

/// The token of a server that was off, and four paragraphs on what it means to give one out, stood there for everyone.
static void checkServer(MVHub *hub) {
  NSView *page = pageOf(hub, @"AI Clients");
  [hub showClients:served(@{})];
  NSString *off = serverStands(page);
  [hub showClients:served(@{@"starting": @YES})];
  NSString *starts = serverStands(page);
  [hub showClients:served(@{@"address": @"http://127.0.0.1:1/mcp"})];
  NSString *on = serverStands(page);
  [hub showClients:served(@{})];
  MVCheck(@"server: while it is off it is one line and its Start", [off isEqual:@"hidden, hidden, hidden, hidden, 0 told"] && [MVFoundAs(MVFindControl(page, @"serverPower"), page) isEqual:@"stands"], off);
  MVCheck(@"server: what a token gives and a tunnel means is there to read before its address can be copied", [starts isEqual:@"stands, stands, stands, hidden, 2 told"] && [on isEqual:@"stands, stands, stands, stands, 2 told"], [@[starts, on] componentsJoinedByString:@" | "]);
}

/// What a slowdown is measured by is one choice of three, as a radio group is, and not three acts.
static void checkChoice(MVHub *hub) {
  MVTestsPane *goals = (MVTestsPane *)pageOf(hub, @"Tests");
  [goals openPage:@"slower"];
  NSArray<NSString *> *names = @[@"measure:launch", @"measure:scroll", @"measure:flow"];
  NSString * (^stands)(void) = ^{
    NSMutableArray<NSString *> *all = [NSMutableArray array];
    for (NSString *name in names) {
      NSButton *one = MVFindControl(goals, name);
      [all addObject:[NSString stringWithFormat:@"%@%@", [one.accessibilityRole isEqual:NSAccessibilityRadioButtonRole] ? @"" : @"no radio ", one.accessibilityValue]];
    }
    return [all componentsJoinedByString:@" "];
  };
  NSString *first = stands();
  [MVFindControl(goals, @"measure:scroll") performClick:nil];
  NSString *second = stands();
  // the panel of files is put away with none picked
  [MVFindControl(goals, @"measure:flow") performClick:nil];
  NSString *third = stands();
  MVCheck(@"tests: what to measure is one choice of three to VoiceOver, and stands where it stood when no flow was picked", [@[first, second, third] isEqual:(@[@"1 0 0", @"0 1 0", @"0 1 0"])], [@[first, second, third] componentsJoinedByString:@" | "]);
  [goals chooseFlow:@"/x/pay.flow" for:@"check_slowdown"];
  NSButton *another = MVFindControl(goals, @"flow:check_slowdown");
  MVCheck(@"tests: a flow picked is changed for another by a button beside its path", [stands() isEqual:@"0 0 1"] && another && !another.hiddenOrHasHiddenAncestor, stands());
  [MVFindControl(goals, @"measure:launch") performClick:nil];
  MVCheck(@"tests: which goes with the choice", [stands() isEqual:@"1 0 0"] && another.hiddenOrHasHiddenAncestor, stands());
}

/// A screen a tool refused to read says why in the window's language: the code it came with stands under Details alone,
/// shut till asked for.
static void checkRefused(void) {
  NSString *code = @"DEVICE_CLAIMED";
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVHub *hub = MVOpenHub(NO);
    [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running")],
                @"kinds": @[@{@"kind": @"simulator"}]}];
    MVChooseHubRowForSetUp(hub, MVWord(@"AI Clients"));
    [hub showClients:MVTestClients()];
    [hub showClients:MVTestSteps(@"failed")];
    MVPumpUntil(5, ^BOOL {
      return !MVPassesDue() && MVFindControl(hub.room.window.contentView, @"lines:Two");
    });
    NSString *shut = MVPlaceSays(hub), *why = turkish.boolValue ? @"Cihazı başka bir program kullanıyordu. Yardım'da bağlantıyı denetleyin, sonra yeniden test edin." : @"Another program was using the device. Check the connection in Help, then test again.";
    BOOL plain = [shut containsString:why] && ![shut containsString:code];
    [(NSButton *)MVFindControl(hub.room.window.contentView, @"lines:Two") performClick:nil];
    MVPump(0.1);
    NSString *open = MVPlaceSays(hub);
    MVCheck([@"clients: a screen refused says why in words, and its code under Details alone, in " stringByAppendingString:turkish.boolValue ? @"Turkish" : @"English"], plain && [open containsString:code] && [open containsString:turkish.boolValue ? @"Ayrıntılar" : @"Details"], [@[shut, open] componentsJoinedByString:@" || "]);
    [hub.room.window orderOut:nil];
  }
  MVTestTurkish(NO);
}

void MVCheckHubPages(void) {
  MVTapEmits(^(__unused NSDictionary *message){});
  MVTapAsks(^(__unused NSDictionary *message){});
  checkRefused();
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  // its clients listed, a file's lines shown before they go in, a test's steps, and the server on: the most it says
  [hub showClients:MVTestClients()];
  [hub showClients:MVTestSteps(@"failed")];
  [hub showClients:@{@"done": @{@"client": @"Three", @"file": @"/x/three", @"did": @"added", @"lines": @[@"+ \"appdyno\": {}"]},
                     @"rows": MVTestClients()[@"rows"],
                     @"browser": @[@"Six"],
                     @"server": @{@"address": @"http://127.0.0.1:1/mcp"}}];
  // and an iPhone at its signing, with two teams, that could go without its cable
  [hub showClients:@{@"connect": @{@"hand": @"ios",
                                   @"maker": @"apple",
                                   @"serial": @"P",
                                   @"steps": @[@{@"id": @"trust",
                                                 @"done": @YES,
                                                 @"sees": @YES},
                                               @{@"id": @"signing",
                                                 @"done": @NO,
                                                 @"sees": @YES}],
                                   @"teams": @[@{@"id": @"T1", @"name": @"One Team"}, @{@"id": @"T2", @"name": @"Another Team"}],
                                   @"wifi": @{@"way": @"code", @"paired": @NO}}}];
  checkPlain(hub);
  checkRowButtons(hub.room.window);
  checkServer(hub);
  checkChoice(hub);
  checkWelcome(hub);
  MVTapAsks(nil);
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
}
