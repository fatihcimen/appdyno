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

/// A chip's room around its words, and between two chips, across and down.
static const double kChipPadX = 5, kChipPadY = 1.5, kChipGap = 4, kChipLineGap = 3;

/// Where each chip of `words`, its parts between ` · `, stands in `wide` points, from the top: as many a line as fit, and
/// one wider than a line on a line of its own, its words wrapped in it. `high` is the height they come to.
static NSArray<NSValue *> *chipsPlaced(NSString *words, CGFloat wide, CGFloat *high) {
  NSMutableArray<NSValue *> *placed = [NSMutableArray array];
  CGFloat x = 0, y = 0, line = 0;
  for (NSString *part in [words componentsSeparatedByString:@" · "]) {
    CGFloat inside = MAX(1, wide - 2 * kChipPadX);
    CGFloat w = MIN(ceil([part sizeWithAttributes:@{NSFontAttributeName: [NSFont systemFontOfSize:11]}].width), inside) + 2 * kChipPadX;
    CGFloat h = ceil(lineHigh(part, inside)) + 2 * kChipPadY;
    if (x > 0 && x + w > wide) {
      y += line + kChipLineGap;
      x = line = 0;
    }
    [placed addObject:[NSValue valueWithRect:NSMakeRect(x, y, w, h)]];
    x += w + kChipGap;
    line = MAX(line, h);
  }
  *high = y + line;
  return placed;
}

/// The height a row's line beneath takes at `wide`: its words wrapped, or its chips.
static CGFloat beneathHigh(MVRow *row, CGFloat wide) {
  CGFloat high = 0;
  if (row.chips) chipsPlaced(row.detail, wide, &high);
  return row.chips ? high : lineHigh(row.detail, wide);
}

/// What a row's measured height is kept by: its width, whether it shows chips, and its words.
static NSString *heightKey(MVRow *row, CGFloat wide) {
  return [NSString stringWithFormat:@"%.1f\x1f%d\x1f%@", wide, row.chips, row.detail];
}

/// A wrapping row of a title and a line beneath, with a mark before them, as one view that draws them: three views and
/// their text fields' own made for each row cost the most of a list's show in a process that had made many views, as
/// each new view is registered in a table such a process has grown. The view is taken again by the next row of its kind.
@interface MVWrapCell : MVRowCell <MVShowsWords>
@property(nonatomic) CGFloat indent;
/// The width its line beneath wraps at, as its row's height was measured.
@property(nonatomic) CGFloat wrapWide;
@property(nonatomic, copy, nullable) NSString *symbol, *said, *beneath;
@property(nonatomic, nullable) NSColor *tint;
/// Its line beneath stands as chips, a part each.
@property(nonatomic) BOOL chips;
@end

static NSDictionary *saidAttributes(BOOL chosen) {
  NSMutableParagraphStyle *cut = [NSMutableParagraphStyle new];
  cut.lineBreakMode = NSLineBreakByTruncatingTail;
  return @{NSFontAttributeName: [NSFont systemFontOfSize:NSFont.systemFontSize weight:chosen ? NSFontWeightSemibold : NSFontWeightRegular],
           NSForegroundColorAttributeName: MVInkColor(),
           NSParagraphStyleAttributeName: cut};
}

static NSDictionary *beneathAttributes(void) {
  return @{NSFontAttributeName: [NSFont systemFontOfSize:11], NSForegroundColorAttributeName: MVQuietColor()};
}

@implementation MVWrapCell {
  BOOL _drawnChosen;
}

- (BOOL)isFlipped {
  return YES;
}

- (void)choose:(BOOL)chosen {
  [super choose:chosen];
  if (chosen == _drawnChosen) return;
  _drawnChosen = chosen;
  self.needsDisplay = YES;
}

- (void)prepareForReuse {
  [super prepareForReuse];
  _drawnChosen = NO;
  self.toolTip = nil;
}

/// Where its words are drawn, across from the row's middle: its title the whole width, and its line beneath at the width
/// its row's height was measured at, none where it has none.
- (void)placeSaid:(NSRect *)said beneath:(NSRect *)beneath {
  NSRect bounds = self.bounds;
  CGFloat words = self.indent + kMarkWide + kMarkGap, wide = MAX(0, NSWidth(bounds) - words - kEndGap);
  CGFloat title = ceil([@"X" sizeWithAttributes:saidAttributes(_drawnChosen)].height);
  CGFloat under = MIN(self.wrapWide, wide), detail = 0;
  if (self.chips && self.beneath.length) chipsPlaced(self.beneath, under, &detail);
  else if (self.beneath.length) detail = ceil(lineHigh(self.beneath, under));
  CGFloat top = round((NSHeight(bounds) - title - (detail ? kLineGap + detail : 0)) / 2);
  *said = NSMakeRect(words, top, wide, title);
  *beneath = detail ? NSMakeRect(words, top + title + kLineGap, under, detail) : NSZeroRect;
}

/// Where its line beneath is drawn, for a test that it stands whole.
- (NSRect)beneathRect {
  NSRect said, beneath;
  [self placeSaid:&said beneath:&beneath];
  return beneath;
}

- (void)drawRect:(NSRect)dirty {
  NSRect bounds = self.bounds, said, beneath;
  [self placeSaid:&said beneath:&beneath];
  if (self.symbol) {
    NSImage *mark = MVSymbol(self.symbol, self.tint ?: MVInkColor(), 15, NSFontWeightRegular);
    NSSize size = mark.size;
    [mark drawInRect:[self backingAlignedRect:NSMakeRect(self.indent + (kMarkWide - size.width) / 2, (NSHeight(bounds) - size.height) / 2, size.width, size.height) options:NSAlignAllEdgesNearest]
              fromRect:NSZeroRect
             operation:NSCompositingOperationSourceOver
              fraction:1
        respectFlipped:YES
                 hints:nil];
  }
  [self.said ?: @"" drawWithRect:said options:NSStringDrawingUsesLineFragmentOrigin | NSStringDrawingTruncatesLastVisibleLine attributes:saidAttributes(_drawnChosen)];
  // at the width it was measured at, so that it wraps where the row's height counted its lines
  if (NSIsEmptyRect(beneath)) return;
  if (!self.chips) return [self.beneath drawWithRect:beneath options:NSStringDrawingUsesLineFragmentOrigin attributes:beneathAttributes()];
  [self drawChipsIn:beneath];
}

/// Each part of its line beneath as a chip: its words in ink on a quiet fill, as legible as a line's, wrapped within it.
- (void)drawChipsIn:(NSRect)beneath {
  CGFloat high = 0;
  NSArray<NSValue *> *placed = chipsPlaced(self.beneath, NSWidth(beneath), &high);
  NSArray<NSString *> *parts = [self.beneath componentsSeparatedByString:@" · "];
  NSDictionary *ink = @{NSFontAttributeName: [NSFont systemFontOfSize:11], NSForegroundColorAttributeName: MVInkColor()};
  NSColor *quiet = [NSColor.labelColor colorWithAlphaComponent:0.08];
  for (NSUInteger i = 0; i < placed.count && i < parts.count; i++) {
    NSRect chip = NSOffsetRect(placed[i].rectValue, NSMinX(beneath), NSMinY(beneath));
    // set for each: words drawn leave their ink as the fill
    [quiet setFill];
    [[NSBezierPath bezierPathWithRoundedRect:chip xRadius:4 yRadius:4] fill];
    [parts[i] drawWithRect:NSInsetRect(chip, kChipPadX, kChipPadY) options:NSStringDrawingUsesLineFragmentOrigin attributes:ink];
  }
}

/// Its words as a window's parts read them, for its pictures and the sweep of its words: they are drawn, not held by
/// fields of their own.
- (NSString *)shownWords {
  return self.beneath.length ? [NSString stringWithFormat:@"%@\n%@", self.said ?: @"", self.beneath] : self.said ?
                                                                                                                 : @"";
}

- (BOOL)isAccessibilityElement {
  return YES;
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityStaticTextRole;
}

- (nullable NSString *)accessibilityLabel {
  return self.said;
}

- (nullable id)accessibilityValue {
  return self.beneath;
}
@end

@implementation MVList (Wraps)

/// A row's height at the width it wraps at now, measured: as many lines more as its line beneath takes past the first.
- (CGFloat)measured:(MVRow *)row {
  CGFloat wide = MVWrapWidth(_table, row);
  NSString *key = heightKey(row, wide);
  NSNumber *high = [_heights objectForKey:key];
  if (high) return high.doubleValue;
  static CGFloat one;
  if (!one) one = lineHigh(@"X", CGFLOAT_MAX);
  _guess = _table.rowHeight + MAX(0, ceil(beneathHigh(row, wide) - one));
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
  NSNumber *high = [_heights objectForKey:heightKey(row, MVWrapWidth(table, row))];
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

/// The heights told once at a time: a fit asks the rows' heights, where a row guessed again is measured and the heights
/// told anew, inside the fit that asks again, which once ran until the stack ran out. The fit told first reads them all.
- (void)tellHeights {
  if (!self.onHeights || _telling) return;
  _telling = YES;
  self.onHeights();
  _telling = NO;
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
  [self tellHeights];
}

/// A line beneath that wraps takes the lines its column's width gives it: a list told its rows before it stood, as a pane
/// told what it shows before it first shows, measured each at AppKit's first width, 112 points, and kept 200 findings'
/// rows seven lines too tall. Each is asked its height again as the width changes, and a row shown keeps its cell, told
/// the width its words wrap at now: made anew here, the cell took its row's new height while the row still stood at the
/// old, and the row's resize then carried it by the difference, its mark and words 7 points off the row's middle.
- (void)tableViewColumnDidResize:(NSNotification *)notification {
  NSTableView *table = _table;
  NSArray<MVRow *> *rows = _rows;
  NSIndexSet *wrapping = _lines ? nil : [rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
    return row.wraps && row.detail.length;
  }];
  if (!wrapping.count) return;
  NSMutableIndexSet *made = [NSMutableIndexSet indexSet];
  [wrapping enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    NSView *cell = [table viewAtColumn:0 row:(NSInteger)at makeIfNecessary:NO];
    // one with a button, a dot or a tile is its fields, laid out for the width of when it was made: made anew
    if (![cell isKindOfClass:MVWrapCell.class]) {
      if (cell) [made addIndex:at];
      return;
    }
    ((MVWrapCell *)cell).wrapWide = MVWrapWidth(table, rows[at]);
    cell.needsDisplay = YES;
  }];
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = 0;
  if (made.count) [table reloadDataForRowIndexes:made columnIndexes:[NSIndexSet indexSetWithIndex:0]];
  [table noteHeightOfRowsWithIndexesChanged:wrapping];
  [NSAnimationContext endGrouping];
  [self tellHeights];
}

- (nullable MVRowCell *)wrapCell:(MVRow *)row in:(NSTableView *)table indent:(CGFloat)indent {
  if (!row.wraps || row.header || row.button || row.dot || row.tile) return nil;
  // one a row of its kind left, else made
  MVWrapCell *cell = [table makeViewWithIdentifier:@"mvWrap" owner:nil];
  if (!cell) {
    cell = [MVWrapCell new];
    cell.identifier = @"mvWrap";
  }
  cell.indent = indent;
  cell.symbol = row.symbol;
  cell.tint = row.tint;
  cell.said = row.title ?: @"";
  // its line beneath as one paragraph, wrapped where the row's height measured it
  cell.beneath = [row.detail ?: @"" stringByReplacingOccurrencesOfString:@"\n" withString:@" "];
  cell.chips = row.chips;
  cell.wrapWide = MVWrapWidth(table, row);
  cell.needsDisplay = YES;
  return cell;
}

@end
