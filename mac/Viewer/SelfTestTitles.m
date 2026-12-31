// The titles the app draws itself: the Network window's, a request's own, Send's and Settings' say which device or page
// a window is of, and each is read with the window behind others, where the system's own fades to 2:1. And what the
// searches ask for while they are empty.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "SendPanel.h"
#import "SettingsParts.h"
#import "Words.h"

/// The title of a window as the app draws it, over what it holds.
static NSView *_Nullable titleOf(NSWindow *window) {
  [window layoutIfNeeded];
  return MVViewNamed(window.contentView.superview, @"windowTitle");
}

static NSString *wordsOf(NSView *title) {
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (NSTextField *line in ((NSStackView *)title).arrangedSubviews)
    if (!line.hidden) [lines addObject:line.stringValue];
  return [lines componentsJoinedByString:@" / "];
}

/// What stands where the title does, outside what the window holds: a button of its toolbar, or the system's own title,
/// which may keep its line but is not seen.
static NSString *_Nullable laidOver(NSView *title, NSView *view, NSWindow *window) {
  if (view == title || view == window.contentView || view.hidden || view.alphaValue == 0) return nil;
  BOOL counts = [view isKindOfClass:NSTextField.class] || [view.className isEqual:@"NSToolbarItemViewer"];
  if (counts && ![title isDescendantOf:view] && NSIntersectsRect([view convertRect:view.bounds toView:nil], [title convertRect:title.bounds toView:nil])) return view.className;
  for (NSView *part in view.subviews) {
    NSString *found = laidOver(title, part, window);
    if (found) return found;
  }
  return nil;
}

/// What is wrong with a window's title: words other than its own, the system's beside them, cut, or hard to read in
/// light or dark. None of these windows is ever in front here.
static NSString *_Nullable wrongWith(NSWindow *window, NSString *want) {
  NSView *title = titleOf(window);
  if (!title || title.isHiddenOrHasHiddenAncestor) return [NSString stringWithFormat:@"none for %@", want];
  NSString *over = laidOver(title, window.contentView.superview, window);
  if (over) return [NSString stringWithFormat:@"%@ over “%@”", over, want];
  if (![wordsOf(title) isEqual:want] || !window.title.length || ![want hasPrefix:window.title]) return [NSString stringWithFormat:@"“%@” for %@", wordsOf(title), want];
  for (NSTextField *line in ((NSStackView *)title).arrangedSubviews)
    if (!line.hidden && line.intrinsicContentSize.width > NSWidth(line.frame) + 1) return [NSString stringWithFormat:@"“%@” cut at %.0f", line.stringValue, NSWidth(line.frame)];
  NSAppearance *was = window.appearance;
  NSString *faint = nil;
  for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua]) {
    window.appearance = [NSAppearance appearanceNamed:look];
    // the bar's own views take a look in a turn of the app's own, after the window has it
    MVPump(0.05);
    [window displayIfNeeded];
    for (NSView *line in ((NSStackView *)title).arrangedSubviews) {
      double reads = line.hidden ? 21 : MVReadsAlone(line);
      if (reads < 4.5) faint = [NSString stringWithFormat:@"“%@” at %.2f in %@", ((NSTextField *)line).stringValue, reads, look];
    }
  }
  window.appearance = was;
  return faint;
}

static void checkNetwork(NSMutableArray<NSString *> *wrong) {
  MVInspector *inspector = [[MVInspector alloc] initWithFrame:NSMakeRect(0, 0, 320, 600) target:NSApp];
  MVNetworkSide *side = [MVNetworkSide new];
  MVNetworkPane *pane = side.pane;
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [inspector addSubview:side];
  inspector.deviceName = @"Pixel 9 Pro XL";
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1240, 600)];
  NSMutableDictionary *m = [MVNetworkProbing(@[MVNetworkRequest(7, @"GET", @"https://a.test/x", 200, 3)]) mutableCopy];
  m[@"app"] = @"Shop";
  [pane show:m];
  MVPump(0.1);
  [wrong addObject:wrongWith(pane.home, [@"Shop / Pixel 9 Pro XL · " stringByAppendingString:MVWord(@"In-App Capture")]) ?: @""];
  // it stands before all else in the bar, by the window's buttons, and cannot be taken off
  NSView *title = titleOf(pane.home), *zoom = [pane.home standardWindowButton:NSWindowZoomButton];
  double gap = NSMinX([title convertRect:title.bounds toView:nil]) - NSMaxX([zoom convertRect:zoom.bounds toView:nil]);
  NSSet *held = [(id<NSToolbarDelegate>)pane toolbarImmovableItemIdentifiers:pane.home.toolbar];
  if (gap < 0 || gap > 90 || ![held containsObject:@"networkTitle"]) [wrong addObject:[NSString stringWithFormat:@"%.0f past the buttons, held %@", gap, held]];
  [pane act:@"networkRequestWindow" on:@"7" in:pane.home];
  MVPump(0.05);
  NSWindow *own = [[pane valueForKey:@"requestWindows"] objectForKey:@"7"];
  [wrong addObject:wrongWith(own, @"GET /x / a.test") ?: @""];
  [own close];
  [pane leaveHome];
}

/// Each says its device or its page, and says the next one as it changes.
static void checkOthers(NSMutableArray<NSString *> *wrong) {
  MVWindow *window = MVPushWindow(nil);
  window.inspector.deviceName = @"Pixel 9 Pro XL";
  [window.inspector.send show:MVPaneLinks focus:NO];
  NSPanel *panel = window.inspector.send.panel;
  [wrong addObject:wrongWith(panel, MVFormat(@"Send to %@", @[@"Pixel 9 Pro XL"])) ?: @""];
  [window.inspector closeSend];
  MVSettings *settings = MVSettings.shared;
  [settings show];
  for (NSArray<NSString *> *pane in @[@[MVSettingsGeneral, @"General"], @[MVSettingsWindow, @"Window"]]) {
    [settings showPane:pane[0]];
    [wrong addObject:wrongWith(settings.window, MVWord(pane[1])) ?: @""];
  }
  [settings.window close];
  // made here as a copy run by npm has it, whose daily look cannot be turned off: the next to open it makes its own
  [settings setValue:nil forKey:@"window"];
}

static void checkSearches(void) {
  MVHub *hub = MVOpenHub(NO);
  MVNetworkPane *pane = [MVNetworkPane new];
  NSSearchField *devices = [hub valueForKey:@"_search"], *requests = [pane.filter valueForKey:@"_field"];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray *one in @[@[devices, @"Search Devices"], @[requests, @"Search"]]) {
    NSAttributedString *says = ((NSSearchField *)one[0]).placeholderAttributedString;
    NSColor *ink = says.length ? [says attribute:NSForegroundColorAttributeName atIndex:0 effectiveRange:NULL] : nil;
    if (![says.string isEqual:MVWord(one[1])] || !ink || ![MVColorParts(ink) isEqual:MVColorParts(MVQuietColor())]) [wrong addObject:[NSString stringWithFormat:@"%@ in %@", says.string, ink]];
  }
  MVCheck(@"titles: what the searches of the hub and of the Network window ask for is in the app's quiet ink, not the system's fainter one", !wrong.count, [wrong componentsJoinedByString:@"; "]);
  [hub.room.window orderOut:nil];
}

/// The bar measures each item's view as it is made: one of no size, as a title with no name yet, was a warning each run.
static void checkBarSizes(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"x",
                      @"look": @{@"controls": @[@"home", @"lock"]}}];
  MVToolbar *bar = [window valueForKey:@"_bar"];
  NSToolbar *toolbar = [bar toolbar];
  NSMutableArray<NSString *> *unsized = [NSMutableArray array];
  for (NSString *name in [bar toolbarDefaultItemIdentifiers:toolbar]) {
    NSToolbarItem *item = [bar toolbar:toolbar itemForItemIdentifier:name willBeInsertedIntoToolbar:NO];
    NSArray<NSToolbarItem *> *items = item ? @[item] : @[];
    if ([item isKindOfClass:NSToolbarItemGroup.class]) items = ((NSToolbarItemGroup *)item).subitems;
    for (NSToolbarItem *one in items) {
      NSSize size = one.view.fittingSize;
      if (one.view && (size.width <= 0 || size.height <= 0)) [unsized addObject:one.itemIdentifier];
    }
  }
  MVCheck(@"bar: each item's view has its size as it is made, the title with no name yet too", !unsized.count, [unsized componentsJoinedByString:@"|"]);
}

/// The bar measures its title before the device has told its name: a name that comes later has its room all the same, and
/// a long one has the room the bar leaves before the capsule, and no more.
static void checkBarTitle(NSString *check, NSDictionary *device, NSSize size) {
  MVHub *hub = MVOpenHub(YES);
  [hub show:@{@"devices": @[device],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *window = [[MVWindow alloc] initInRoom:hub.room];
  window.behind = YES;
  [window configure:@{@"title": @"emulator-5554",
                      @"stage": @"emulator-5554",
                      @"look": @{@"frame": @{@"platform": @"android"}, @"controls": @[@"back", @"home", @"appSwitch", @"lock"]}}];
  [window setPicture:CGSizeMake(1080, 2400)];
  [window useToolbar];
  [hub.room.window setContentSize:size];
  [hub.room.window layoutIfNeeded];
  MVPump(0.3);
  MVTapEmits(nil);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  NSTextField *about = nil;
  for (NSString *key in @[@"_name", @"_about"]) {
    NSTextField *words = [[window valueForKey:@"_bar"] valueForKey:key];
    about = words;
    CGFloat needs = [words.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width;
    if (!words.window || NSWidth(words.frame) + 1 < needs) [cut addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f)", words.stringValue, NSWidth(words.frame), needs]];
  }
  NSView *capsule = [window.bar buttonNamed:@"status"];
  double titleEnd = NSMaxX([about convertRect:about.bounds toView:nil]), capsuleStart = NSMinX([capsule convertRect:capsule.bounds toView:nil]);
  MVCheck(check, !cut.count && titleEnd <= capsuleStart, [NSString stringWithFormat:@"%@; the title ends at %.0f, the capsule starts at %.0f", [cut componentsJoinedByString:@"|"], titleEnd, capsuleStart]);
  [window leave];
  [hub.room.window orderOut:nil];
}

/// A device shut down has no capsule over it, and its long name has the room to the bar's end all the same.
static void checkBareTitle(void) {
  MVHub *hub = MVOpenHub(YES);
  NSString *name = @"Pixel 9 Pro XL of the example lane, made for a long title";
  [hub show:@{@"devices": @[@{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"name": name, @"kind": @"emulator", @"state": @"stopped", @"platform": @"android", @"model": @"Pixel 9 Pro XL", @"detail": name}],
              @"kinds": @[@{@"kind": @"emulator"}]}];
  MVTapEmits(^(__unused NSDictionary *message){});
  [hub poke:@{@"id": @"emulator-5554"}];
  [hub.room.window setContentSize:NSMakeSize(1600, 1000)];
  [hub.room.window layoutIfNeeded];
  MVPump(0.3);
  MVTapEmits(nil);
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSString *key in @[@"_name", @"_about"]) {
    NSTextField *words = [[hub valueForKey:@"_bare"] valueForKey:key];
    CGFloat needs = [words.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)].width;
    if (!words.hidden && (!words.window || NSWidth(words.frame) + 1 < needs)) [cut addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f)", words.stringValue, NSWidth(words.frame), needs]];
  }
  MVCheck(@"bar: a device shut down, with no capsule, has the room for its long name", !cut.count, [cut componentsJoinedByString:@"|"]);
  [hub.room.window orderOut:nil];
}

void MVCheckBarTitles(void) {
  checkBarSizes();
  checkBarTitle(@"bar: a name that comes after the bar was made is whole where the bar has the room", @{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"name": @"appdyno-example-1", @"kind": @"emulator", @"state": @"running", @"platform": @"android", @"model": @"Pixel 7", @"detail": @"Pixel 7"}, NSMakeSize(1240, 820));
  checkBareTitle();
  checkBarTitle(@"bar: a long name and system have the room the bar leaves before the capsule", @{@"id": @"emulator-5554", @"serial": @"emulator-5554", @"name": @"Pixel 9 Pro XL of the example lane, made for a long title", @"kind": @"emulator", @"state": @"running", @"platform": @"android", @"model": @"Pixel 9 Pro XL", @"detail": @"Pixel 9 Pro XL"}, NSMakeSize(1600, 1000));
}

void MVCheckTitles(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSMutableArray<NSString *> *wrong = [NSMutableArray array];
    checkNetwork(wrong);
    checkOthers(wrong);
    [wrong removeObject:@""];
    MVCheck([NSString stringWithFormat:@"titles: the Network window, a request's own, Send and Settings each say their title whole, read at 4.5:1 with the window behind others, in light and dark, in %@", turkish.boolValue ? @"Turkish" : @"English"], !wrong.count, [wrong componentsJoinedByString:@"; "]);
  }
  MVTestTurkish(NO);
  checkSearches();
}
