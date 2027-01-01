// Link and Push, beside a device: a panel to each device's Inspector, whose panes it shows. What they send names the
// Inspector's device, and what the parent answers reaches them through it, as it did while they stood in it.
#import "SendPanel.h"
#import "Defaults.h"
#import "Network.h"
#import "Place.h"
#import "Window.h"
#import "WindowTitle.h"
#import "Words.h"

/// The most the panel takes by itself, which a list longer than it scrolls in; the room round what it holds; and how long
/// it grows as links are kept.
static const double kMost = 440, kInset = 16, kGap = 8, kGrows = 0.18;

/// The panes it holds, in the order their segments stand.
static const NSInteger kSends[] = {MVPaneLinks, MVPanePush};
enum { kSendCount = sizeof kSends / sizeof kSends[0] };

BOOL MVSendsFrom(NSInteger pane) {
  return pane == MVPaneLinks || pane == MVPanePush;
}

/// Kept off every screen for a test, as its device's window is: the system would bring it back onto one. Given the
/// keyboard there, it stands as key until it would lose it.
@interface MVSendWindow : NSPanel <MVKeptBehind>
@end

@implementation MVSendWindow
@synthesize offscreen = _offscreen, poses = _poses;
- (NSRect)constrainFrameRect:(NSRect)rect toScreen:(nullable NSScreen *)screen {
  return self.offscreen ? rect : [super constrainFrameRect:rect toScreen:screen];
}
- (void)setFrame:(NSRect)frame display:(BOOL)display {
  [super setFrame:self.offscreen ? MVKeptOffFrame(frame) : frame display:display];
}
- (BOOL)isKeyWindow {
  return self.poses || super.isKeyWindow;
}
- (void)resignKeyWindow {
  [super resignKeyWindow];
  self.poses = NO;
}
@end

/// The panel's own view, which names the device its panes send to: the Inspector's.
@interface MVSendRoot : NSView <MVStaged>
@property(nonatomic, weak, nullable) MVInspector *of;
@end

@implementation MVSendRoot
- (nullable NSString *)stage {
  return _of.stage;
}
@end

@implementation MVSendPanel {
  __weak MVInspector *_inspector;
  MVSendWindow *_panel;
  MVSendRoot *_root;
  MVSegments *_segments;
  /// Where each pane ends, held for the one that shows: hidden, the other's form would keep the panel as tall as itself.
  NSMapTable<NSView *, NSLayoutConstraint *> *_ends;
  /// A person drew it to a height of their own, which it keeps until it is closed.
  BOOL _drawn, _fitting;
}

- (instancetype)initWithInspector:(MVInspector *)inspector {
  if ((self = [super init])) {
    _inspector = inspector;
    _ends = [NSMapTable weakToStrongObjectsMapTable];
    _chosen = MVPaneLinks;
  }
  return self;
}

- (void)dealloc {
  [NSNotificationCenter.defaultCenter removeObserver:self];
  [_panel close];
}

- (nullable NSPanel *)panel {
  return _panel;
}

- (BOOL)shown {
  return _panel.isVisible;
}

/// As wide as the Inspector its panes were made for, and as tall as what it holds or as a person makes it.
- (void)make {
  NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable | NSWindowStyleMaskUtilityWindow;
  _panel = [[MVSendWindow alloc] initWithContentRect:NSMakeRect(0, 0, MVInspectorWidth, kMost) styleMask:style backing:NSBackingStoreBuffered defer:YES];
  _panel.floatingPanel = YES;
  // a click on a button of it leaves the keyboard with the device: only a field takes it
  _panel.becomesKeyOnlyIfNeeded = YES;
  _panel.releasedWhenClosed = NO;
  _panel.tabbingMode = NSWindowTabbingModeDisallowed;
  // the page the Inspector beside it stands on
  _panel.backgroundColor = MVPageColor();
  _panel.titlebarAppearsTransparent = YES;
  MVTitleInBar(_panel);
  // a panel is left out of the Window menu unless asked: this one is listed with the app's windows, by its title
  _panel.excludedFromWindowsMenu = NO;
  _panel.contentMaxSize = NSMakeSize(MVInspectorWidth, CGFLOAT_MAX);
  _root = [[MVSendRoot alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorWidth, kMost)];
  _root.of = _inspector;
  _segments = [[MVSegments alloc] initWithNames:@[@"sendLink", @"sendPush"] titles:@[@"Link", @"Push"]];
  _segments.accessibilityLabel = MVWord(@"What to Send");
  __weak MVSendPanel *weak = self;
  _segments.onChoose = ^(NSInteger at) {
    [weak show:kSends[at] focus:NO];
  };
  _segments.translatesAutoresizingMaskIntoConstraints = NO;
  [_root addSubview:_segments];
  [NSLayoutConstraint activateConstraints:@[
    [_segments.topAnchor constraintEqualToAnchor:_root.topAnchor
                                        constant:kInset - kGap],
    [_segments.leadingAnchor constraintEqualToAnchor:_root.leadingAnchor
                                            constant:kInset],
    [_segments.trailingAnchor constraintEqualToAnchor:_root.trailingAnchor
                                             constant:-kInset],
  ]];
  _panel.contentView = _root;
  NSNotificationCenter *told = NSNotificationCenter.defaultCenter;
  [told addObserver:self selector:@selector(drawn:) name:NSWindowDidEndLiveResizeNotification object:_panel];
  [told addObserver:self selector:@selector(closes:) name:NSWindowWillCloseNotification object:_panel];
  [self placeFirst];
}

/// Where a person last left the panel of this device; the first time, beside its window. A test's run keeps no frame.
- (void)placeFirst {
  if (MVPlaceIsBehind()) return;
  // by its device: its serial in the hub, its name in a window of its own
  NSString *kept = _inspector.stage.length ? _inspector.stage : _inspector.deviceName;
  if (!MVDefaultsAreATest() && kept.length) {
    NSString *name = [@"send " stringByAppendingString:kept];
    BOOL placed = [_panel setFrameUsingName:name];
    _panel.frameAutosaveName = name;
    if (placed) return;
  }
  NSWindow *device = _inspector.window ?: NSApp.mainWindow;
  if (!device) return [_panel center];
  NSRect by = device.frame, room = (device.screen ?: NSScreen.mainScreen).visibleFrame;
  double wide = _panel.frame.size.width, x = NSMaxX(by) + kGap;
  if (x + wide > NSMaxX(room)) x = MAX(NSMinX(room), NSMinX(by) - kGap - wide);
  [_panel setFrameTopLeftPoint:NSMakePoint(x, MIN(NSMaxY(by), NSMaxY(room)))];
}

/// A pane stands in it from the first time it shows, under the segments, and is hidden, never taken out, as the other
/// shows. One taken out with its Inspector's other panes stands again.
- (void)place:(NSView *)pane {
  if (pane.superview == _root) return;
  pane.translatesAutoresizingMaskIntoConstraints = NO;
  [_root addSubview:pane];
  // Tab goes through what it shows too: AppKit laid its way through the panel as that first stood, with the other pane
  [_panel recalculateKeyViewLoop];
  [NSLayoutConstraint activateConstraints:@[
    [pane.topAnchor constraintEqualToAnchor:_segments.bottomAnchor
                                   constant:kInset],
    [pane.leadingAnchor constraintEqualToAnchor:_root.leadingAnchor
                                       constant:kInset],
    [pane.trailingAnchor constraintEqualToAnchor:_root.trailingAnchor
                                        constant:-kInset],
  ]];
  [_ends setObject:[pane.bottomAnchor constraintEqualToAnchor:_root.bottomAnchor constant:-kInset] forKey:pane];
}

- (void)drawn:(NSNotification *)note {
  _drawn = YES;
}

- (void)closes:(NSNotification *)note {
  _drawn = NO;
}

/// As high as the pane it shows and the room round it, its top where it was; no more than `kMost`, but for a form that
/// cannot scroll. It opened 440 points tall, more than half of it empty.
- (void)fit:(BOOL)moves {
  MVInspector *inspector = _inspector;
  if (!inspector || !_panel || _fitting) return;
  _fitting = YES;
  [_panel layoutIfNeeded];
  NSView<MVSendHigh> *pane = _chosen == MVPanePush ? inspector.push : inspector.links;
  double over = NSHeight(_root.bounds) - NSHeight(pane.frame), least = ceil(over + pane.least), high = MIN(ceil(over + pane.high), MAX(kMost, least));
  _panel.contentMinSize = NSMakeSize(MVInspectorWidth, least);
  double now = NSHeight(_root.bounds), wants = _drawn ? MAX(now, least) : high;
  if (fabs(wants - now) > 0.5) {
    NSRect frame = _panel.frame;
    frame.origin.y -= wants - now;
    frame.size.height += wants - now;
    // links kept are news a person watches come: any other change is where they pressed
    if (moves && wants > now && _panel.isVisible && !MVPlaceIsBehind() && MVMoves()) [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
      context.duration = kGrows;
      [self->_panel.animator setFrame:frame display:YES];
    }];
    else [_panel setFrame:frame display:YES];
  }
  _fitting = NO;
}

- (void)show:(NSInteger)pane focus:(BOOL)focus {
  MVInspector *inspector = _inspector;
  if (!inspector || !MVSendsFrom(pane)) return;
  if (!_panel) [self make];
  _chosen = pane;
  _segments.chosen = pane == MVPanePush;
  NSView<MVSendPane, MVSendHigh> *shown = pane == MVPanePush ? (NSView<MVSendPane, MVSendHigh> *)inspector.push : (NSView<MVSendPane, MVSendHigh> *)inspector.links;
  [self place:shown];
  __weak MVSendPanel *weak = self;
  __weak NSView *of = shown;
  // one of two: what the other holds changes nothing of the panel's height
  shown.onHigh = ^(BOOL moves) {
    if (!of.hidden) [weak fit:moves];
  };
  for (NSInteger at = 0; at < kSendCount; at++) [inspector madePane:kSends[at]].hidden = kSends[at] != pane;
  for (NSView *one in _ends) [_ends objectForKey:one].active = NO;
  [_ends objectForKey:shown].active = YES;
  [self retitle];
  [self fit:NO];
  [self present:focus];
  [shown ask];
  if (focus) [shown focus];
}

- (void)retitle {
  NSString *name = _inspector.deviceName;
  _panel.title = name.length ? MVFormat(@"Send to %@", @[name]) : MVWord(@"Send");
}

/// In front of the app's windows, where a person asked for it, and the keyboard its own as they asked by a command, by
/// the one place that gives it: anything else leaves it where it is. A test's stands off every screen, behind the rest,
/// and stays while the app is not in front, as a test's app never is.
- (void)present:(BOOL)focus {
  BOOL behind = MVPlaceIsBehind();
  _panel.offscreen = behind;
  _panel.hidesOnDeactivate = !behind;
  if (behind) MVPresent(_panel, MVShowBehind);
  if (focus) MVPresent(_panel, MVShowAsked);
  else if (!behind) [_panel orderFront:nil];
}

- (void)close {
  [_panel close];
}

@end
