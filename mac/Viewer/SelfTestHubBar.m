// The hub's bar over its columns: what acts on the device stands over the device, and only the Inspector's switch over
// the Inspector, at the sizes the hub's columns come and go, with the Inspector shown and folded. In a window kept
// behind, pictured into the folder APPDYNO_BAR_LOOK names.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "WindowParts.h"
#import "Words.h"

static NSRect placeOf(NSView *view) {
  return [view convertRect:view.bounds toView:nil];
}

/// The device's room beside the sidebar and the Inspector, in the window.
static NSRect roomOf(MVHub *hub) {
  NSSplitViewController *split = (NSSplitViewController *)hub.room.window.contentViewController;
  NSRect room = placeOf(split.splitViewItems[1].viewController.view), side = placeOf(split.splitViewItems[0].viewController.view);
  // the room runs on under the sidebar and, as macOS 26 has it, under the Inspector
  double from = split.splitViewItems[0].collapsed ? NSMinX(room) : NSMaxX(side);
  NSSplitViewItem *inspector = split.splitViewItems[2];
  double to = inspector.collapsed ? NSWidth(hub.room.window.contentView.frame) : NSMinX(placeOf(inspector.viewController.view));
  return NSMakeRect(from, 0, to - from, 1);
}

/// Each of the bar's controls that shows, by its name, and where it stands; what went into the overflow menu has no place.
static NSDictionary<NSString *, NSValue *> *standing(MVToolbar *bar, NSWindow *window) {
  NSMutableDictionary<NSString *, NSValue *> *at = [NSMutableDictionary dictionary];
  NSArray *shown = [bar.toolbar.visibleItems valueForKey:@"itemIdentifier"];
  NSMutableArray<NSString *> *names = [NSMutableArray arrayWithObjects:@"inspector", @"status", nil];
  for (NSArray<NSString *> *group in bar.groups.allValues) [names addObjectsFromArray:group];
  for (NSString *name in names) {
    NSString *item = name;
    for (NSString *group in bar.groups)
      if ([bar.groups[group] containsObject:name]) item = [@"group." stringByAppendingString:group];
    NSView *view = [name isEqual:@"status"] ? (NSView *)bar.capsule : [bar buttonNamed:name];
    if ([shown containsObject:item] && view.window == window && !view.isHiddenOrHasHiddenAncestor) at[name] = [NSValue valueWithRect:placeOf(view)];
  }
  return at;
}

/// A bar a person customized before the hub's had a line between its columns: it has one now, before the Inspector's
/// switch, and what they put on it stands as they left it. One kept with the line, wherever they moved it, stays.
static void checkKeptBefore(void) {
  if (@available(macOS 14, *)) {
    NSString *line = NSToolbarInspectorTrackingSeparatorItemIdentifier, *space = NSToolbarFlexibleSpaceItemIdentifier, *side = NSToolbarSidebarTrackingSeparatorItemIdentifier;
    NSArray<NSArray<NSArray<NSString *> *> *> *sets = @[
      @[@[side, @"title", space, @"status", space, @"group.view", @"power", space, @"inspector"], @[side, @"title", space, @"status", space, @"group.view", @"power", line, space, @"inspector"]],
      @[@[side, @"title", @"status", @"group.device", @"inspector"], @[side, @"title", @"status", @"group.device", line, @"inspector"]],
      @[@[side, @"title", space, @"status", @"group.device"], @[side, @"title", space, @"status", @"group.device", line]],
      @[@[side, @"title", @"status", line, @"group.device", @"inspector"], @[side, @"title", @"status", line, @"group.device", @"inspector"]],
    ];
    NSUserDefaults *store = [[NSUserDefaults alloc] initWithSuiteName:MVTestDomain(@"hubbar")];
    NSMutableArray<NSString *> *wrong = [NSMutableArray array];
    for (NSArray<NSArray<NSString *> *> *set in sets) {
      [store setObject:set[0] forKey:@"toolbar.hub"];
      MVToolbar *bar = [[MVToolbar alloc] initWithGroups:@{@"device": @[@"home"],
                                                           @"view": @[@"hud", @"more"]}
                                                    kind:@"hub"
                                                  target:NSApp
                                                  action:@selector(control:)];
      bar.singles = @[@"power"];
      bar.store = store;
      NSArray<NSString *> *stands = [bar keptItems];
      if (![stands isEqual:set[1]]) [wrong addObject:[stands componentsJoinedByString:@" "]];
    }
    [store removePersistentDomainForName:MVTestDomain(@"hubbar")];
    MVCheck(@"toolbar: a hub's bar customized before it had the line between its columns gets it before the Inspector's switch, and keeps the rest", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  }
}

/// What the capsule says from day to day, as long as it is said: a phone on a cable, an agent at work, and two devices
/// side by side, whose bar has one button more.
static void pose(MVWindow *room, NSString *state) {
  BOOL phone = [state isEqual:@"phone"], agent = [state isEqual:@"agent"];
  [room showAgent:@{@"driving": @(agent),
                    @"client": @"Test Client"}];
  if (phone) room.line.rate = 60;
  if (phone) room.line.link = @"USB";
  room.line.pairing = [state isEqual:@"pair"] ? @"Here only" : nil;
  [room showState];
}

/// The device's controls the bar leaves out. The narrowest room does not hold every one beside an agent's name or a pair's
/// words: there Capture goes into the overflow menu, and nothing else.
static NSArray<NSString *> *leftOut(MVWindow *room, NSString *state, NSRect over, NSDictionary<NSString *, NSValue *> *at) {
  BOOL tight = NSWidth(over) < 530 && ![state isEqual:@"phone"];
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *name in @[@"back", @"home", @"appSwitch", @"lock", @"screenshot", @"record", @"recordFlow", @"more", @"inspector"])
    if (!at[name] && !(tight && [room.bar.groups[@"capture"] containsObject:name])) [names addObject:name];
  return names;
}

/// A measure's line in the capsule: along its foot under what it says, as far as the measure is, at each width it takes.
static void checkProgress(void) {
  MVStatusLine *line = [MVStatusLine new];
  line.state = @"Live";
  line.live = YES;
  line.measuring = @"Measuring launch 3 of 6";
  line.progress = 0.5;
  MVCapsule *capsule = [[MVCapsule alloc] initWithFrame:NSMakeRect(0, 0, 90, 28)];
  [capsule show:line];
  NSMutableArray<NSString *> *stands = [NSMutableArray array];
  BOOL along = YES;
  for (NSNumber *wide in @[@200, @160]) {
    [capsule setFrameSize:NSMakeSize(wide.doubleValue, 28)];
    [capsule layoutSubtreeIfNeeded];
    CALayer *bar = [capsule valueForKey:@"_bar"];
    NSRect at = [capsule convertRectFromLayer:bar.frame];
    double foot = capsule.flipped ? NSMaxY(capsule.bounds) - NSMaxY(at) : NSMinY(at);
    // its ends are round, and a line from their very edge sticks out of them
    along = along && !bar.hidden && fabs(foot) < 0.5 && fabs(NSMinX(at) - 12) < 0.5 && fabs(NSWidth(at) - (wide.doubleValue - 24) / 2) < 0.5;
    [stands addObject:[NSString stringWithFormat:@"%@: %.0f from its foot, %.0f to %.0f", wide, foot, NSMinX(at), NSMaxX(at)]];
  }
  MVCheck(@"capsule: how far a measure is stands along its foot, inside its round ends, and follows its width", along, [stands componentsJoinedByString:@"; "]);
}

void MVCheckHubBar(void) {
  checkKeptBefore();
  checkProgress();
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  MVTapEmits(^(__unused NSDictionary *message){});
  [hub show:@{@"devices": @[MVHubDevice(@"sim", @"simulator", @"running"), MVHubDevice(@"phone", @"phone", @"running")]}];
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  room.behind = YES;
  [room configure:@{@"title": @"sim",
                    @"look": @{@"name": @"iPhone 17 Pro Max", @"frame": @{@"model": @"iPhone 17 Pro Max", @"platform": @"ios"}, @"controls": @[@"back", @"home", @"appSwitch", @"lock", @"rotateLeft", @"rotateRight"]}}];
  [room setPicture:CGSizeMake(1320, 2868)];
  [room setStatus:@{@"state": @"live"}];
  [room useToolbar];
  NSSplitViewItem *inspector = ((NSSplitViewController *)window.contentViewController).splitViewItems[2];
  NSString *folder = NSProcessInfo.processInfo.environment[@"APPDYNO_BAR_LOOK"];
  NSMutableArray<NSString *> *astray = [NSMutableArray array], *lost = [NSMutableArray array], *said = [NSMutableArray array], *cut = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSString *state in @[@"phone", @"agent", @"pair"]) {
      pose(room, state);
      for (NSNumber *wide in @[@788, @1108, @1240, @1280, @1600])
        for (NSNumber *folded in @[@YES, @NO]) {
          inspector.collapsed = YES;
          [window setContentSize:NSMakeSize(wide.doubleValue, 820)];
          MVPump(0.1);
          inspector.collapsed = folded.boolValue;
          MVPump(0.3);
          // a slow machine is still folding a column by then, with Capture in the menu of the narrower room before it
          MVPumpUntil(3, ^BOOL {
            [window.contentView.superview layoutSubtreeIfNeeded];
            return !leftOut(room, state, roomOf(hub), standing(room.bar, window)).count;
          });
          NSRect over = roomOf(hub);
          NSDictionary<NSString *, NSValue *> *at = standing(room.bar, window);
          NSString *when = [NSString stringWithFormat:@"%@ %@ %@ %@", turkish.boolValue ? @"tr" : @"en", state, wide, folded.boolValue ? @"folded" : @"shown"];
          for (NSString *name in at) {
            NSRect stands = at[name].rectValue;
            BOOL inside = NSMinX(stands) >= NSMinX(over) - 0.5 && NSMaxX(stands) <= NSMaxX(over) + 0.5;
            // the switch folds the Inspector from over it, and brings it back from the bar's end
            if ([name isEqual:@"inspector"] ? !folded.boolValue && inside : !inside) [astray addObject:[NSString stringWithFormat:@"%@: %@ at %.0f, the room %.0f to %.0f", when, name, NSMinX(stands), NSMinX(over), NSMaxX(over)]];
          }
          NSArray<NSString *> *line = leftOut(room, state, over, at);
          if (line.count) [lost addObject:[NSString stringWithFormat:@"%@: %@", when, [line componentsJoinedByString:@" "]]];
          NSRect capsule = at[@"status"].rectValue;
          NSTextField *words = [room.bar.capsule valueForKey:@"_words"];
          double shown = NSWidth([words alignmentRectForFrame:words.frame]), takes = words.intrinsicContentSize.width;
          if (shown < takes - 0.1) [cut addObject:[NSString stringWithFormat:@"%@: “%@” has %.1f of %.1f", when, words.stringValue, shown, takes]];
          [said addObject:[NSString stringWithFormat:@"%@: the room %.0f to %.0f, “%@” %.0f to %.0f", when, NSMinX(over), NSMaxX(over), room.bar.capsule.words, NSMinX(capsule), NSMaxX(capsule)]];
          if (folder.length) MVWriteWindow(window, [folder stringByAppendingPathComponent:[[@"bar-" stringByAppendingString:[when stringByReplacingOccurrencesOfString:@" " withString:@"-"]] stringByAppendingString:@".png"]]);
        }
    }
  }
  MVTestTurkish(NO);
  MVCheck(@"toolbar: in the hub, what acts on the device stands over it, and over the Inspector only its switch, at each width its columns come and go", !astray.count, [astray.count ? astray : said componentsJoinedByString:@"; "]);
  MVCheck(@"toolbar: there every control is in reach at each of those widths, with a phone's rate, an agent's name or a pair in the capsule, but for Capture beside the last two in the narrowest room", !lost.count, [lost componentsJoinedByString:@"; "]);
  MVCheck(@"toolbar: and what the capsule says there is whole, in the room Capture leaves where it goes", !cut.count, [cut componentsJoinedByString:@"; "]);
  MVTapEmits(nil);
  [room leave];
  [window orderOut:nil];
}
