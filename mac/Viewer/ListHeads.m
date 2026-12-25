// A list's headings, as the hub's sidebar has them: one with a key folds the rows under it, by its chevron and its
// count, and is to VoiceOver a button that says its name and count, and whether it is open.
#import "List.h"
#import "Words.h"

static const double kChevron = 12, kHeadSize = 11;

@implementation MVList (Heads)

- (NSView *)headerCell:(MVRow *)row in:(MVRowCell *)cell {
  BOOL folds = row.key != nil;
  NSTextField *title = MVContentText(folds ? [NSString stringWithFormat:@"%@ (%lu)", row.title, (unsigned long)row.count] : row.title, MVStyleHeading);
  // as the Mac's own sidebars have them, a size under their rows
  title.font = [NSFont systemFontOfSize:kHeadSize weight:NSFontWeightSemibold];
  title.translatesAutoresizingMaskIntoConstraints = NO;
  [cell addSubview:title];
  [title.bottomAnchor constraintEqualToAnchor:cell.bottomAnchor constant:-4].active = YES;
  if (!folds) {
    [title.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor constant:6].active = YES;
    return cell;
  }
  MVInk *chevron = [[MVInk alloc] initWithSymbol:row.closed ? @"chevron.right" : @"chevron.down" color:MVQuietColor() size:9];
  chevron.translatesAutoresizingMaskIntoConstraints = NO;
  [cell addSubview:chevron];
  [NSLayoutConstraint activateConstraints:@[
    [chevron.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor
                                          constant:6],
    [chevron.centerYAnchor constraintEqualToAnchor:title.centerYAnchor],
    [chevron.widthAnchor constraintEqualToConstant:kChevron],
    [chevron.heightAnchor constraintEqualToConstant:kChevron],
    [title.leadingAnchor constraintEqualToAnchor:chevron.trailingAnchor
                                        constant:2],
  ]];
  cell.accessibilityElement = YES;
  cell.accessibilityRole = NSAccessibilityButtonRole;
  cell.accessibilityLabel = [NSString stringWithFormat:@"%@, %lu", row.title, (unsigned long)row.count];
  cell.accessibilityValue = MVWord(row.closed ? @"closed" : @"open");
  cell.accessibilityChildren = @[];
  __weak MVList *weak = self;
  cell.onPress = ^{
    if (weak.onSelect) weak.onSelect(row);
  };
  return cell;
}

@end
