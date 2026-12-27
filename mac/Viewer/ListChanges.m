// The same rows told again: only those that moved are moved and only those whose looks differ are drawn anew, as a
// list of thirty devices told again as one started laid all thirty out again. And rows that open.
#import "List.h"
#import "Style.h"

/// All a row of a title and a line beneath shows: two that are alike here are drawn alike. A dot is drawn by its own mark
/// for a person who asked for more than colour, so a row kept from before that is no longer the row they see.
static NSArray *looksOf(MVRow *row) {
  return @[row.title ?: @"", row.detail ?: @"", row.help ?: @"", row.symbol ?: @"", row.picture ?: @"", row.tint ?: NSNull.null, row.tile ?: NSNull.null, row.dot ?: NSNull.null, row.dotShape ?: @"", row.button ?: @"", @(row.buttonWhenPointed), @(row.level), @(row.wraps), @(row.header), @(row.waitsSince.timeIntervalSinceReferenceDate), row.waitsPart ?: @-1, @(MVWithoutColor()), @(row.count), @(row.closed), @(row.low), @(row.shaped), row.says ?: @""];
}

/// The same as one text, to keep a row's cell under, each colour as it is drawn now.
NSString *MVRowLooks(MVRow *row) {
  NSMutableArray *looks = [looksOf(row) mutableCopy];
  for (NSUInteger i = 0; i < looks.count; i++) {
    if (![looks[i] isKindOfClass:NSColor.class]) continue;
    NSColor *rgb = [looks[i] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    looks[i] = [NSString stringWithFormat:@"%.4f %.4f %.4f %.4f", rgb.redComponent, rgb.greenComponent, rgb.blueComponent, rgb.alphaComponent];
  }
  return [looks componentsJoinedByString:@"\x1f"];
}

/// Each row whose looks differ from the row it was is drawn anew, and its height asked again: a line beneath that wraps
/// may now take more lines, or fewer.
@implementation MVList (Changes)

- (void)setRows:(NSArray<MVRow *> *)rows showing:(NSUInteger)at {
  if (_lines || NSLocationInRange(at, [_table rowsInRect:_table.visibleRect])) self.rows = rows;
  else {
    // told as all others, the table makes its rows where it next stands: each one in sight was made anew only to leave
    _rows = [rows copy];
    [_table reloadData];
    [self moveActs];
  }
  [self showRow:at];
}

- (void)redrawWhereDiffers:(NSDictionary<NSString *, MVRow *> *)was {
  NSIndexSet *changed = [_rows indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
    MVRow *before = was[row.identity];
    return before && ![looksOf(row) isEqual:looksOf(before)];
  }];
  if (!changed.count) return;
  [_table reloadDataForRowIndexes:changed columnIndexes:[NSIndexSet indexSetWithIndex:0]];
  // at once, as a wrapped row's is: left to the table, a row grows over a fifth of a second, a new bar below it till then
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = 0;
  [_table noteHeightOfRowsWithIndexesChanged:changed];
  [NSAnimationContext endGrouping];
}

/// Insert and remove rows together only when the surviving rows keep their order.
- (BOOL)changeMembership:(NSArray<MVRow *> *)rows before:(NSArray *)before after:(NSArray *)after was:(NSDictionary *)was next:(NSSet *)next {
  NSIndexSet *gone = [before indexesOfObjectsPassingTest:^BOOL(id one, __unused NSUInteger i, __unused BOOL *stop) {
    return ![next containsObject:one];
  }];
  NSIndexSet *come = [after indexesOfObjectsPassingTest:^BOOL(id one, __unused NSUInteger i, __unused BOOL *stop) {
    return was[one] == nil;
  }];
  NSMutableArray *kept = [before mutableCopy], *still = [after mutableCopy];
  [kept removeObjectsAtIndexes:gone];
  [still removeObjectsAtIndexes:come];
  if (![kept isEqual:still]) return NO;
  _rows = [rows copy];
  [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
    context.duration = MVListChangeSeconds;
    [self->_table beginUpdates];
    [self->_table removeRowsAtIndexes:gone withAnimation:NSTableViewAnimationEffectFade];
    [self->_table insertRowsAtIndexes:come withAnimation:NSTableViewAnimationEffectFade | NSTableViewAnimationSlideDown];
    [self->_table endUpdates];
  }];
  [self redrawWhereDiffers:was];
  return YES;
}

/// The same rows told again: one that moved is moved, and only those that differ are drawn anew. A list of thirty devices
/// told again as one of them started laid all thirty out again, for a twentieth of a second.
- (BOOL)changeWhereDiffers:(NSArray<MVRow *> *)rows {
  NSArray *before = [_rows valueForKey:@"identity"], *after = [rows valueForKey:@"identity"];
  if (!before.count) return NO;
  NSDictionary<NSString *, MVRow *> *was = [NSDictionary dictionaryWithObjects:_rows forKeys:before];
  if (was.count != before.count) return NO;
  if ([before isEqual:after]) {
    _rows = [rows copy];
    [self redrawWhereDiffers:was];
    return YES;
  }
  NSSet *next = [NSSet setWithArray:after];
  if (next.count != after.count) return NO;
  if (![next isEqualToSet:[NSSet setWithArray:before]]) {
    if (!_arrives || !MVMoves()) return NO;
    return [self changeMembership:rows before:before after:after was:was next:next];
  }
  _rows = [rows copy];
  NSMutableArray *order = [before mutableCopy];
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

@implementation MVList (Opens)

- (void)openRowsBy:(void (^)(MVRow *row))open {
  _opens = [open copy];
  _table.target = self;
  _table.doubleAction = @selector(rowDoubled:);
  __weak MVList *weak = self;
  _table.onKey = ^BOOL(NSString *key) {
    MVList *list = weak;
    if (![key isEqual:@"open"] || !list.selected) return NO;
    list->_opens(list.selected);
    return YES;
  };
}

- (void)rowDoubled:(id)sender {
  NSInteger at = _table.clickedRow;
  // a double click on a heading, or under the last row, opens nothing
  if (at >= 0 && (NSUInteger)at < _rows.count && !_rows[(NSUInteger)at].header) _opens(_rows[(NSUInteger)at]);
}

@end
