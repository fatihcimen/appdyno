// Where the card of the request chosen stands, or the rules in its place: right of the list, or under it where the window has no room for both side
// by side or a person put it there. And the line between the two, which leaves each the room it needs.
#import "Defaults.h"
#import "NetworkSources.h"
#import "Place.h"
#import "Words.h"

/// The window's width from which the two stand side by side, as far as the text size leaves them the room.
static const double kBeside = 900;
/// The card's share as it opens, of the width and of the height; and the least each keeps, right and under.
static const double kShare = 0.46, kShareUnder = 0.54, kListWide = 340, kCardWideLeast = 420, kListHigh = 160, kCardHigh = 240;
/// The requests that stay in sight over a rule's form, which needs the rest of a low window: what it takes is marked there.
static const NSInteger kRowsOverForm = 4;
static NSString *const kUnderKept = @"networkCardUnder";

@implementation MVNetworkPane (Layout)

- (CGFloat)listLeast {
  CGFloat scroller = _list.scrollerStyle == NSScrollerStyleLegacy ? [NSScroller scrollerWidthForControlSize:NSControlSizeRegular scrollerStyle:NSScrollerStyleLegacy] : 0;
  return MAX(_list.leastWide + scroller, kListWide);
}

- (CGFloat)besideLeast {
  return self.listLeast + _split.dividerThickness + kCardWideLeast;
}

/// By the room left of the sidebar, which stands only where the two have theirs.
- (BOOL)roomBeside {
  return self.listRoom >= MAX(self.sourcesStand ? 0 : kBeside, self.besideLeast);
}

- (BOOL)cardUnder {
  return _under || !self.roomBeside;
}

- (void)readLayout {
  _under = [MVDefaults() boolForKey:kUnderKept];
}

/// A person's choice, kept for the next window too; a window kept behind for a test keeps nothing.
- (void)turnLayout {
  if (!self.roomBeside) return;
  _under = !_under;
  if (!MVPlaceIsBehind()) [MVDefaults() setBool:_under forKey:kUnderKept];
  [self keepRoom];
  [self fitBar];
}

- (BOOL)validateLayout:(NSMenuItem *)item {
  BOOL room = self.roomBeside;
  item.state = self.cardUnder ? NSControlStateValueOn : NSControlStateValueOff;
  item.toolTip = room ? nil : MVWord(@"The window is too narrow for the details beside the list");
  return room;
}

/// How long the split is the way it is parted, and where its line may stand: the card gives way last, where a note or the
/// foot leaves the two less than both ask.
- (CGFloat)splitLong {
  return _split.vertical ? NSWidth(_split.bounds) : NSHeight(_split.bounds);
}

- (CGFloat)lineMost {
  return MAX(self.splitLong - _split.dividerThickness - (_split.vertical ? kCardWideLeast : kCardHigh), 0);
}

- (CGFloat)lineLeast {
  if (_split.vertical) return self.listLeast;
  NSTableView *table = _list.tableView;
  double high = _formOpen ? NSHeight(table.headerView.frame) + kRowsOverForm * table.rowHeight : kListHigh;
  return MIN(high, self.lineMost);
}

- (CGFloat)splitView:(NSSplitView *)split constrainMinCoordinate:(CGFloat)least ofSubviewAt:(NSInteger)divider {
  return self.lineLeast;
}

- (CGFloat)splitView:(NSSplitView *)split constrainMaxCoordinate:(CGFloat)most ofSubviewAt:(NSInteger)divider {
  return MAX(self.lineMost, self.lineLeast);
}

/// No room kept for a card that is closed: the list takes it all.
- (BOOL)splitView:(NSSplitView *)split shouldHideDividerAtIndex:(NSInteger)divider {
  return !self.beside || self.beside.hidden;
}

- (BOOL)splitView:(NSSplitView *)split shouldAdjustSizeOfSubview:(NSView *)view {
  return !_sources.turning || !split.vertical || view == split.subviews.firstObject;
}

- (void)turnSplit {
  if (_split.vertical != self.cardUnder) return;
  _split.vertical = !self.cardUnder;
  [_split adjustSubviews];
}

/// The card given its share, as it opens and as it goes from the list's side to under it or back.
- (void)giveRoom {
  [self turnSplit];
  [self layoutSubtreeIfNeeded];
  [_split adjustSubviews];
  if (_formOpen && !_split.vertical) return [self setLine:self.lineLeast];
  CGFloat most = self.lineMost, share = self.splitLong * (_split.vertical ? kShare : kShareUnder);
  [_split setPosition:MAX(MIN(self.splitLong - _split.dividerThickness - round(share), most), self.lineLeast) ofDividerAtIndex:0];
}

- (CGFloat)lineAt {
  NSView *list = _split.subviews.firstObject;
  return _split.vertical ? NSWidth(list.frame) : NSHeight(list.frame);
}

- (void)setLine:(CGFloat)at {
  [_split setPosition:MAX(MIN(at, self.lineMost), self.lineLeast) ofDividerAtIndex:0];
}

/// A rule's form opens or closes: under the list it has all but a few rows, and the list its room again after.
- (void)formOpens:(BOOL)opens {
  if (opens == _formOpen) return;
  _formOpen = opens;
  NSView *now = _split.subviews.count > 1 ? _split.subviews[1] : nil;
  BOOL stands = now && !now.hidden && NSHeight(now.frame) >= 1;
  if (opens) _lineBefore = stands && !_split.vertical ? [self lineAt] : 0;
  if (!stands || _split.vertical) return;
  if (opens) [self setLine:self.lineLeast];
  else if (_lineBefore > 0) [self setLine:_lineBefore];
  else [self giveRoom];
}

- (void)keepRoom {
  if (self.beside && !self.beside.hidden) [self.window layoutIfNeeded];
  [self keepLine];
}

- (void)keepLine {
  if (_split.subviews.count < 2 || !self.beside || self.beside.hidden) return;
  if (_split.vertical == self.cardUnder) return [self giveRoom];
  CGFloat at = [self lineAt], to = MAX(MIN(at, self.lineMost), self.lineLeast);
  if (fabs(to - at) > 0.5) [self setLine:to];
}

@end
