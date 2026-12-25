// A list and an outline in a pane's column: each stands out at both sides by what its rows leave there, so that the ground
// of a chosen row is in line with the filter over it and the buttons under it. One stood on a card in one pane and bare in
// the next, its rows 10 to 24 points further in than all else.
#import "List.h"
#import "Outline.h"

const CGFloat MVRowInset = 10;

static NSEdgeInsets inColumn(void) {
  return NSEdgeInsetsMake(0, MVRowInset, 0, MVRowInset);
}

@implementation MVList (Column)

- (NSEdgeInsets)alignmentRectInsets {
  return self.inColumn ? inColumn() : super.alignmentRectInsets;
}

@end

@implementation MVOutline (Column)

- (NSEdgeInsets)alignmentRectInsets {
  return self.inColumn ? inColumn() : super.alignmentRectInsets;
}

@end
