// How a window shows itself: kept off every screen for a test, in front, or with the keyboard, which only a person gives
// it, by `--focus` or a command of the app's own, or a click.
#import "Present.h"
#import "Place.h"

@implementation MVOffscreenWindow
@synthesize offscreen = _offscreen, poses = _poses;
- (NSRect)constrainFrameRect:(NSRect)rect toScreen:(NSScreen *)screen {
  return self.offscreen ? rect : [super constrainFrameRect:rect toScreen:screen];
}
- (BOOL)isKeyWindow {
  return self.poses || super.isKeyWindow;
}
- (BOOL)isMainWindow {
  return self.poses || super.isMainWindow;
}

- (void)sendEvent:(NSEvent *)event {
  if (event.type == NSEventTypeLeftMouseDown || event.type == NSEventTypeRightMouseDown || event.type == NSEventTypeOtherMouseDown) self.personHere = YES;
  [super sendEvent:event];
}

- (void)resignKeyWindow {
  [super resignKeyWindow];
  self.personHere = NO;
}
@end

MVShow MVShowOf(BOOL focus, BOOL behind) {
  if (behind) return MVShowBehind;
  return focus ? MVShowFocused : MVShowFront;
}

BOOL MVShortcutMayAct(NSEvent *_Nullable current, MVOffscreenWindow *window) {
  return current.type != NSEventTypeKeyDown || window.personHere;
}

void MVPresent(NSWindow *window, MVShow how) {
  id<MVKeptBehind> kept = [window conformsToProtocol:@protocol(MVKeptBehind)] ? (id<MVKeptBehind>)window : nil;
  switch (how) {
    case MVShowBehind:
      // AppKit grows a window in as it is ordered in, and the window server's picture of it was a step of that, 4 to
      // 12 px short, for 0.15 s
      window.animationBehavior = NSWindowAnimationBehaviorNone;
      kept.offscreen = YES;
      [window setFrameOrigin:NSMakePoint(MVOffscreenAt, MVOffscreenAt)];
      [window orderBack:nil];
      break;
    case MVShowFront:
      [window orderFrontRegardless];
      break;
    case MVShowFocused:
      if ([window isKindOfClass:MVOffscreenWindow.class]) ((MVOffscreenWindow *)window).personHere = YES;
      NSApp.activationPolicy = NSApplicationActivationPolicyRegular;
      __attribute__((fallthrough));
    case MVShowAsked:
      // nothing a test keeps behind can be key, nor comes forward for it
      if (kept.offscreen) {
        kept.poses = YES;
        break;
      }
      [window makeKeyAndOrderFront:nil];
      if (how == MVShowFocused) [NSApp activateIgnoringOtherApps:YES];
      break;
  }
}
