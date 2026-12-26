// Where the card of the request chosen stands, or the rules in its place: right of the list, or under it where the window has no room for both side
// by side or a person put it there. And the line between the two, which leaves each the room it needs.
#import "Defaults.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

/// The window's width from which the two stand side by side, as far as the text size leaves them the room.
static const double kBeside = 900;
/// The card's share as it opens, of the width and of the height; and the least each keeps, right and under.
static const double kShare = 0.46, kShareUnder = 0.54, kListWide = 340, kCardWideLeast = 420, kListHigh = 160, kCardHigh = 240;
static NSString *const kUnderKept = @"networkCardUnder";

@implementation MVNetworkPane (Layout)

- (CGFloat)listLeast {
  CGFloat scroller = _list.scrollerStyle == NSScrollerStyleLegacy ? [NSScroller scrollerWidthForControlSize:NSControlSizeRegular scrollerStyle:NSScrollerStyleLegacy] : 0;
  return MAX(_list.leastWide + scroller, kListWide);
}

- (BOOL)roomBeside {
  return NSWidth(_root.frame) >= MAX(kBeside, self.listLeast + _split.dividerThickness + kCardWideLeast);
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
  return _split.vertical ? self.listLeast : MIN(kListHigh, self.lineMost);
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

- (void)keepRoom {
  if (_split.subviews.count < 2 || !self.beside || self.beside.hidden) return;
  [self.window layoutIfNeeded];
  if (_split.vertical == self.cardUnder) return [self giveRoom];
  CGFloat at = [self lineAt], to = MAX(MIN(at, self.lineMost), self.lineLeast);
  if (fabs(to - at) > 0.5) [self setLine:to];
}

@end
