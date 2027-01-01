// Where the Inspector's tabs stand: in the band the window's bar leaves empty over the Inspector, so that they take no
// height of a pane's there.
#import "SlotGround.h"
#import "InspectorParts.h"
#import "Place.h"
#import "Present.h"

/// The least a band is one; the tabs' room from the Inspector's edges; what the Inspector's switch takes of the band; and
/// the room over and under the tabs where they stand in the Inspector.
static const double kBand = 44, kBeside = 8, kSwitch = 44, kOver = 8;

static void *const kBarStands = (void *)&kBarStands;

@implementation MVSlotGround {
  __weak NSWindow *_watched;
  id _presses;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    for (NSNotificationName name in @[NSToolbarWillAddItemNotification, NSToolbarDidRemoveItemNotification]) [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(barChanged:) name:name object:nil];
  }
  return self;
}

- (void)dealloc {
  [NSNotificationCenter.defaultCenter removeObserver:self];
  if (_presses) [NSEvent removeMonitor:_presses];
}

/// A bar shown or hidden, or a window full of the screen, leaves the window another room: nothing else need be laid out
/// again for it here.
- (void)viewWillMoveToWindow:(nullable NSWindow *)window {
  [super viewWillMoveToWindow:window];
  [_watched removeObserver:self forKeyPath:@"contentLayoutRect" context:kBarStands];
  _watched = window;
  [window addObserver:self forKeyPath:@"contentLayoutRect" options:0 context:kBarStands];
  if (_presses) [NSEvent removeMonitor:_presses];
  _presses = nil;
  if (!window) return;
  __weak MVSlotGround *me = self;
  _presses = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown
                                                   handler:^NSEvent *(NSEvent *event) {
                                                     MVSlotGround *slot = me;
                                                     return slot ? [slot handOn:event] : event;
                                                   }];
}

- (nullable NSEvent *)handOn:(NSEvent *)event {
  MVPaneTabs *tabs = _held.tabs;
  if (!_inBar || !tabs || event.window != self.window || self.window.attachedSheet || tabs.isHiddenOrHasHiddenAncestor) return event;
  // the Inspector sliding shut or open takes its tabs under its switch: what stands over them there has the press
  if ([[self.window.contentView.superview hitTest:event.locationInWindow] isKindOfClass:NSControl.class]) return event;
  for (MVPaneTab *tab in tabs.tabs) {
    if (!NSPointInRect([tab convertPoint:event.locationInWindow fromView:nil], tab.bounds)) continue;
    // the window comes forward as it would for a press on anything of its bar
    if (!MVPlaceIsBehind() && !self.window.isKeyWindow) MVPresent(self.window, MVShowAsked);
    // not by `performClick:`, which holds the window while it shows the button pressed
    [tab sendAction:tab.action to:tab.target];
    return nil;
  }
  return event;
}

- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
  if (context == kBarStands) self.needsLayout = YES;
  else [super observeValueForKeyPath:path ofObject:object change:change context:context];
}

/// A person's set of a bar changes one item at a time: where the tabs stand is looked at once it has.
- (void)barChanged:(NSNotification *)note {
  if (note.object != self.window.toolbar) return;
  dispatch_async(dispatch_get_main_queue(), ^{
    self.needsLayout = YES;
  });
}

- (void)setHeld:(nullable MVInspector *)held {
  if (held != _held) [_held.tabs removeFromSuperview];
  _held = held;
  if (held) [self addSubview:held.tabs];
  _dim.hidden = held != nil;
  self.needsLayout = YES;
}

- (void)setDim:(nullable MVPaneTabs *)dim {
  _dim = dim;
  if (dim) [self addSubview:dim];
}

/// Nothing stands over the Inspector in the window's bar but its switch.
- (BOOL)barIsFree {
  if (@available(macOS 14, *)) {
    if (self.window.styleMask & NSWindowStyleMaskFullScreen || !self.window.toolbar.visible) return NO;
    NSArray<NSToolbarItemIdentifier> *items = [self.window.toolbar.items valueForKey:@"itemIdentifier"];
    NSUInteger line = [items indexOfObject:NSToolbarInspectorTrackingSeparatorItemIdentifier];
    if (line == NSNotFound) return NO;
    for (NSToolbarItemIdentifier item in [items subarrayWithRange:NSMakeRange(line + 1, items.count - line - 1)])
      if (![@[@"inspector", NSToolbarSpaceItemIdentifier, NSToolbarFlexibleSpaceItemIdentifier] containsObject:item]) return NO;
    return YES;
  }
  return NO;
}

- (void)layout {
  [super layout];
  double band = self.safeAreaInsets.top;
  _inBar = band >= kBand && self.barIsFree;
  [_held roomForTabs:_inBar ? 0 : kOver + MVPaneTabsHigh + kOver];
  double top = _inBar ? round((band - MVPaneTabsHigh) / 2) : band + kOver, wide = NSWidth(self.bounds) - kBeside - (_inBar ? kSwitch : kBeside);
  NSRect at = NSMakeRect(kBeside, self.isFlipped ? top : NSHeight(self.bounds) - top - MVPaneTabsHigh, MAX(0, wide), MVPaneTabsHigh);
  _held.tabs.frame = at;
  _dim.frame = at;
}

@end
