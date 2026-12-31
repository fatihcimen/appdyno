// A list's headings: in a pane as every heading of the pane, and in the hub's sidebar as a Mac's sidebar has them. One
// with a key folds the rows under it, by its chevron and its count, and is to VoiceOver a button that says its name and
// count, and whether it is open.
#import "List.h"
#import "Words.h"

static const double kChevron = 12, kSidebarSize = 11, kSidebarIn = 6;

@implementation MVList (Heads)

- (BOOL)headsAt:(NSInteger)row {
  return row >= 0 && (NSUInteger)row < _rows.count && _rows[(NSUInteger)row].header;
}

- (NSView *)headerCell:(MVRow *)row in:(MVRowCell *)cell {
  BOOL folds = row.key != nil;
  NSTextField *title = MVContentText(folds ? [NSString stringWithFormat:@"%@ (%lu)", row.title, (unsigned long)row.count] : row.title, MVStyleHeading);
  BOOL aside = _table.style == NSTableViewStyleSourceList;
  // as the Mac's own sidebars have them, a size under their rows
  if (aside) title.font = [NSFont systemFontOfSize:kSidebarSize weight:NSFontWeightSemibold];
  title.translatesAutoresizingMaskIntoConstraints = NO;
  [cell addSubview:title];
  [title.bottomAnchor constraintEqualToAnchor:cell.bottomAnchor constant:-4].active = YES;
  if (!folds) {
    [title.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor constant:aside ? kSidebarIn : 0].active = YES;
    return cell;
  }
  MVInk *chevron = [[MVInk alloc] initWithSymbol:row.closed ? @"chevron.right" : @"chevron.down" color:MVQuietColor() size:9];
  chevron.translatesAutoresizingMaskIntoConstraints = NO;
  [cell addSubview:chevron];
  [NSLayoutConstraint activateConstraints:@[
    [chevron.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor
                                          constant:kSidebarIn],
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
