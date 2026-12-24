// How a bar shares its room between the device's name, what the capsule says and the controls: over a device in a window of
// its own, made narrower than a bar's items, and over the hub's column, which the sidebar and the Inspector leave it.
#import "Style.h"
#import "Window.h"
#import "WindowParts.h"

// a title is as wide as its words, up to the room the bar leaves before the capsule at its widest; it has 150 points
// wherever that room is less, narrow enough that what the capsule says while a measure runs folds no control away
static const double kTitleWidest = 150, kTitleGap = 12, kControlWide = 36, kBarGaps = 48;
// the least the capsule's words keep over the hub's column, where Capture goes into the overflow before them; and what the
// overflow's button takes there
static const double kHubSays = 124, kHubOverflow = 36;

// over a device in a window of its own narrower than `kNarrow`, where a bar's items no longer all fit: where the title
// starts, past the window's buttons; what the overflow's button, the Inspector's and Capture take; the room beside each
// item; and the least a longer name stands at beside the state
static const double kNarrow = 720, kTitleStarts = 101, kOverflowTakes = 48, kSwitchTakes = 52, kCaptureTakes = 108, kItemsApart = 8, kTitleKept = 96;

@implementation MVToolbar (Fit)

- (void)fitOver:(double)wide beside:(BOOL)inspector {
  _over = wide;
  _beside = inspector;
  [self fitTitle];
}

- (double)nameNeeds {
  return ceil(MAX(_name.intrinsicContentSize.width, _about.hidden ? 0 : _about.intrinsicContentSize.width));
}

/// What the name and the state share on a narrow window's bar, with what stops a recording where the state leaves it room.
- (double)shared {
  double room = _over - kTitleStarts - kOverflowTakes - (_beside ? 0 : kSwitchTakes), left = room - kCaptureTakes;
  return !_beside && _records.count && self.capsule.briefNeeds + kItemsApart <= left ? left : room;
}

/// Whether the name stays as long as the state does, or goes before it and before what stops a recording.
- (void)keepName:(BOOL)keeps {
  for (NSToolbarItem *item in _made.items)
    if ([item.itemIdentifier isEqual:@"title"]) item.visibilityPriority = keeps ? NSToolbarItemVisibilityPriorityHigh : NSToolbarItemVisibilityPriorityHigh - 2;
}

/// In a window made narrow the bar let go of the state, and an agent driving or a recording was a ring of colour alone;
/// beside an open Inspector it let go of the device's name, and two windows could not be told apart. Both stand whole, or
/// the name at its least, or the state brief; if not, the state has the room, and beside an Inspector the name.
- (void)fitNarrow {
  double whole = MIN(self.nameNeeds, kTitleWidest), kept = MIN(whole, kTitleKept), says = self.capsule.needs, brief = self.capsule.briefNeeds, room = self.shared - 2 * kItemsApart;
  BOOL calm = self.capsule.calm;
  double tries[][2] = {{whole, says}, {calm ? whole : kept, calm ? brief : says}, {whole, calm ? MVCapsuleLeast : brief}, {kept, calm ? MVCapsuleLeast : brief}};
  double name = kept, state = 0;
  for (size_t at = 0; at < sizeof tries / sizeof tries[0] && !state; at++) {
    if (tries[at][0] + tries[at][1] > room) continue;
    state = tries[at][1];
    name = MIN(whole, room - state);
  }
  BOOL both = state > 0 || _beside;
  self.capsule.most = state ?: both ? room - name
                                    : room + kItemsApart;
  [self keepName:both];
  if (_titleWide.constant != MAX(MVTitleLeast, name)) _titleWide.constant = MAX(MVTitleLeast, name);
}

/// As wide as its words, up to the room the bar leaves before the capsule's widest, which stands in the bar's middle.
- (void)fitTitle {
  if (_over && _over < kNarrow) return [self fitNarrow];
  if (_over) {
    self.capsule.most = CGFLOAT_MAX;
    [self keepName:YES];
  }
  CGFloat needs = self.nameNeeds;
  // A short name fits at every width. Measuring the other toolbar items can
  // force a second layout while AppKit is moving them into the overflow menu.
  if (needs <= kTitleWidest) {
    CGFloat width = MAX(MVTitleLeast, needs);
    if (_titleWide.constant != width) _titleWide.constant = width;
    return;
  }
  CGFloat room = kTitleWidest;
  if (_lines.window && self.capsule.window == _lines.window && !self.capsule.isHiddenOrHasHiddenAncestor && NSWidth(self.capsule.frame) > 0) {
    NSRect title = [_lines convertRect:_lines.bounds toView:nil], capsule = [self.capsule convertRect:self.capsule.bounds toView:nil];
    room = MAX(kTitleWidest, NSMidX(capsule) - MVCapsuleWidest / 2 - kTitleGap - NSMinX(title));
  } else if (_lines.window && self.within.window == _lines.window) {
    // with no capsule, up to the end of what it stands over, or its Inspector's switch where that comes first
    NSRect title = [_lines convertRect:_lines.bounds toView:nil];
    CGFloat end = NSMaxX([self.within convertRect:self.within.bounds toView:nil]);
    NSView *inspector = _buttons[@"inspector"];
    if (inspector.window && !inspector.isHiddenOrHasHiddenAncestor) end = MIN(end, NSMinX([inspector convertRect:inspector.bounds toView:nil]));
    room = MAX(kTitleWidest, end - kTitleGap - NSMinX(title));
  }
  CGFloat width = MIN(room, needs);
  if (_titleWide.constant != width) _titleWide.constant = width;
}

/// The capsule's room: what the device's column leaves beside its name and its controls. Those stand over the device
/// alone, so a narrow one has the capsule say less before a control goes into the overflow menu.
- (void)fitCapsule {
  NSView *over = self.within;
  if (!_groups.count || !_lines.window || over.window != _lines.window) return;
  double end = NSMaxX([over convertRect:over.safeAreaRect toView:nil]);
  // folded, the Inspector leaves its switch at the end of the same column
  NSView *inspector = _buttons[@"inspector"];
  if (inspector.window == over.window) end = MIN(end, NSMinX([inspector convertRect:inspector.bounds toView:nil]) - kTitleGap);
  double room = end - NSMaxX([_lines convertRect:_lines.bounds toView:nil]) - kBarGaps;
  for (NSToolbarItem *item in _made.items)
    if ([item isKindOfClass:NSToolbarItemGroup.class]) room -= ((NSToolbarItemGroup *)item).subitems.count * kControlWide;
    else if ([self.singles containsObject:item.itemIdentifier]) room -= kControlWide;
  self.capsule.most = MAX(room, 0);
  self.capsule.least = MAX(room + _groups[@"capture"].count * kControlWide - kHubOverflow, kHubSays);
}

@end
