// The Apps pane as a person reads it: a system app's row says no version of the system's, Install's checkbox stands
// under Install, at the column's edge, and ⌘F puts the keyboard in its filter.
#import "AppsPane.h"
#import "SelfTest.h"
#import "Wait.h"
#import "WindowParts.h"
#import "Words.h"

/// What the pane says where it lists no app: the apps read, or a card's words; none where it lists some.
static NSString *saysOfNone(MVAppsPane *pane) {
  MVWaitView *reading = [pane valueForKey:@"_reading"];
  NSView *card = [pane valueForKey:@"_noApps"];
  if (!reading.hidden) return [NSString stringWithFormat:@"%@%@", reading.words, reading.indicator.style == NSProgressIndicatorStyleSpinning ? @" (spinner)" : @""];
  return card.hidden ? @"" : [[pane valueForKey:@"_noAppsWords"] stringValue];
}

/// Before the first list it says the apps are being read, with a spinner, and never that there are none; a filter that
/// finds none says so by its words; a device with none of the person's says that.
static void checkAppsNone(MVWindow *window) {
  MVAppsPane *anew = [[MVAppsPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 500)];
  [anew layoutSubtreeIfNeeded];
  NSView *spins = [anew valueForKey:@"_reading"];
  NSString *first = saysOfNone(anew);
  MVCheck(@"apps: and says so at the pane's leading edge, where its list comes", NSMinX([spins convertRect:spins.bounds toView:anew]) < 3 && NSWidth(spins.frame) < 200, NSStringFromRect([spins convertRect:spins.bounds toView:anew]));
  MVCheck(@"apps: before the first list, the pane says the apps are being read, with a spinner, and not that there are none", [first isEqual:[MVWord(@"Reading apps…") stringByAppendingString:@" (spinner)"]], first);
  MVAppsPane *pane = window.inspector.apps;
  NSSearchField *filter = [pane valueForKey:@"_filter"];
  [window.inspector showApps:@{@"apps": @[@{@"id": @"dev.appdyno.fixture",
                                            @"name": @"appdyno fixture",
                                            @"own": @YES}]}];
  filter.stringValue = @"zzz";
  [NSApp sendAction:filter.action to:filter.target from:filter];
  NSString *none = saysOfNone(pane);
  filter.stringValue = @"";
  [window.inspector showApps:@{@"apps": @[]}];
  NSString *empty = saysOfNone(pane);
  MVCheck(@"apps: a filter that finds no app says so by its words, and a device with no app says it has none of yours", [none isEqual:MVFormat(@"No app matches “%@”", @[@"zzz"])] && [empty isEqual:MVWord(@"No apps of your own on this device yet. Drop a build here, or choose Install…")], [NSString stringWithFormat:@"%@ | %@", none, empty]);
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
  MVCheck(@"apps: Fresh install stands under Install, at the column's edge, as wide as its words", fabs(NSMinX(box) - NSMinX(under)) < 2 && NSWidth(box) < NSWidth(window.inspector.apps.bounds) - 20, [NSString stringWithFormat:@"%@ under %@", NSStringFromRect(box), NSStringFromRect(under)]);
  // Find, from the menu or its key: the keyboard in the filter, as a key typed anywhere else is the device's
  NSSearchField *filter = [window.inspector.apps valueForKey:@"_filter"];
  [window.nsWindow makeFirstResponder:nil];
  [window perform:@"find"];
  MVPump(0.1);
  MVCheck(@"find: with Apps shown, ⌘F puts the keyboard in its filter", filter.currentEditor != nil && window.nsWindow.firstResponder == filter.currentEditor, NSStringFromClass([window.nsWindow.firstResponder class]));
  [window.nsWindow makeFirstResponder:nil];
}
