// The finish of the parts every window shares, drawn and measured: where the light on a device falls from, what a button
// that cannot be pressed looks like, and words that stand whole and in the size a person chose.
#import "SelfTestFinish.h"
#import "Choices.h"
#import "List.h"
#import "Place.h"
#import "Window.h"
#import "WindowParts.h"

/// The bar of a device's own window has no line of a sidebar it does not have, and its name stands by its buttons.
static void checkOwnBar(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"Pixel 9 Pro XL"}];
  [window.nsWindow setContentSize:NSMakeSize(1240, 820)];
  MVPump(0.3);
  NSView *title = [window.bar valueForKey:@"_lines"], *zoom = [window.nsWindow standardWindowButton:NSWindowZoomButton];
  double gap = NSMinX([title convertRect:title.bounds toView:nil]) - NSMaxX([zoom convertRect:zoom.bounds toView:nil]);
  BOOL line = [[window.nsWindow.toolbar.items valueForKey:@"itemIdentifier"] containsObject:NSToolbarSidebarTrackingSeparatorItemIdentifier];
  MVCheck(@"toolbar: a device's own window has no sidebar's line, and its name stands by the window's buttons", !line && gap > 0 && gap < 40, [NSString stringWithFormat:@"line %@, %.0f points past the buttons", line ? @"yes" : @"no", gap]);
  [window.nsWindow orderOut:nil];
}

void MVCheckFinish(void) {
  checkOwnBar();
}
