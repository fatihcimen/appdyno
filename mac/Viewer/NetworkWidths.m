// A request list's columns by its width. Each column set moves every cell after it, in each row the table holds: with
// thousands of requests a list made narrow column by column held the main thread for what a person sees as a hitch, so
// they come to their room there in the one pass that makes the table narrow.
#import "NetworkWidths.h"
#import "Choices.h"
#import "NetworkColumns.h"

/// The list's width under which a path beside all eight columns is cut, at the pane's own text size.
static const double kNarrow = 760;

@implementation MVNetworkWidths {
  __weak NSTableView *_table;
  /// The text size the columns stand at.
  CGFloat _scale;
  /// As wide as each was before the list turned narrow.
  NSDictionary<NSString *, NSNumber *> *_wide;
}

- (instancetype)initWithTable:(NSTableView *)table {
  if ((self = [super init])) {
    _table = table;
    _scale = MVPaneTextScale();
  }
  return self;
}

static BOOL narrowAt(double wide) {
  return wide > 0 && wide < kNarrow * MVPaneTextScale();
}

/// No width is saved until the list is wide again: these are the window's, not a person's.
- (void)keep {
  _wide = MVNetworkColumnWidths(_table);
  _table.autosaveTableColumns = NO;
}

- (void)toNarrow {
  _narrow = YES;
  MVNetworkNarrowColumns(_table);
}

- (void)toWide {
  _narrow = NO;
  MVNetworkWidenColumns(_table, _wide);
  if (!_table.autosaveName.length) return;
  // what was saved is read again as this is set, and the order of sorting chosen since stays
  NSArray<NSSortDescriptor *> *sorted = _table.sortDescriptors;
  _table.autosaveTableColumns = YES;
  _table.sortDescriptors = sorted;
}

- (BOOL)wide:(double)wide set:(void (^)(void))set {
  BOOL narrow = narrowAt(wide), turns = narrow != _narrow;
  // kept before the table squeezes them into the new width
  if (turns && narrow) {
    [self keep];
    MVNetworkReadyNarrow(_table);
  }
  set();
  if (turns && narrow) [self toNarrow];
  else if (turns) [self toWide];
  return turns;
}

- (void)takeTextSizeAt:(double)wide rowHeight:(CGFloat)rowHeight {
  double grown = MVPaneTextScale() / _scale;
  _scale = MVPaneTextScale();
  // the rows let go first, as no cell then moves with the columns
  [_table reloadData];
  BOOL narrow = narrowAt(wide);
  // a list that stays narrow has its columns set once, the widths kept for a wide one grown beside them
  if (_narrow && narrow) _wide = MVNetworkGrownWidths(_wide, grown);
  else if (_narrow) [self toWide];
  MVNetworkSizeColumns(_table, grown);
  _table.rowHeight = rowHeight;
  if (narrow && !_narrow) [self keep];
  if (narrow) [self toNarrow];
}

@end
