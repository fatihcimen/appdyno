// The hub's pages stand on their own ground: a title, headings, and rows with a line between, no box round a sentence and
// no colour behind a symbol. And the ways through them: Goals' choice of what to measure, and Help's way to one goal.
#import "HubParts.h"
#import "Inspector.h"
#import "Passes.h"
#import "Paths.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "SelfTestSweepRules.h"
#import "Words.h"

static NSArray<NSView *> *shownUnder(NSView *view) {
  NSMutableArray<NSView *> *all = [NSMutableArray arrayWithObject:view];
  for (NSUInteger at = 0; at < all.count; at++)
    for (NSView *sub in all[at].subviews)
      if (!sub.hidden) [all addObject:sub];
  return all;
}

/// What a group box is for: the controls of a form, or lines to be read exactly.
static BOOL holdsFormOrCode(NSView *box) {
  for (NSView *one in shownUnder(box)) {
    if ([one isKindOfClass:NSPopUpButton.class] || [one isKindOfClass:NSStepper.class]) return YES;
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
  NSArray<NSString *> *pages = @[@"Goals", @"Tools", @"Help"];
  for (NSString *title in pages) {
    NSView *page = pageOf(hub, title);
    for (NSView *one in shownUnder(page)) {
      if ([one isKindOfClass:tile]) [tiled addObject:title];
      if ([one isKindOfClass:box] && !holdsFormOrCode(one)) [boxed addObject:[NSString stringWithFormat:@"%@: %@", title, firstWords(one)]];
      NSTextField *field = [one isKindOfClass:NSTextField.class] ? (NSTextField *)one : nil;
      if (field.font.pointSize == 20) [titled addObject:field.stringValue];
    }
  }
  MVCheck(@"pages: no symbol of a page of the hub has a coloured tile behind it", tile && !tiled.count, [tiled componentsJoinedByString:@", "]);
  MVCheck(@"pages: a box holds a form's controls or lines of code, never words alone", box && !boxed.count, [boxed componentsJoinedByString:@" | "]);
  NSMutableArray<NSString *> *want = [NSMutableArray array];
  for (NSString *title in pages) [want addObject:MVWord(title)];
  double wide = NSWidth(((MVPageView *)((NSScrollView *)hub.placeShown.subviews.firstObject).documentView).subviews.firstObject.frame);
  MVCheck(@"pages: a page's column is as wide as it reads well, whatever its sentence takes", wide == 660, [NSString stringWithFormat:@"%.0f", wide]);
  MVCheck(@"pages: each has one title, its own", [titled isEqual:want], [titled componentsJoinedByString:@" | "]);
}

/// What a slowdown is measured by is one choice of three, as a radio group is, and not three acts.
static void checkChoice(MVHub *hub) {
  MVGoalsPane *goals = (MVGoalsPane *)pageOf(hub, @"Goals");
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
  MVCheck(@"goals: what to measure is one choice of three to VoiceOver, and stands where it stood when no flow was picked", [@[first, second, third] isEqual:(@[@"1 0 0", @"0 1 0", @"0 1 0"])], [@[first, second, third] componentsJoinedByString:@" | "]);
  [goals chooseFlow:@"/x/pay.flow" for:@"check_slowdown"];
  NSButton *another = MVFindControl(goals, @"flow:check_slowdown");
  MVCheck(@"goals: a flow picked is changed for another by a button beside its path", [stands() isEqual:@"0 0 1"] && another && !another.hiddenOrHasHiddenAncestor, stands());
  [MVFindControl(goals, @"measure:launch") performClick:nil];
  MVCheck(@"goals: which goes with the choice", [stands() isEqual:@"1 0 0"] && another.hiddenOrHasHiddenAncestor, stands());
}

/// Help's Follow the Goal led to the top of Goals, whichever goal it was of.
static void checkFollow(MVHub *hub) {
  NSWindow *window = hub.room.window;
  NSRect was = window.frame;
  // low enough that the page's last goal starts out of sight
  [window setContentSize:NSMakeSize(NSWidth(was), 420)];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray<NSString *> *one in @[@[@"followGoal:1", @"make_regression_test", @"Turn this flow into a regression test"], @[@"followGoal:3", @"check_slowdown", @"Did this change slow it down?"], @[@"followGoal:4", @"check_slowdown", @"Did this change slow it down?"]]) {
    [MVFindControl(pageOf(hub, @"Help"), one[0]) performClick:nil];
    MVPumpUntil(5, ^BOOL {
      return !MVPassesDue();
    });
    NSView *open = MVFindControl(hub.placeShown, [@"goal:" stringByAppendingString:one[1]]);
    NSRect stands = [open convertRect:open.bounds toView:open.enclosingScrollView.documentView];
    BOOL seen = [hub.placeShown isKindOfClass:MVGoalsPane.class] && open && NSContainsRect(open.enclosingScrollView.documentVisibleRect, stands);
    if (!seen || ![MVLastAnnounced() isEqual:MVWord(one[2])]) [wrong addObject:[NSString stringWithFormat:@"%@: %@ at %@ of %@, heard “%@”", one[0], one[1], NSStringFromRect(stands), NSStringFromRect(open.enclosingScrollView.documentVisibleRect), MVLastAnnounced()]];
  }
  MVCheck(@"help: Follow the Goal brings its own goal into sight, and says which it is", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [window setFrame:was display:NO];
}

void MVCheckHubPages(void) {
  MVTapEmits(^(__unused NSDictionary *message){});
  MVTapAsks(^(__unused NSDictionary *message){});
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVHubDevice(@"up", @"simulator", @"running")],
              @"kinds": @[@{@"kind": @"simulator"}]}];
  checkPlain(hub);
  checkChoice(hub);
  checkFollow(hub);
  MVTapAsks(nil);
  MVTapEmits(nil);
  [hub.room.window orderOut:nil];
}
