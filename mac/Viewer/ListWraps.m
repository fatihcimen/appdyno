// A list's rows whose line beneath wraps, as the Accessibility pane's findings do: their heights, measured once for
// their words at a width, and their cells, laid out by hand. 200 findings shown held the main thread 27 ms here and up
// to 179 ms on a hosted Mac, much of it in measuring every row's lines, at a width the list did not keep.
#import "List.h"
#import "Words.h"

/// Rows measured a pass, of those guessed: 50 take about 2.5 ms here, where 175 at once took 8.5 ms.
static const NSUInteger kMeasuredAPass = 50;
/// A row's mark and what stands between it and the row's words, and what the words leave at the row's end, as a row
/// that does not wrap has them.
static const double kMarkWide = 18, kMarkGap = 8, kEndGap = 4, kLineGap = 1;

static CGFloat lineHigh(NSString *words, CGFloat wide) {
  return NSHeight([words boundingRectWithSize:NSMakeSize(wide, CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin attributes:@{NSFontAttributeName: [NSFont systemFontOfSize:11]}]);
}

/// A wrapping row of a title and a line beneath, with a mark before them: its parts placed by its own measure, each
/// across from the row's middle, where two stacks and their constraints placed them in 2 ms more of the 13 a list of 200
/// findings took to first show.
@interface MVWrapCell : MVRowCell
@property(nonatomic) NSTextField *detail;
@property(nonatomic) CGFloat indent;
@end

@implementation MVWrapCell
/// Placed anew as its row's height is measured, where a guess stood.
- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  self.needsLayout = YES;
}

- (void)layout {
  [super layout];
  NSRect bounds = self.bounds;
  CGFloat words = self.indent + kMarkWide + kMarkGap, wide = MAX(0, NSWidth(bounds) - words - kEndGap);
  NSSize title = self.title.intrinsicContentSize, detail = self.detail.hidden ? NSZeroSize : self.detail.intrinsicContentSize;
  CGFloat mark = MAX(0, self.mark.intrinsicContentSize.height);
  CGFloat block = title.height + (self.detail.hidden ? 0 : kLineGap + detail.height), top = (NSHeight(bounds) - block) / 2;
  // from the top as a person reads it, whichever way the cell counts; on whole pixels, never less than its words measured,
  // as a line beneath a fraction of a point narrower wraps once more and its last line is cut
  void (^place)(NSView *, CGFloat, CGFloat, CGFloat, CGFloat) = ^(NSView *view, CGFloat x, CGFloat y, CGFloat w, CGFloat h) {
    view.frame = [self backingAlignedRect:NSMakeRect(x, self.isFlipped ? y : NSHeight(bounds) - y - h, w, h) options:NSAlignMinXNearest | NSAlignMinYNearest | NSAlignWidthOutward | NSAlignHeightOutward];
  };
  place(self.mark, self.indent, (NSHeight(bounds) - mark) / 2, kMarkWide, mark);
  // the title the whole width, as a chosen row's grows bolder after it is placed
  place(self.title, words, top, wide, title.height);
  // the line beneath as wide as its lines were measured at: its own width, its widest line's to a whole point, may be a
  // fraction too narrow for that line, which then wraps once more under the row's end
  if (!self.detail.hidden) place(self.detail, words, top + title.height + kLineGap, MIN(self.detail.preferredMaxLayoutWidth, wide), detail.height);
}
@end

@implementation MVList (Wraps)

/// A row's height at the width it wraps at now, measured: as many lines more as its line beneath takes past the first.
- (CGFloat)measured:(MVRow *)row {
  CGFloat wide = MVWrapWidth(_table, row);
  NSString *key = [NSString stringWithFormat:@"%.1f\x1f%@", wide, row.detail];
  NSNumber *high = [_heights objectForKey:key];
  if (high) return high.doubleValue;
  static CGFloat one;
  if (!one) one = lineHigh(@"X", CGFLOAT_MAX);
  _guess = _table.rowHeight + MAX(0, ceil(lineHigh(row.detail, wide) - one));
  if (!_heights) _heights = [NSCache new];
  [_heights setObject:@(_guess) forKey:key];
  return _guess;
}

- (CGFloat)wrappedHeight:(NSInteger)at lowest:(CGFloat)lowest {
  NSTableView *table = _table;
  MVRow *row = _rows[(NSUInteger)at];
  // a list not laid out yet has no width to wrap at: its column's is AppKit's first, and the row is asked again as the
  // column takes its own
  if (NSWidth(self.frame) <= 0) return table.rowHeight;
  NSNumber *high = [_heights objectForKey:[NSString stringWithFormat:@"%.1f\x1f%@", MVWrapWidth(table, row), row.detail]];
  if (high) return high.doubleValue;
  // one that stands below what shows, though every row above it were as low as a row can be, is guessed now and measured
  // a pass later: its height moves nothing in sight
  if (at * (lowest + table.intercellSpacing.height) <= NSMaxY(self.contentView.bounds)) return [self measured:row];
  [self guessed:(NSUInteger)at];
  return _guess > 0 ? _guess : table.rowHeight;
}

- (void)guessed:(NSUInteger)at {
  if (!_guessed) _guessed = [NSMutableIndexSet indexSet];
  [_guessed addIndex:at];
  if (_measuring) return;
  _measuring = YES;
  __weak MVList *weak = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    [weak measureGuessedAPass];
  });
}

/// Those guessed, a few a pass, so that a long list's first show holds the main thread for what shows alone.
- (void)measureGuessedAPass {
  _measuring = NO;
  NSMutableIndexSet *now = [NSMutableIndexSet indexSet];
  [_guessed enumerateIndexesUsingBlock:^(NSUInteger at, BOOL *stop) {
    [now addIndex:at];
    *stop = now.count >= kMeasuredAPass;
  }];
  [self measure:now];
  if (!_guessed.count || _measuring) return;
  _measuring = YES;
  __weak MVList *weak = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    [weak measureGuessedAPass];
  });
}

- (void)measureGuessedTo:(NSUInteger)last {
  if (_guessed.count) [self measure:[_guessed indexesInRange:NSMakeRange(0, last + 1)
                                                     options:0
                                                 passingTest:^BOOL(__unused NSUInteger at, __unused BOOL *stop) {
                                                   return YES;
                                                 }]];
}

/// Rows measured wherever they stand, and their heights asked again.
- (void)measure:(NSIndexSet *)rows {
  [_guessed removeIndexes:rows];
  NSArray<MVRow *> *all = _rows;
  NSIndexSet *here = [rows indexesPassingTest:^BOOL(NSUInteger at, __unused BOOL *stop) {
    return at < all.count && all[at].wraps && !all[at].header && all[at].detail.length;
  }];
  if (!here.count) return;
  [here enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    [self measured:all[at]];
  }];
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = 0;
  [_table noteHeightOfRowsWithIndexesChanged:here];
  [NSAnimationContext endGrouping];
  if (self.onHeights) self.onHeights();
}

/// A line beneath that wraps takes the lines its column's width gives it: a list told its rows before it stood, as a pane
/// told what it shows before it first shows, measured each at AppKit's first width, 112 points, and kept 200 findings'
/// rows seven lines too tall. Each is asked its height again as the width changes, and a row shown is made anew, as its
/// words wrap at the width of when it was made.
- (void)tableViewColumnDidResize:(NSNotification *)notification {
  NSTableView *table = _table;
  NSIndexSet *wrapping = _lines ? nil : [_rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
    return row.wraps && row.detail.length;
  }];
  if (!wrapping.count) return;
  NSIndexSet *made = [wrapping indexesPassingTest:^BOOL(NSUInteger at, __unused BOOL *stop) {
    return [table viewAtColumn:0 row:(NSInteger)at makeIfNecessary:NO] != nil;
  }];
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = 0;
  if (made.count) [table reloadDataForRowIndexes:made columnIndexes:[NSIndexSet indexSetWithIndex:0]];
  [table noteHeightOfRowsWithIndexesChanged:wrapping];
  [NSAnimationContext endGrouping];
  if (self.onHeights) self.onHeights();
}

- (nullable MVRowCell *)wrapCell:(MVRow *)row in:(NSTableView *)table indent:(CGFloat)indent {
  if (!row.wraps || row.header || row.button || row.dot || row.tile) return nil;
  MVWrapCell *cell = [MVWrapCell new];
  cell.indent = indent;
  cell.mark = row.symbol ? [[MVInk alloc] initWithSymbol:row.symbol color:row.tint ?: MVInkColor() size:15] : [NSView new];
  cell.title = MVContentText(row.title ?: @"", MVStyleBody);
  // its line beneath as one paragraph, wrapped where the row's height measured it
  cell.detail = MVContentText([row.detail ?: @"" stringByReplacingOccurrencesOfString:@"\n" withString:@" "], MVStyleSub);
  cell.detail.lineBreakMode = NSLineBreakByWordWrapping;
  cell.detail.maximumNumberOfLines = 0;
  cell.detail.preferredMaxLayoutWidth = MVWrapWidth(table, row);
  cell.detail.hidden = !row.detail.length;
  for (NSView *view in @[cell.mark, cell.title, cell.detail]) [cell addSubview:view];
  return cell;
}

@end
