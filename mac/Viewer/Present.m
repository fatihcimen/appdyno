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

/// The views under `view` a key may stop at, but those already taken: a table is one stop, as its rows are the arrows'.
static void stopsIn(NSView *view, NSMutableArray<NSView *> *stops, NSMutableSet<NSView *> *taken) {
  if (view.hidden || [taken containsObject:view]) return;
  [taken addObject:view];
  // a scroll view is no stop of its own: linked beside the view it shows, it left no way back past the two
  BOOL scrolls = [view isKindOfClass:NSScrollView.class] && ((NSScrollView *)view).documentView.acceptsFirstResponder;
  if (!scrolls && (view.acceptsFirstResponder || [view isKindOfClass:NSControl.class])) [stops addObject:view];
  if ([view isKindOfClass:NSTableView.class]) return;
  for (NSView *sub in view.subviews) stopsIn(sub, stops, taken);
}

/// The key view loop through `parts` in turn, each part's stops in rows from the top, each row from the left: a row's
/// controls share a middle, whatever their heights. AppKit skips a stop that cannot take the keyboard now, as a button is
/// without Full Keyboard Access.
static void loopKeys(NSArray<NSView *> *parts) {
  NSMutableArray<NSView *> *all = [NSMutableArray array];
  NSMutableSet<NSView *> *taken = [NSMutableSet set];
  for (NSView *part in parts) {
    NSMutableArray<NSView *> *stops = [NSMutableArray array];
    stopsIn(part, stops, taken);
    [stops sortUsingComparator:^NSComparisonResult(NSView *a, NSView *b) {
      NSRect one = [a convertRect:a.bounds toView:nil], two = [b convertRect:b.bounds toView:nil];
      double rowOne = round(NSMidY(one) / 4), rowTwo = round(NSMidY(two) / 4);
      if (rowOne != rowTwo) return rowOne > rowTwo ? NSOrderedAscending : NSOrderedDescending;
      return [@(NSMinX(one)) compare:@(NSMinX(two))];
    }];
    [all addObjectsFromArray:stops];
  }
  for (NSUInteger i = 0; i < all.count; i++) all[i].nextKeyView = all[(i + 1) % all.count];
}

/// What an undo or a redo takes back, named in the window's words.
static NSString *undoTitle(BOOL undo, NSUndoManager *deeds) {
  NSString *name = undo ? deeds.undoActionName : deeds.redoActionName;
  if (!name.length) return MVWord(undo ? @"Undo" : @"Redo");
  return MVFormat(undo ? @"Undo %@" : @"Redo %@", @[MVWord(name)]);
}

@implementation MVOffscreenWindow
@synthesize offscreen = _offscreen, poses = _poses;

// Without explicit bounds AppKit derives the Split View limits from the entire
// constraint tree after events in the key window, even when its size hasn't changed.
- (void)allowContentFrom:(NSSize)minimum {
  self.contentMinSize = minimum;
  self.minFullScreenContentSize = minimum;
  self.maxFullScreenContentSize = NSMakeSize(100000, 100000);
}

// the loop is laid again at each key, as a pane changes its parts
- (void)loopKeys {
  if ([self.delegate respondsToSelector:@selector(keyParts)]) loopKeys([(id<MVKeyParts>)self.delegate keyParts]);
}
- (void)selectNextKeyView:(nullable id)sender {
  [self loopKeys];
  [super selectNextKeyView:sender];
}
- (void)selectPreviousKeyView:(nullable id)sender {
  [self loopKeys];
  [super selectPreviousKeyView:sender];
}
- (void)selectKeyViewFollowingView:(NSView *)view {
  [self loopKeys];
  [super selectKeyViewFollowingView:view];
}
- (void)selectKeyViewPrecedingView:(NSView *)view {
  [self loopKeys];
  [super selectKeyViewPrecedingView:view];
}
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

/// AppKit says Enter or Exit Full Screen, and what Edit › Undo takes back, in its own language, which is English in a
/// viewer run from a package, with no bundle to say what it speaks: the window's words say them in the app's.
- (BOOL)validateMenuItem:(NSMenuItem *)item {
  BOOL valid = [super validateMenuItem:item];
  if (item.action == @selector(toggleFullScreen:)) item.title = MVWord(self.styleMask & NSWindowStyleMaskFullScreen ? @"Exit Full Screen" : @"Enter Full Screen");
  BOOL undo = item.action == NSSelectorFromString(@"undo:");
  if (undo || item.action == NSSelectorFromString(@"redo:")) item.title = undoTitle(undo, self.firstResponder.undoManager ?: self.undoManager);
  return valid;
}
@end

BOOL MVSeen(NSView *view) {
  NSWindow *window = view.window;
  if (!window.isVisible || view.isHiddenOrHasHiddenAncestor) return NO;
  id<MVKeptBehind> kept = [window conformsToProtocol:@protocol(MVKeptBehind)] ? (id<MVKeptBehind>)window : nil;
  return kept.offscreen || (window.occlusionState & NSWindowOcclusionStateVisible);
}

/// How near a screen is no place for a window kept off them all: one that grows would reach it.
static const CGFloat kNear = 10000;

NSRect MVKeptOffFrame(NSRect frame) {
  for (NSScreen *screen in NSScreen.screens)
    if (NSIntersectsRect(frame, NSInsetRect(screen.frame, -kNear, -kNear))) return (NSRect){{MVOffscreenAt, MVOffscreenAt}, frame.size};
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
