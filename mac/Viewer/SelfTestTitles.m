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
  for (NSArray<NSString *> *pane in @[@[MVSettingsText, @"Text"], @[MVSettingsWindow, @"Window"]]) {
    [settings showPane:pane[0]];
    [wrong addObject:wrongWith(settings.window, MVWord(pane[1])) ?: @""];
  }
  [settings.window close];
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
