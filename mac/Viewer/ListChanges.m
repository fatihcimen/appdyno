// The same rows told again: only those that moved are moved and only those whose looks differ are drawn anew, as a
// list of thirty devices told again as one started laid all thirty out again.
#import "List.h"
#import "Style.h"

/// A colour as it is drawn now: the palette makes its colours anew each time they are asked for.
static NSString *drawnColor(NSColor *_Nullable color) {
  NSColor *rgb = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return rgb ? [NSString stringWithFormat:@"%.4f %.4f %.4f %.4f", rgb.redComponent, rgb.greenComponent, rgb.blueComponent, rgb.alphaComponent] : @"";
}

/// All a row of a title and a line beneath shows: two that are alike here are drawn alike. A dot is drawn by its own mark
/// for a person who asked for more than colour, so a row kept from before that is no longer the row they see.
NSString *MVRowLooks(MVRow *row) {
  return [@[row.title ?: @"", row.detail ?: @"", row.help ?: @"", row.symbol ?: @"", row.picture ?: @"", drawnColor(row.tint), drawnColor(row.tile), drawnColor(row.dot), row.dotShape ?: @"", row.button ?: @"", @(row.wraps), @(row.header), @(row.waitsSince.timeIntervalSinceReferenceDate), row.waitsPart ?: @-1, @(MVWithoutColor()), @(row.count), @(row.closed)] componentsJoinedByString:@"\x1f"];
}

/// Each row whose looks differ from the row it was is drawn anew, and its height asked again: a line beneath that wraps
/// may now take more lines, or fewer.
@implementation MVList (Changes)

- (void)redrawWhereDiffers:(NSDictionary<NSString *, MVRow *> *)was {
  NSIndexSet *changed = [_rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
    MVRow *before = was[row.identity];
    return before && ![MVRowLooks(row) isEqual:MVRowLooks(before)];
  }];
  if (!changed.count) return;
  [_table reloadDataForRowIndexes:changed columnIndexes:[NSIndexSet indexSetWithIndex:0]];
  // at once, as a wrapped row's is: left to the table, a row grows over a fifth of a second, a new bar below it till then
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = 0;
  [_table noteHeightOfRowsWithIndexesChanged:changed];
  [NSAnimationContext endGrouping];
}

/// The same rows told again: one that moved is moved, and only those that differ are drawn anew. A list of thirty devices
/// told again as one of them started laid all thirty out again, for a twentieth of a second.
- (BOOL)changeWhereDiffers:(NSArray<MVRow *> *)rows {
  NSArray *before = [_rows valueForKey:@"identity"], *after = [rows valueForKey:@"identity"];
  NSSet *same = [NSSet setWithArray:after];
  if (!_rows.count || before.count != after.count || same.count != after.count || ![same isEqualToSet:[NSSet setWithArray:before]]) return NO;
  NSDictionary<NSString *, MVRow *> *was = [NSDictionary dictionaryWithObjects:_rows forKeys:before];
  NSMutableArray *order = [before mutableCopy];
  _rows = [rows copy];
  // a move is a jump unless rows that come and go are shown coming and going
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = _arrives && MVMoves() ? MVListChangeSeconds : 0;
  [_table beginUpdates];
  for (NSUInteger at = 0; at < after.count; at++) {
    NSUInteger from = [order indexOfObject:after[at]];
    if (from != at) {
      [_table moveRowAtIndex:(NSInteger)from toIndex:(NSInteger)at];
      [order removeObjectAtIndex:from];
      [order insertObject:after[at] atIndex:at];
    }
  }
  [_table endUpdates];
  [self redrawWhereDiffers:was];
  [NSAnimationContext endGrouping];
  return YES;
}

@end
