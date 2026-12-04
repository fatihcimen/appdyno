// The Apps pane as a person reads it: a system app's row says no version of the system's, and Install's checkbox
// stands under Install, at the column's edge.
#import "AppsPane.h"
#import "SelfTest.h"
#import "WindowParts.h"

void MVCheckAppsRead(MVWindow *window) {
  [window showPane:MVPaneApps];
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
}
