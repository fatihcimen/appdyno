// How a window shows itself: kept off every screen for a test, in front, or with the keyboard, which only a person gives
// it, by `--focus` or a command of the app's own, or a click.
#import "Present.h"
#import "Place.h"
#import "Words.h"

/// The window kept behind that last came to pose as key, while it does.
static __weak NSWindow *gPosing;

NSWindow *_Nullable MVKeyWindow(void) {
  return NSApp.keyWindow ?: gPosing;
}

@implementation MVOffscreenWindow
@synthesize offscreen = _offscreen, poses = _poses;
- (void)setPoses:(BOOL)poses {
  _poses = poses;
  if (poses) gPosing = self;
  else if (gPosing == self) gPosing = nil;
}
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

- (void)setFrame:(NSRect)frame display:(BOOL)display {
  [super setFrame:self.offscreen ? MVKeptOffFrame(frame) : frame display:display];
}

/// AppKit brings a window onto a screen for the sheet it begins to show on it: one kept off every screen goes back, and
/// its sheet with it, where a test's alert stood on the person's screen.
- (void)beginSheet:(NSWindow *)sheet completionHandler:(void (^_Nullable)(NSModalResponse))handler {
  BOOL kept = self.offscreen;
  [super beginSheet:sheet completionHandler:handler];
  if (kept) [self setFrameOrigin:NSMakePoint(MVOffscreenAt, MVOffscreenAt)];
}

- (void)beginCriticalSheet:(NSWindow *)sheet completionHandler:(void (^_Nullable)(NSModalResponse))handler {
  BOOL kept = self.offscreen;
  [super beginCriticalSheet:sheet completionHandler:handler];
  if (kept) [self setFrameOrigin:NSMakePoint(MVOffscreenAt, MVOffscreenAt)];
}

/// AppKit says Enter or Exit Full Screen in its own language: the window's words say it in the app's.
- (BOOL)validateMenuItem:(NSMenuItem *)item {
  BOOL valid = [super validateMenuItem:item];
  if (item.action == @selector(toggleFullScreen:)) item.title = MVWord(self.styleMask & NSWindowStyleMaskFullScreen ? @"Exit Full Screen" : @"Enter Full Screen");
  return valid;
}
@end

NSRect MVKeptOffFrame(NSRect frame) {
  for (NSScreen *screen in NSScreen.screens)
    if (NSIntersectsRect(frame, screen.frame)) return (NSRect){{MVOffscreenAt, MVOffscreenAt}, frame.size};
  return frame;
}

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
