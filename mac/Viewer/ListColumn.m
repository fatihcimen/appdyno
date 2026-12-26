// A list and an outline in a pane's column: each stands out at both sides by what its rows leave there, so that the ground
// of a chosen row is in line with the filter over it and the buttons under it. One stood on a card in one pane and bare in
// the next, its rows 10 to 24 points further in than all else.
#import "List.h"
#import "Outline.h"

const CGFloat MVRowInset = 10;
/// What stands past a row's acts, before its end.
static const double kActsIn = 4;

static NSEdgeInsets inColumn(void) {
  return NSEdgeInsetsMake(0, MVRowInset, 0, MVRowInset);
}

@implementation MVList (Column)

- (NSEdgeInsets)alignmentRectInsets {
  return self.inColumn ? inColumn() : super.alignmentRectInsets;
}

@end

@implementation MVList (Acts)

- (void)giveActs:(NSView *)acts {
  _acts = acts;
  acts.translatesAutoresizingMaskIntoConstraints = NO;
}

- (void)moveActs {
  if (!_acts) return;
  NSInteger at = _table.selectedRow;
  MVRowCell *cell = at >= 0 && at < _table.numberOfRows ? [_table viewAtColumn:0 row:at makeIfNecessary:NO] : nil;
  if (![cell isKindOfClass:MVRowCell.class] || !cell.wordsEnd) cell = nil;
  if (cell && _acts.superview == cell) return;
  double takes = _acts.fittingSize.width + kActsIn;
  // the row it leaves has its words' room again
  if ([_acts.superview isKindOfClass:MVRowCell.class]) ((MVRowCell *)_acts.superview).wordsEnd.constant += takes;
  [_acts removeFromSuperview];
  if (!cell) return;
  cell.wordsEnd.constant -= takes;
  [cell addSubview:_acts];
  [NSLayoutConstraint activateConstraints:@[
    [_acts.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor
                                         constant:-kActsIn],
    [_acts.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
  ]];
  // told to what stands in a cell as the row is chosen, which this one was before it came
  if ([_acts respondsToSelector:@selector(setBackgroundStyle:)]) ((NSTableCellView *)_acts).backgroundStyle = cell.backgroundStyle;
}

@end

@implementation MVOutline (Column)

- (NSEdgeInsets)alignmentRectInsets {
  return self.inColumn ? inColumn() : super.alignmentRectInsets;
}

@end
