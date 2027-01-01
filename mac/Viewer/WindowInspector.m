// The system's Inspector: one to a window, edge to edge, holding the panes of the device that has the toolbar. A window
// of its own opens with it closed; the hub's stands open, with a word in it while no device does. A person widens it by
// its edge, and the width stays for that window's device.
#import "Defaults.h"
#import "InspectorParts.h"
#import "Place.h"
#import "SlotGround.h"
#import "Timeline.h"
#import "Toast.h"
#import "WindowParts.h"

void MVGiveWay(NSSplitViewItem *item, BOOL narrow, BOOL *gaveWay) {
  if (narrow && !item.collapsed) {
    *gaveWay = YES;
    item.collapsed = YES;
  } else if (!narrow && *gaveWay) {
    *gaveWay = NO;
    item.collapsed = NO;
  }
}

@implementation MVInspectorSlot {
  NSViewController *_holder;
  MVPaneTabs *_dim;
  void (^_onMove)(void);
  BOOL _gaveWay;
  /// The window's width as it was last fitted.
  double _fitted;
  /// Each pane that left and is still to be taken out, with a mark of that leaving.
  NSMapTable<NSView *, NSObject *> *_leaving;
  /// Where a width is kept: the app's, or a test's own.
  NSUserDefaults *_store;
}

/// The split view it stands in, once it does.
static NSSplitView *_Nullable splitOf(NSView *view) {
  while (view && ![view isKindOfClass:NSSplitView.class]) view = view.superview;
  return (NSSplitView *)view;
}

- (instancetype)init {
  if ((self = [super init])) {
    _holder = [NSViewController new];
    _holder.view = [[MVSlotGround alloc] initWithFrame:NSMakeRect(0, 0, MVInspectorOpens, MVInspectorOpens)];
    MVToastColumn(_holder.view, 12);
    _leaving = [NSMapTable weakToStrongObjectsMapTable];
    _item = [NSSplitViewItem inspectorWithViewController:_holder];
    _item.minimumThickness = MVInspectorWidth;
    _item.maximumThickness = MVInspectorMostWidth;
    _item.canCollapse = YES;
    [_item addObserver:self forKeyPath:@"collapsed" options:0 context:NULL];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(resized:) name:NSSplitViewDidResizeSubviewsNotification object:nil];
    _dim = MVDimTabs();
    ((MVSlotGround *)_holder.view).dim = _dim;
  }
  return self;
}

- (void)dealloc {
  [_item removeObserver:self forKeyPath:@"collapsed"];
  [NSNotificationCenter.defaultCenter removeObserver:self];
}

- (double)width {
  double wide = _holder.view.frame.size.width;
  return wide >= MVInspectorWidth ? MIN(wide, MVInspectorMostWidth) : MVInspectorOpens;
}

/// The width kept for a window's device, given back as it comes, open or closed: 380 points for one with none.
- (void)setKeptAs:(nullable NSString *)keptAs {
  _keptAs = [keptAs copy];
  double kept = keptAs ? [(_store ?: MVDefaults()) doubleForKey:keptAs] : 0;
  if (kept < MVInspectorWidth || kept > MVInspectorMostWidth) kept = MVInspectorOpens;
  if (fabs(kept - self.width) < 1) return;
  NSSplitView *split = splitOf(_holder.view);
  if (_item.collapsed || !split) {
    NSRect frame = _holder.view.frame;
    frame.size.width = kept;
    _holder.view.frame = frame;
    return;
  }
  [split setPosition:NSWidth(split.bounds) - kept ofDividerAtIndex:(NSInteger)split.arrangedSubviews.count - 2];
}

/// A person's drag of its edge is kept for the window's device, as the split view says one: a window made narrower, or
/// the slot opening or closing, is none.
- (void)resized:(NSNotification *)note {
  BOOL dragged = [note.userInfo[@"NSSplitViewUserResizeKey"] boolValue];
  if (!dragged || !_keptAs.length || _item.collapsed || _holder.view.window.inLiveResize || note.object != splitOf(_holder.view)) return;
  [(_store ?: MVDefaults()) setDouble:self.width forKey:_keptAs];
}

- (void)keep:(id)value of:(NSString *)part behind:(BOOL)behind {
  if (!_keptAs.length || (behind && !_store)) return;
  [(_store ?: MVDefaults()) setObject:value forKey:[NSString stringWithFormat:@"%@.%@", _keptAs, part]];
}

- (nullable id)keptOf:(NSString *)part {
  return _keptAs.length ? [(_store ?: MVDefaults()) objectForKey:[NSString stringWithFormat:@"%@.%@", _keptAs, part]] : nil;
}

- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
  if (_onMove) _onMove();
}

- (void)fitWindow:(double)wide least:(double)least {
  // a window that only grew taller, as a pane's least makes it as it shows, keeps it: closed for that, a narrow window
  // held the height Data's files had raised it to, 166 points, with the pane they were for gone
  if (wide == _fitted) return;
  _fitted = wide;
  MVGiveWay(_item, wide < least, &_gaveWay);
}

/// Whether that leaving of the pane still stands: not held since, nor left once more.
- (BOOL)isLeaving:(nullable NSView *)pane by:(NSObject *)leaving {
  return pane && [_leaving objectForKey:pane] == leaving;
}

- (void)hold:(nullable NSView *)pane onMove:(nullable void (^)(void))onMove {
  NSView *was = _pane;
  _pane = pane;
  void (^before)(void) = _onMove;
  _onMove = onMove;
  // the one held before hides now and is taken out from half a second on, its panes a pass each and then itself: an
  // Inspector that had shown six panes held the pass of a choice 19 ms more, and on its own, all at once, 57 ms. Each is
  // held weakly: a wait holds what it holds until libdispatch lets go of the wait, later and in another pass. One held
  // again puts back the pane it shows, and each other as it is shown; left again, it goes by that leaving's wait, as the
  // first one's took it out in the passes of the next choice
  if (pane) [_leaving removeObjectForKey:pane];
  if (was && was != pane) {
    was.hidden = YES;
    if ([was isKindOfClass:MVInspector.class]) [(MVInspector *)was closeSend];
    __weak MVInspectorSlot *weak = self;
    __weak NSView *gone = was;
    NSObject *leaving = [NSObject new];
    [_leaving setObject:leaving forKey:was];
    BOOL (^goes)(void) = ^BOOL {
      return gone.hidden && [weak isLeaving:gone by:leaving];
    };
    NSMutableArray<dispatch_block_t> *steps = [NSMutableArray array];
    for (NSInteger at = 0; [was isKindOfClass:MVInspector.class] && at < MVPanes; at++)
      if ([(MVInspector *)was madePane:at]) [steps addObject:^{
        if (goes()) [[(MVInspector *)gone madePane:at] removeFromSuperview];
      }];
    [steps addObject:^{
      if (goes()) [gone removeFromSuperview];
    }];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      MVInPasses(steps);
    });
  }
  pane.hidden = NO;
  if (pane && pane.superview != _holder.view) {
    NSView *view = _holder.view;
    pane.translatesAutoresizingMaskIntoConstraints = NO;
    [view addSubview:pane];
    [NSLayoutConstraint activateConstraints:@[
      [pane.topAnchor constraintEqualToAnchor:view.safeAreaLayoutGuide.topAnchor],
      [pane.bottomAnchor constraintEqualToAnchor:view.bottomAnchor],
      [pane.leadingAnchor constraintEqualToAnchor:view.leadingAnchor],
      [pane.trailingAnchor constraintEqualToAnchor:view.trailingAnchor],
    ]];
  }
  ((MVSlotGround *)_holder.view).held = [pane isKindOfClass:MVInspector.class] ? (MVInspector *)pane : nil;
  if ([pane isKindOfClass:MVInspector.class]) [(MVInspector *)pane placeChosen];
  if (before) before();
  if (onMove) onMove();
}

@end

@implementation MVWindow (Inspector)

/// Its split moved: the picture's insets follow it a turn later.
- (void)splitResized:(NSNotification *)note {
  __weak MVWindow *weak = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    [weak layoutPicture];
  });
}

/// A window of its own: the device, and the Inspector beside it, closed until asked for.
- (void)splitAround:(NSView *)root {
  // a window of its own: its ground is its root's to paint again, where a room paints its own
  ((MVRootView *)root).backdrop = _backdrop;
  _slot = [MVInspectorSlot new];
  _slot.item.collapsed = YES;
  NSViewController *main = [NSViewController new];
  main.view = root;
  NSSplitViewController *split = [NSSplitViewController new];
  NSSplitViewItem *content = [NSSplitViewItem splitViewItemWithViewController:main];
  // the device's ground runs on under the Inspector, whose glass shows it, as in the hub
  if ([content respondsToSelector:NSSelectorFromString(@"setAutomaticallyAdjustsSafeAreaInsets:")]) [content setValue:@YES forKey:@"automaticallyAdjustsSafeAreaInsets"];
  [split addSplitViewItem:content];
  [split addSplitViewItem:_slot.item];
  _window.contentViewController = split;
  // running on under the Inspector, the stage's frame stays as it is while the Inspector moves: only its insets change, and the
  // picture must leave them, as nothing may stand over it. The window itself hears it, and macOS forgets it as the window
  // is freed: a block heard it before, and the block, never taken away, outlived the window and its split
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(splitResized:) name:NSSplitViewDidResizeSubviewsNotification object:split.splitView];
}

/// A source runs only while something shows it: what it reads costs the device.
- (void)watchReadings {
  // standing still it asks for nothing: the parent has no stream of it to ask, and would never hear it again
  if (_standsStill) return;
  _inspector.open = self.inspecting;
  // nothing is read for a window no one can see, hidden, minimized or covered: a reading costs the device and this Mac.
  // One kept behind for a test is seen by its test
  BOOL seen = self.behind || (_window.occlusionState & NSWindowOcclusionStateVisible);
  BOOL wanted = seen && (_hudding || _timeline.open || (self.inspecting && _inspector.readings));
  // the network's figure is the numbers' beside the device alone, and on a simulator its reader costs this Mac most
  BOOL network = wanted && _hudding;
  // and the panes' readers are told, which keep what they show: a window not on a screen yet is no covered one
  BOOL unseen = _window && !seen;
  if (unseen != _unseen) MVEmitFrom(_view, @{@"op": @"sight", @"on": @(!unseen)});
  _unseen = unseen;
  _timeline.seen = seen;
  // its requests are read for the line too, where a capture runs; the log's warnings for its lanes alone
  BOOL lanes = _timeline.open && !_timeline.hidden;
  NSString *read = seen && _timeline && !self.outOfRoom ? (lanes ? @"lanes" : @"line") : nil;
  if (read != _timelineRead && ![read isEqual:_timelineRead]) MVEmitFrom(_view, @{@"op": @"paneWatch", @"pane": @"timeline", @"on": @(read != nil), @"level": read ?: @"line"});
  _timelineRead = read;
  if (wanted == _reading && network == _readsNetwork) return;
  _reading = wanted;
  _readsNetwork = network;
  MVEmitFrom(_view, @{@"op": @"perfWatch", @"on": @(wanted), @"network": @(network)});
}

/// What is read for the Inspector runs while it shows: the slot says when that changed, for this device or by the window's size.
- (void)holdInspector {
  // one kept out of its room has another device's Inspector in the slot
  if (_slot.pane == _inspector || self.outOfRoom) return;
  _slot.keptAs = [NSString stringWithFormat:@"inspector.%@.%@", _hosted ? @"hub" : @"window", _root.stage.length ? _root.stage : _name ?
                                                                                                                                       : @""];
  __weak MVWindow *weak = self;
  [_slot hold:_inspector
       onMove:^{
         [weak watchReadings];
         [weak watchElements];
       }];
  if (!_keptBack) [self takeBackKept];
}

/// As its window first holds it: the pane and the opening a person left for this device, where they left any. Behind a
/// page, as a comparison of two builds brings its device up, it opens once the page goes.
- (void)takeBackKept {
  // both read before either is put back: a pane shown is kept as it is shown, and would say the Inspector stood as it does
  NSString *pane = [_slot keptOf:@"pane"];
  NSNumber *open = [_slot keptOf:@"open"];
  NSInteger at = [pane isKindOfClass:NSString.class] ? [_inspector paneNamed:pane] : -1;
  if (at >= 0) [_inspector showPane:at];
  if ([open isKindOfClass:NSNumber.class]) {
    if (_room.place) _room.opensAfter = open.boolValue;
    else if (open.boolValue != self.inspecting) _slot.item.collapsed = !open.boolValue;
  }
  _keptBack = YES;
}

/// A person's choice of a pane, or of the Inspector open or closed, kept for this device.
- (void)keepInspector {
  // what the window shows before it put back what was kept is no choice of a person's
  if (!_keptBack || _slot.pane != _inspector) return;
  [_slot keep:@(self.inspecting) of:@"open" behind:self.behind];
  [_slot keep:MVPaneTitle(_inspector.chosen) of:@"pane" behind:self.behind];
}

/// A window of its own goes narrower than a bar's items: what stays on it is told by the room over the device.
- (void)fitBar {
  if (!_hosted) [_bar fitOver:NSWidth(_root.bounds) - _root.safeAreaInsets.right beside:self.inspecting];
}

- (void)letGoOfInspector {
  if (_slot.pane == _inspector) [_slot hold:nil onMove:nil];
}

- (NSRect)deviceInWindow {
  return [_frame convertRect:_frame.bounds toView:nil];
}

- (NSRect)inspectorInWindow {
  return [_inspector convertRect:_inspector.bounds toView:nil];
}

- (void)openInspector:(BOOL)open {
  if (self.outOfRoom) return;
  [self holdInspector];
  BOOL animated = _hosted && MVMoves();
  (animated ? _slot.item.animator : _slot.item).collapsed = !open;
}

@end
