// Where the name of the Inspector's tab chosen stands: in the band the window's bar leaves empty over the Inspector, so that
// it takes no height there and no tab moves for it.
#import "InspectorName.h"
#import "InspectorParts.h"

/// The least a band is one; the name's room at its left and past it, for the switch; and what it takes over the tabs.
static const double kBand = 44, kNameIn = 16, kPastName = 60, kOverTabs = 26;

static void *const kBarStands = (void *)&kBarStands;

@implementation MVSlotGround {
  __weak NSWindow *_watched;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    for (NSNotificationName name in @[NSToolbarWillAddItemNotification, NSToolbarDidRemoveItemNotification]) [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(barChanged:) name:name object:nil];
  }
  return self;
}

- (void)dealloc {
  [NSNotificationCenter.defaultCenter removeObserver:self];
}

/// A bar shown or hidden, or a window full of the screen, leaves the window another room: nothing else need be laid out
/// again for it here.
- (void)viewWillMoveToWindow:(nullable NSWindow *)window {
  [super viewWillMoveToWindow:window];
  [_watched removeObserver:self forKeyPath:@"contentLayoutRect" context:kBarStands];
  _watched = window;
  [window addObserver:self forKeyPath:@"contentLayoutRect" options:0 context:kBarStands];
}

- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
  if (context == kBarStands) self.needsLayout = YES;
  else [super observeValueForKeyPath:path ofObject:object change:change context:context];
}

/// A person's set of a bar changes one item at a time: where the name stands is looked at once it has.
- (void)barChanged:(NSNotification *)note {
  if (note.object != self.window.toolbar) return;
  dispatch_async(dispatch_get_main_queue(), ^{
    self.needsLayout = YES;
  });
}

- (void)setNamed:(nullable MVInspector *)named {
  if (named != _named) [_named.name removeFromSuperview];
  _named = named;
  if (named) [self addSubview:named.name];
  self.needsLayout = YES;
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
  MVInspector *named = _named;
  if (!named) return;
  double band = self.safeAreaInsets.top;
  _inBar = band >= kBand && self.barIsFree;
  [named roomForName:_inBar ? 0 : kOverTabs];
  NSSize size = named.name.intrinsicContentSize;
  double middle = _inBar ? band / 2 : band + 8 + size.height / 2;
  NSRect at = NSMakeRect(kNameIn, round(middle - size.height / 2), MIN(size.width, NSWidth(self.bounds) - kNameIn - (_inBar ? kPastName : kNameIn)), size.height);
  if (!self.isFlipped) at.origin.y = NSHeight(self.bounds) - NSMaxY(at);
  // a label's frame reaches a little past its words on each side
  named.name.frame = [named.name frameForAlignmentRect:at];
}

@end
