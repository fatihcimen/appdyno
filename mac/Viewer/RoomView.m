// The room the hub shows a device in: its stages side by side, a goal's steps at the leading side, and what it says in a
// band of its own above them.
#import "HubParts.h"
#import "Toast.h"
#import "Window.h"

static const double kNoteGap = 10;
static const double kPathWide = 340;
/// What the room says of a device that is not there yet needs this much beside a goal's steps: a name, a state and a button,
/// which stand so in a hub as it opens, its Inspector open too.
static const double kSaidWide = 230;

@implementation MVRoomView
- (NSArray<NSView *> *)stages {
  NSIndexSet *at = [self.subviews indexesOfObjectsPassingTest:^BOOL(NSView *view, __unused NSUInteger i, __unused BOOL *stop) {
    return [view isKindOfClass:MVRootView.class];
  }];
  return [self.subviews objectsAtIndexes:at];
}

- (void)didAddSubview:(NSView *)subview {
  self.needsLayout = YES;
  if ([subview isKindOfClass:MVToastView.class]) return;
  // a device's stage comes a moment after the sentence that speaks of it
  if (self.note && subview != self.note) [self addSubview:self.note positioned:NSWindowAbove relativeTo:nil];
  // and a toast stands over both, below a note that came after it
  for (NSView *view in self.subviews.copy)
    if ([view isKindOfClass:MVToastView.class]) {
      [self addSubview:view positioned:NSWindowAbove relativeTo:nil];
      [(MVToastView *)view stand];
    }
}

- (void)willRemoveSubview:(NSView *)subview {
  self.needsLayout = YES;
}

- (NSInteger)sideOf:(NSView *)stage {
  NSArray<NSView *> *stages = self.stages;
  return stages.count > 1 ? (NSInteger)MIN([stages indexOfObject:stage], 1) : -1;
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [self.backdrop repaint];
}

- (void)layout {
  [super layout];
  NSArray<NSView *> *stages = self.stages;
  // a goal's steps stand at the leading side, beside a device or what is said of one still on its way
  NSEdgeInsets under = self.safeAreaInsets;
  BOOL steps = self.path && !self.place && (stages.count > 0 || self.bounds.size.width - under.left - under.right >= kPathWide + kSaidWide);
  // what the room says stands in the middle of what is left
  self.middle.constant = steps ? kPathWide / 2 : 0;
  // what the room says of itself stands only while nothing else does; a toast, over whatever stands
  for (NSView *view in self.subviews)
    if (![view isKindOfClass:MVToastView.class])
      view.hidden = view == self.gone || (self.place ? view != self.place : view == self.path ? !steps
                                                                                              : view != self.note && ![stages containsObject:view] && stages.count > 0);
  // the room runs on under the sidebar and the Inspector, and the end stages take that too, for their backdrops
  double all = self.bounds.size.width, from = under.left + (steps ? kPathWide : 0), wide = (all - from - under.right) / MAX(stages.count, 1);
  self.place.frame = NSMakeRect(under.left, 0, all - under.left - under.right, self.bounds.size.height);
  // a band of its own: what is said never lies on the device
  NSSize note = self.note.fittingSize;
  double band = self.note ? under.top + note.height + 2 * kNoteGap : 0;
  self.note.frame = NSMakeRect(under.left + (all - under.left - under.right - note.width) / 2, self.bounds.size.height - under.top - note.height - kNoteGap, note.width, note.height);
  self.path.frame = NSMakeRect(under.left, 0, steps ? kPathWide : 0, self.bounds.size.height - band);
  [stages enumerateObjectsUsingBlock:^(NSView *stage, NSUInteger i, __unused BOOL *stop) {
    double left = i == 0 && !steps ? 0 : from + i * wide, right = i + 1 == stages.count ? all : from + (i + 1) * wide;
    stage.frame = NSMakeRect(left, 0, right - left, self.bounds.size.height - band);
  }];
}
@end
