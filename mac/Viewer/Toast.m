// The one toast of a window: where it stands, how long, and what holds it. Its clock is one timer that fires once, at its
// end, and none while the pointer rests on it; its place is a few constraints, made again only as a banner comes.
#import "Toast.h"
#import "FirstRun.h"
#import "Place.h"
#import "Words.h"

/// How long a result stands, unless the pointer rests on it: long enough to be read twice, and gone before it is in the way.
static const NSTimeInterval kStands = 7;
/// What it stands at least once the pointer leaves it: a person who read it and looked away has time to look back.
static const NSTimeInterval kAfterPointer = 3;
static const double kGap = 10, kSide = 16, kWidest = 440, kBetween = 10, kFadeSeconds = 0.2, kDropSeconds = 0.35, kDropFrom = 8;

/// Where a window's toast stands: the view of its content where it is split, as the hub's room and a device's own window
/// are, past a sidebar and short of an Inspector; else its one view, as the Network window's.
static NSView *_Nullable hostOf(NSWindow *window) {
  NSViewController *content = window.contentViewController;
  if ([content isKindOfClass:NSSplitViewController.class])
    for (NSSplitViewItem *item in ((NSSplitViewController *)content).splitViewItems)
      if (item.behavior == NSSplitViewItemBehaviorDefault) return item.viewController.view;
  return window.contentView;
}

/// The banners that stand in `view` now, a few levels down: the hub's note is the room's own, and a device's banner stands
/// in its stage, inside its root.
static void bannersIn(NSView *view, int depth, NSMutableArray<NSView *> *found) {
  for (NSView *child in view.subviews) {
    if (child.hidden || [child isKindOfClass:MVToastView.class]) continue;
    if ([child.identifier isEqual:MVBannerName]) [found addObject:child];
    else if (depth > 1) bannersIn(child, depth - 1, found);
  }
}

@implementation MVToastView {
  NSTimer *_timer;
  /// What was left of its time as the pointer came onto it.
  NSTimeInterval _rest;
  NSArray<NSLayoutConstraint *> *_placed;
  dispatch_block_t _act;
}

- (instancetype)initWithWords:(NSString *)words action:(nullable NSString *)action act:(nullable dispatch_block_t)act waits:(BOOL)waits {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _words = [words copy];
    _act = [act copy];
    self.identifier = @"toast";
    self.translatesAutoresizingMaskIntoConstraints = NO;
    self.wantsLayer = YES;
    NSView *said;
    if (waits) {
      _wait = MVNewWait(MVStyleBody, kWidest);
      _wait.words = words;
      said = _wait;
    } else {
      NSTextField *field = MVWrappedText(@"", MVStyleBody);
      field.maximumNumberOfLines = 0;
      // its caller said it in the Mac's language, a file's or an app's name in it as it is
      MVHoldContent(field);
      MVWrapsAtItsWidth(field, kWidest);
      field.stringValue = words;
      said = field;
    }
    NSStackView *line = [NSStackView stackViewWithViews:@[said]];
    line.spacing = kBetween;
    line.alignment = NSLayoutAttributeCenterY;
    if (action) {
      _action = MVPlaceButton(action, @"toastAction", self, @selector(acted:));
      // a click on it leaves the keyboard where it was, with the device or the pane a person types in
      _action.refusesFirstResponder = YES;
      [line addArrangedSubview:_action];
    }
    MVPinEdges(MVNote(line), self);
    self.accessibilityElement = YES;
    self.accessibilityRole = NSAccessibilityGroupRole;
    self.accessibilityLabel = words;
    // always, as these windows are seldom the key one: the pointer on it holds it wherever the keyboard is
    [self addTrackingArea:[[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect owner:self userInfo:nil]];
  }
  return self;
}

- (void)dealloc {
  [_timer invalidate];
}

- (void)stand {
  NSView *host = self.superview;
  if (!host) return;
  [NSLayoutConstraint deactivateConstraints:_placed ?: @[]];
  NSLayoutGuide *safe = host.safeAreaLayoutGuide;
  // as high as it may stand: under the toolbar, and below each banner; a banner that goes takes its constraint with it,
  // and the toast rises to the toolbar again
  NSLayoutConstraint *high = [self.topAnchor constraintEqualToAnchor:safe.topAnchor constant:kGap];
  high.priority = NSLayoutPriorityDefaultLow;
  NSMutableArray<NSLayoutConstraint *> *placed = [NSMutableArray arrayWithArray:@[
    high,
    [self.topAnchor constraintGreaterThanOrEqualToAnchor:safe.topAnchor
                                                constant:kGap],
    [self.centerXAnchor constraintEqualToAnchor:safe.centerXAnchor],
    [self.widthAnchor constraintLessThanOrEqualToAnchor:safe.widthAnchor
                                               constant:-2 * kSide],
  ]];
  NSMutableArray<NSView *> *banners = [NSMutableArray array];
  bannersIn(host, 3, banners);
  for (NSView *banner in banners) [placed addObject:[self.topAnchor constraintGreaterThanOrEqualToAnchor:banner.bottomAnchor constant:kGap]];
  _placed = placed;
  [NSLayoutConstraint activateConstraints:placed];
}

/// In where it stands, as a new view arrives: a fade, and a short drop from under the toolbar for a person who has not
/// asked for less motion. Spoken once.
- (void)arrive {
  [self stand];
  MVFade(self.layer, 0, 1, kFadeSeconds);
  if (MVMoves()) {
    CABasicAnimation *drop = MVSpring(@"transform.translation.y", kDropSeconds, 0);
    drop.fromValue = @(kDropFrom);
    drop.toValue = @0;
    [self.layer addAnimation:drop forKey:@"drop"];
  }
  MVAnnounce(_words);
}

- (void)setEnds:(nullable NSDate *)ends {
  _ends = [ends copy];
  [self arm];
}

/// Its one timer, at its end: none while the pointer holds it, none for a wait, none once gone.
- (void)arm {
  [_timer invalidate];
  _timer = nil;
  if (!_ends || _held || _gone) return;
  __weak MVToastView *weak = self;
  _timer = [NSTimer timerWithTimeInterval:MAX(_ends.timeIntervalSinceNow, 0)
                                  repeats:NO
                                    block:^(__unused NSTimer *timer) {
                                      [weak leave];
                                    }];
  _timer.tolerance = 0.2;
  [NSRunLoop.mainRunLoop addTimer:_timer forMode:NSRunLoopCommonModes];
}

- (void)mouseEntered:(NSEvent *)event {
  if (_held) return;
  _held = YES;
  _rest = _ends ? MAX(_ends.timeIntervalSinceNow, 0) : 0;
  [self arm];
}

- (void)mouseExited:(NSEvent *)event {
  if (!_held) return;
  _held = NO;
  if (_ends) self.ends = [NSDate dateWithTimeIntervalSinceNow:MAX(_rest, kAfterPointer)];
}

- (void)leave {
  if (_gone) return;
  _gone = YES;
  [_timer invalidate];
  _timer = nil;
  if (!MVMoves() || !self.window) return [self removeFromSuperview];
  MVFade(self.layer, 1, 0, kFadeSeconds);
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kFadeSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [self removeFromSuperview];
  });
}

/// What it names, done: it has said what it had to, and goes.
- (void)acted:(id)sender {
  dispatch_block_t act = _act;
  [self leave];
  if (act) act();
}

@end

MVToastView *MVToastOf(NSWindow *window) {
  NSView *host = window ? hostOf(window) : nil;
  for (NSView *view in host.subviews.reverseObjectEnumerator)
    if ([view isKindOfClass:MVToastView.class] && !((MVToastView *)view).gone) return (MVToastView *)view;
  return nil;
}

/// In its window's host, in place of the toast there: nil where the window has none.
static MVToastView *_Nullable shown(NSWindow *_Nullable window, MVToastView *toast) {
  NSView *host = window ? hostOf(window) : nil;
  if (!host) return nil;
  [MVToastOf(window) leave];
  [host addSubview:toast];
  [toast arrive];
  return toast;
}

MVToastView *MVToast(NSWindow *window, NSString *words, NSString *action, dispatch_block_t act) {
  MVToastView *toast = shown(window, [[MVToastView alloc] initWithWords:words action:action act:act waits:NO]);
  toast.ends = [NSDate dateWithTimeIntervalSinceNow:kStands];
  return toast;
}

MVToastView *MVToastSaved(NSWindow *window, NSString *words, NSString *file) {
  NSString *path = [file copy];
  // a HAR, a flow or a report saved is a file File › Open… opens: the hub's tip of it may come
  if ([@[@"har", @"flow", @"html"] containsObject:path.pathExtension.lowercaseString]) MVFirstRunMeet(@"madeFile");
  MVToastView *toast = MVToast(window, words, @"Show in Finder", ^{
    // a window kept behind for a test only notes it: nothing opens on the Mac of the person it runs on
    if (MVPlaceIsBehind()) return MVOpenOutside(path);
    [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:path]]];
  });
  toast.action.toolTip = [NSString stringWithFormat:@"%@\n%@", MVWord(@"Show in Finder"), path.stringByAbbreviatingWithTildeInPath];
  return toast;
}

MVToastView *MVToastWaiting(NSWindow *window, NSString *words, NSString *name) {
  MVToastView *toast = [[MVToastView alloc] initWithWords:words action:nil act:nil waits:YES];
  toast.identifier = name;
  // its time from now: past 3 s it says how long it has waited
  toast.wait.since = NSDate.date;
  return shown(window, toast);
}
