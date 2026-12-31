// A window's own events, sent to itself: how it is driven with no person and nothing brought forward, and how it is looked at.
#import "SendPanel.h"
#import "Viewer.h"
#import "Window.h"
#import <dlfcn.h>

// as long as a mouse's: a touch that lifts in the instant it lands is no tap to a device
static const double kClickSeconds = 0.08;

NSString *const MVClicksRefusedWhy = @"macOS lets the app this test runs under post no events (Privacy & Security, Accessibility): no click reaches a window";

BOOL MVMayClick(void) {
#ifdef MV_SELFTEST
  // a Mac that gives no leave, as a sweep started by launchd met under a tool given none, in the self test's build alone
  if (getenv("APPDYNO_VIEWER_NO_CLICKS")) return NO;
#endif
  return CGPreflightPostEventAccess();
}

void MVRealClick(NSWindow *window, NSPoint at) {
  MVRealClickHolding(window, at, 0);
}

void MVRealClickHolding(NSWindow *window, NSPoint at, CGEventFlags keys) {
  // with no leave a posted click reaches nothing, and the first puts macOS's alert before a person: none is posted
  if (!MVMayClick()) {
#ifdef MV_SELFTEST
    MVClickRefused();
#endif
    return;
  }
  // shortcut: the event record's window and the setter of its place in it are private, and a window kept off every screen
  // is under no pointer for the server to name. Tests only: if either goes, a click reaches nothing and the check fails.
  static const CGEventField kWindowOfEvent = 51;
  static int64_t clicks;
  int64_t tag = ++clicks;
  void (*setPlace)(CGEventRef, CGPoint) = dlsym(RTLD_DEFAULT, "CGEventSetWindowLocation");
  NSPoint onScreen = [window convertPointToScreen:at];
  CGPoint global = CGPointMake(onScreen.x, NSScreen.screens.firstObject.frame.size.height - onScreen.y);
  for (NSNumber *type in @[@(kCGEventLeftMouseDown), @(kCGEventLeftMouseUp)]) {
    CGEventRef click = CGEventCreateMouseEvent(NULL, type.intValue, global, kCGMouseButtonLeft);
    CGEventSetIntegerValueField(click, kWindowOfEvent, window.windowNumber);
    if (keys) CGEventSetFlags(click, keys);
    // which click it is, for the self test to know when it has come through
    CGEventSetIntegerValueField(click, kCGEventSourceUserData, tag);
    if (setPlace) setPlace(click, CGPointMake(at.x, window.frame.size.height - at.y));
    CGEventPostToPid(getpid(), click);
    CFRelease(click);
  }
#ifdef MV_SELFTEST
  MVClickHandled(tag);
#endif
}

@implementation MVWindow (Poke)

- (void)postMouse:(NSEventType)type x:(double)x y:(double)y {
  NSPoint inView = NSMakePoint(x * self.screenView.bounds.size.width, (1 - y) * self.screenView.bounds.size.height);
  NSPoint at = [self.screenView convertPoint:inView toView:nil];
  [NSApp postEvent:[NSEvent mouseEventWithType:type location:at modifierFlags:0 timestamp:0 windowNumber:self.nsWindow.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1] atStart:NO];
}

NSDictionary *MVClickAnswer(NSDictionary *answer) {
  if (![answer[@"found"] boolValue] || MVMayClick()) return answer;
  NSMutableDictionary *refused = [answer mutableCopy];
  refused[@"refused"] = MVClicksRefusedWhy;
  return refused;
}

NSDictionary *MVChooseItem(NSMenuItem *item, NSString *name) {
  BOOL enabled = item.enabled;
  if (enabled) [item.menu performActionForItemAtIndex:[item.menu indexOfItem:item]];
  return @{@"op": @"clicked",
           @"name": name,
           @"found": @YES,
           @"isIt": enabled ? @1 : @0};
}

NSDictionary *MVClickControl(NSWindow *window, NSView *_Nullable button, NSString *name) {
  // a hidden control takes no click, and one where it last stood would land on what stands there now
  if (!button.window || button.isHiddenOrHasHiddenAncestor) return @{@"op": @"clicked",
                                                                     @"name": name,
                                                                     @"found": @NO};
  [window layoutIfNeeded];
  [button scrollRectToVisible:button.bounds];
  [window displayIfNeeded];
  NSPoint at = [button convertPoint:NSMakePoint(NSMidX(button.bounds), NSMidY(button.bounds)) toView:nil];
  // the window's top view: a point in the window is a point in what it stands on
  NSView *under = [window.contentView.superview hitTest:at];
  MVRealClick(window, at);
  return MVClickAnswer(@{@"op": @"clicked",
                         @"name": name,
                         @"found": @YES,
                         @"under": NSStringFromClass(under.class) ?: @"",
                         @"isIt": @(under == button || [under isDescendantOf:button])});
}

/// A click on a control where it stands, as a mouse's: through the window's own hit testing, and no shortcut to what it does.
- (void)pokeClick:(NSString *)name {
  // laid out first: a list makes the rows it shows as it is laid out, and a click by a row's name finds it made
  [self.nsWindow layoutIfNeeded];
  if (self.inspector.networkWindow.isVisible) [self.inspector.networkWindow layoutIfNeeded];
  // a sheet holds the window's clicks while it stands, as it does a person's
  NSWindow *in = self.nsWindow.attachedSheet;
  NSView *button = in ? MVFindControl(in.contentView, name) : nil;
  // then the Network pane's own window while it shows, its sheet first, its toolbar and what it holds, a field as well:
  // before the Inspector, whose summary has a Start of the same name
  NSWindow *network = self.inspector.networkWindow;
  if (!button && network.isVisible) {
    in = network.attachedSheet ?: network;
    NSView *top = in.contentView.superview ?: in.contentView;
    button = MVFindControl(top, name) ?: MVViewNamed(top, name);
  }
  // then the Send panel's, while it stands
  NSWindow *send = self.inspector.send.panel;
  if (!button && send.isVisible) {
    in = send;
    button = MVFindControl(send.contentView, name) ?: MVViewNamed(send.contentView, name);
  }
  if (!button) {
    in = self.nsWindow;
    // a field as well as a button: a test types into one as a person does, clicked first
    button = [self.bar buttonNamed:name] ?: MVFindControl(self.nsWindow.contentView, name) ?
                                                                                           : MVViewNamed(self.nsWindow.contentView, name);
  }
  MVEmitFrom(self.screenView, MVClickControl(in, button, name));
}

/// The menu's own wiring and no click: a menu kept off every screen would open on a person's, and its loop would hold their mouse.
- (void)pokeMenu:(NSString *)name {
  NSMenu *menu = [self moreMenu];
  NSInteger at = [menu indexOfItemWithRepresentedObject:name];
  [menu update];
  BOOL found = at >= 0, enabled = found && [menu itemAtIndex:at].enabled;
  if (enabled) [menu performActionForItemAtIndex:at];
  MVEmitFrom(self.screenView, @{@"op": @"fired", @"name": name, @"found": @(found), @"enabled": @(enabled)});
}

- (void)pokeX:(double)x y:(double)y right:(BOOL)right {
  [self postMouse:right ? NSEventTypeRightMouseDown : NSEventTypeLeftMouseDown x:x y:y];
  // as long as a mouse's: a touch that lifts in the instant it lands is no tap to a device
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kClickSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [self postMouse:right ? NSEventTypeRightMouseUp : NSEventTypeLeftMouseUp x:x y:y];
  });
}

/// A button held, or drawn from one place to another, by the events a mouse sends: a step a display's tick apart.
- (void)pokeX:(double)x y:(double)y toX:(double)x2 toY:(double)y2 seconds:(double)seconds {
  [self postMouse:NSEventTypeLeftMouseDown x:x y:y];
  int steps = x == x2 && y == y2 ? 0 : MAX(1, (int)(seconds / 0.016));
  for (int i = 1; i <= steps; i++) {
    double at = (double)i / steps;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(at * seconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      [self postMouse:NSEventTypeLeftMouseDragged x:x + (x2 - x) * at y:y + (y2 - y) * at];
    });
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)((seconds + 0.02) * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [self postMouse:NSEventTypeLeftMouseUp x:x2 y:y2];
  });
}

- (void)snapshot:(NSString *)file screen:(BOOL)screen then:(void (^)(BOOL ok))then {
  NSView *view = self.screenView;
  MVWriteWindowLater(self.nsWindow, screen ? [view convertRect:view.bounds toView:nil] : NSZeroRect, file, then);
}

/// The pointer over the picture: a window kept behind has no pointer to track.
- (void)pokeHoverX:(double)x y:(double)y {
  NSView *view = self.screenView;
  NSPoint at = [view convertPoint:NSMakePoint(x * view.bounds.size.width, (1 - y) * view.bounds.size.height) toView:nil];
  [view mouseMoved:[NSEvent mouseEventWithType:NSEventTypeMouseMoved location:at modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:self.nsWindow.windowNumber context:nil eventNumber:0 clickCount:0 pressure:0]];
}

- (void)pokeButton:(NSString *)name {
  [(MVView *)self.screenView pressButton:name];
}

- (void)pokeText:(NSString *)text {
  // what a keyboard's letters end in: a window kept behind is never the key window, so no real key gets this far
  [(MVView *)self.screenView typeText:text];
}

- (void)pokeKey:(NSString *)characters {
  NSEvent *e = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:self.nsWindow.windowNumber context:nil characters:characters charactersIgnoringModifiers:characters isARepeat:NO keyCode:0];
  // to the window itself: this app need not be the active one for an acceptance run
  [self.nsWindow sendEvent:e];
}

@end
