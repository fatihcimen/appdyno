// The Apps pane as a person reads it: a system app's row says no version of the system's, Install's checkbox stands
// under Install, at the column's edge, and ⌘F puts the keyboard in its filter.
#import "AppsPane.h"
#import "EmptyState.h"
#import "List.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"

/// What the pane says where it lists no app: that they are read, or why there is none; nothing where it lists some.
static NSString *saysOfNone(MVAppsPane *pane) {
  MVEmptyState *none = [pane valueForKey:@"_none"];
  if (none.isHiddenOrHasHiddenAncestor) return @"";
  return [none.title.stringValue stringByAppendingString:none.waits ? @" (spinner)" : @""];
}

/// Before the first list it says the apps are being read, with a spinner, and never that there are none; a filter that
/// finds none says so by its words; a device with none of the person's says that.
static void checkAppsNone(MVWindow *window) {
  MVAppsPane *anew = [[MVAppsPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 500)];
  [anew layoutSubtreeIfNeeded];
  NSString *first = saysOfNone(anew);
  MVCheck(@"apps: before the first list, the pane says the apps are being read, with a spinner, and not that there are none", [first isEqual:[MVWord(@"Reading the apps") stringByAppendingString:@" (spinner)"]], first);
  MVAppsPane *pane = window.inspector.apps;
  NSSearchField *filter = [pane valueForKey:@"_filter"];
  [window.inspector showApps:@{@"apps": @[@{@"id": @"dev.appdyno.fixture",
                                            @"name": @"appdyno fixture",
                                            @"own": @YES}]}];
  // by its name and by its id, in capitals, with an i that Turkish's own rules keep from an I
  BOOL (^lists)(NSString *) = ^BOOL(NSString *words) {
    filter.stringValue = words;
    [NSApp sendAction:filter.action to:filter.target from:filter];
    return !saysOfNone(pane).length;
  };
  BOOL named = lists(@"FIXTURE"), marked = lists(@"fixturé"), known = lists(@"DEV.APPDYNO.FIX");
  MVCheck(@"apps: the filter finds an app by its name and its id in any case, marks aside", named && marked && known, [NSString stringWithFormat:@"name %d, marks %d, id %d", named, marked, known]);
  filter.stringValue = @"zzz";
  [NSApp sendAction:filter.action to:filter.target from:filter];
  NSString *none = saysOfNone(pane);
  filter.stringValue = @"";
  [window.inspector showApps:@{@"apps": @[]}];
  NSString *empty = saysOfNone(pane);
  MVCheck(@"apps: a filter that finds no app says so by its words, and a device with no app says it has none of yours", [none isEqual:MVFormat(@"No app matches “%@”", @[@"zzz"])] && [empty isEqual:MVWord(@"No apps of your own yet")], [NSString stringWithFormat:@"%@ | %@", none, empty]);
}

static BOOL says(NSView *_Nullable view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words]) return YES;
  for (NSView *inside in view.subviews)
    if (says(inside, words)) return YES;
  return NO;
}

/// A double click, each press and its release given to the table itself: none is posted, so it asks no leave. A table
/// chooses and opens no row in a window that is not key, which a test's, kept behind, poses as while it is clicked.
static void doubleClick(MVList *list, NSUInteger row) {
  NSWindow *window = list.window;
  id<MVKeptBehind> kept = (id<MVKeptBehind>)window;
  NSEvent * (^event)(NSEventType, NSInteger) = ^NSEvent *(NSEventType type, NSInteger count) {
    return [NSEvent mouseEventWithType:type location:[list pointOfRow:row] modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:count pressure:1];
  };
  kept.poses = YES;
  for (NSInteger count = 1; count <= 2; count++) {
    [NSApp postEvent:event(NSEventTypeLeftMouseUp, count) atStart:YES];
    [list.documentView mouseDown:event(NSEventTypeLeftMouseDown, count)];
  }
  kept.poses = NO;
}

/// What the pane sent while `act` ran, each as its action and its app.
static NSString *sentBy(dispatch_block_t act) {
  NSMutableArray<NSString *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"app"]) [sent addObject:[NSString stringWithFormat:@"%@ %@", message[@"action"], message[@"id"]]];
  });
  act();
  MVTapEmits(nil);
  return [sent componentsJoinedByString:@", "];
}

/// What is done to an app is on its row: its menu acts on the row it opened on, whichever is chosen, and a double click or
/// Return launches it. The three buttons stood 450 points under the first row, and its menu had Copy alone.
static void checkAppActs(MVAppsPane *pane) {
  MVList *list = [pane valueForKey:@"_apps"];
  MVKeyTable *table = (MVKeyTable *)list.documentView;
  [list selectKey:@"dev.appdyno.fixture"];
  NSUInteger settings = [list.rows indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger i, __unused BOOL *stop) {
    return [row.key isEqual:@"com.apple.Preferences"];
  }];
  NSPoint at = [list pointOfRow:settings];
  NSMenu *menu = [table menuForEvent:[NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:at modifierFlags:0 timestamp:0 windowNumber:pane.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
  if ([menu.delegate respondsToSelector:@selector(menuNeedsUpdate:)]) [menu.delegate menuNeedsUpdate:menu];
  NSArray *titles = [menu.itemArray valueForKey:@"title"];
  MVCheck(@"apps: a row's menu launches it, quits it, removes it and copies it", [titles isEqual:@[MVWord(@"Launch"), MVWord(@"Quit"), @"", MVWord(@"Remove…"), MVWord(@"Copy")]] && menu.itemArray[2].separatorItem, [titles componentsJoinedByString:@"|"]);
  if (menu.numberOfItems == 5) {
    NSString *acted = sentBy(^{
      for (NSUInteger i = 0; i < 2; i++) [NSApp sendAction:menu.itemArray[i].action to:menu.itemArray[i].target from:menu.itemArray[i]];
    });
    [NSApp sendAction:menu.itemArray[3].action to:menu.itemArray[3].target from:menu.itemArray[3]];
    NSWindow *sheet = pane.window.attachedSheet;
    BOOL asked = says(sheet.contentView, MVFormat(@"Remove %@?", @[@"Settings"]));
    if (sheet) [pane.window endSheet:sheet returnCode:NSAlertSecondButtonReturn];
    MVCheck(@"apps: its acts are on the row it opened on, not the one chosen, and Remove asks first", [acted isEqual:@"launch com.apple.Preferences, quit com.apple.Preferences"] && asked && [list.selected.key isEqual:@"dev.appdyno.fixture"], [NSString stringWithFormat:@"%@; asked %d", acted, asked]);
  }
  [NSNotificationCenter.defaultCenter postNotificationName:NSMenuDidEndTrackingNotification object:menu];
  MVPump(0.05);
  NSString *keyed = sentBy(^{
    [table keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:pane.window.windowNumber context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:36]];
  });
  NSString *doubled = sentBy(^{
    doubleClick(list, settings);
  });
  MVCheck(@"apps: Return launches the app chosen, and a double click the one it is on", [keyed isEqual:@"launch dev.appdyno.fixture"] && [doubled isEqual:@"launch com.apple.Preferences"], [NSString stringWithFormat:@"%@ | %@", keyed, doubled]);
}

/// An app that comes above the row a menu stands open on, as an install's does, changes nothing of which app it is for:
/// Quit quit the one above. And one that went meanwhile is not acted on.
static void checkAppMenuHolds(MVAppsPane *pane, NSArray<NSDictionary *> *apps) {
  MVList *list = [pane valueForKey:@"_apps"];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSNumber *stays in @[@YES, @NO]) {
    [pane showApps:@{@"apps": apps}];
    NSUInteger settings = [[list.rows valueForKey:@"key"] indexOfObject:@"com.apple.Preferences"];
    NSMenu *menu = [list.documentView menuForEvent:[NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:[list pointOfRow:settings] modifierFlags:0 timestamp:0 windowNumber:pane.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
    if ([menu.delegate respondsToSelector:@selector(menuNeedsUpdate:)]) [menu.delegate menuNeedsUpdate:menu];
    NSArray *others = [apps filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"id != %@", @"com.apple.Preferences"]];
    NSArray *come = @[@{@"id": @"dev.come",
                        @"name": @"Aardvark",
                        @"own": @YES},
                      @{@"id": @"dev.come.two",
                        @"name": @"Aardwolf",
                        @"own": @YES}];
    [pane showApps:@{@"apps": [stays.boolValue ? apps : others arrayByAddingObjectsFromArray:come]}];
    NSMenuItem *quit = [menu itemWithTitle:MVWord(@"Quit")];
    [said addObject:sentBy(^{
            if (quit.target && [quit.target validateMenuItem:quit]) [NSApp sendAction:quit.action to:quit.target from:quit];
          })];
    [NSNotificationCenter.defaultCenter postNotificationName:NSMenuDidEndTrackingNotification object:menu];
    MVPump(0.05);
  }
  [pane showApps:@{@"apps": apps}];
  MVCheck(@"apps: a row's menu acts on the app it was opened for, whatever comes above it meanwhile, and on none once that has gone", [said isEqual:@[@"quit com.apple.Preferences", @""]], [said componentsJoinedByString:@" | "]);
}

/// What was done to an app is said where an install's outcome is, in its look: a quiet line over the buttons said it, and
/// the band under them the other. One that closed as it started is no success, and an install under way keeps the band.
static void checkAppsAnswer(MVWindow *window, NSArray *apps) {
  MVAppsPane *pane = window.inspector.apps;
  MVAnswerView *answer = pane.answer;
  [window.inspector showApps:@{@"apps": apps, @"note": @"Launched Settings"}];
  NSString *done = answer.said;
  BOOL calm = !answer.caution;
  [window.inspector showApps:@{@"apps": apps,
                               @"note": @"Settings closed as it started",
                               @"caution": @YES}];
  NSString *closed = answer.said;
  BOOL warned = answer.caution;
  [answer sending:@"Installing App.apk"];
  [window.inspector showApps:@{@"apps": apps, @"note": @"Quit Settings"}];
  NSString *under = answer.said;
  BOOL waits = answer.waiting;
  [answer clear];
  MVCheck(@"apps: what was done to an app is said in the band an install's outcome is, a launch that closed as a caution, and never over an install under way", [done isEqual:MVFormat(@"Launched %@", @[@"Settings"])] && calm && [closed isEqual:MVFormat(@"%@ closed as it started", @[@"Settings"])] && warned && waits && [under isEqual:@"Installing App.apk"], [NSString stringWithFormat:@"%@ (%d) | %@ (%d) | %@ (%d)", done, calm, closed, warned, under, waits]);
}

void MVCheckAppsRead(MVWindow *window) {
  [window showPane:MVPaneApps];
  checkAppsNone(window);
  NSArray *apps = @[@{@"id": @"com.apple.Preferences", @"name": @"Settings", @"version": @"1.0"},
                    @{@"id": @"dev.appdyno.fixture",
                      @"name": @"appdyno fixture",
                      @"version": @"1.4",
                      @"own": @YES}];
  // what a check before typed in the filter
  ((NSSearchField *)[window.inspector.apps valueForKey:@"_filter"]).stringValue = @"";
  [window.inspector showApps:@{@"apps": apps}];
  NSArray<MVRow *> *rows = [(MVList *)[window.inspector.apps valueForKey:@"_apps"] rows];
  NSArray *details = [rows valueForKey:@"detail"];
  // each said 1.0 after its id: a simulator gives each of its own apps that version
  MVCheck(@"apps: the person's app says its version, a system app its id alone", [details containsObject:@"dev.appdyno.fixture  ·  1.4"] && [details containsObject:@"com.apple.Preferences"], [details description]);
  for (int i = 0; i < 20 && !MVFindControl(window.inspector.apps, @"appFresh"); i++) MVPump(0.05);
  [window.nsWindow layoutIfNeeded];
  NSView *fresh = MVFindControl(window.inspector.apps, @"appFresh"), *install = MVFindControl(window.inspector.apps, @"appInstall");
  NSRect box = [fresh convertRect:fresh.bounds toView:window.inspector.apps], under = [install convertRect:install.bounds toView:window.inspector.apps];
  MVCheck(@"apps: Fresh install stands over the foot with Install at its end, at the column's edge, as wide as its words", fabs(NSMinX(box)) < 2 && NSMinY(box) > NSMaxY(under) && fabs(NSMaxX(under) - NSWidth(window.inspector.apps.bounds)) < 1 && NSWidth(box) < NSWidth(window.inspector.apps.bounds) - 20, [NSString stringWithFormat:@"%@ over %@", NSStringFromRect(box), NSStringFromRect(under)]);
  checkAppActs(window.inspector.apps);
  checkAppMenuHolds(window.inspector.apps, apps);
  checkAppsAnswer(window, apps);
  // Find, from the menu or its key: the keyboard in the filter, as a key typed anywhere else is the device's
  NSSearchField *filter = [window.inspector.apps valueForKey:@"_filter"];
  [window.nsWindow makeFirstResponder:nil];
  [window perform:@"find"];
  MVPump(0.1);
  MVCheck(@"find: with Apps shown, ⌘F puts the keyboard in its filter", filter.currentEditor != nil && window.nsWindow.firstResponder == filter.currentEditor, NSStringFromClass([window.nsWindow.firstResponder class]));
  [window.nsWindow makeFirstResponder:nil];
}
