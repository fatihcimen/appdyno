// The Network list's groups turned: a press on a group's row, by the pointer, a screen reader or the keyboard, closes it
// over its requests or opens it; and what is chosen or shown from elsewhere has its group opened.
#import "NetworkColumns.h"
#import "Window.h"

@implementation MVNetworkTable (Groups)

- (BOOL)narrowed {
  return self.groups.narrowed;
}

- (void)setNarrowed:(BOOL)narrowed {
  self.groups.narrowed = narrowed;
}

- (BOOL)allClosed {
  return self.groups.allClosed;
}

- (void)closeAll:(BOOL)closed {
  [self.groups closeAll:closed];
  [self turned];
}

- (void)pressed:(id)sender {
  NSInteger at = self.tableView.clickedRow;
  MVRow *row = at >= 0 && at < (NSInteger)self.shown.count ? self.shown[(NSUInteger)at] : nil;
  if (!row.header) return;
  if (NSApp.currentEvent.modifierFlags & NSEventModifierFlagOption) return [self closeAll:!row.closed];
  [self turnGroup:row.title];
}

/// The name of the group a request stands under, as the list is grouped.
- (NSString *)groupOf:(MVRow *)row {
  if (self.grouping == MVNetworkGroupingAct) return self.groups.acts ? MVNetworkActKey(row.entry) : @"";
  return self.grouping == MVNetworkGroupingHost ? MVNetworkHostOf(row) : MVNetworkEndpointOf(row);
}

- (void)turnGroup:(NSString *)name {
  [self.groups turn:name];
  [self turned];
}

/// The rows as the groups are closed now, the list standing where it stood. What was chosen under one that closed is
/// chosen no more, which is told as a person's own choice is.
- (void)turned {
  NSUInteger chosen = self.selectedKeys.count;
  [self take:self.rows];
  if (chosen != self.selectedKeys.count && self.onSelect) self.onSelect(self.selected);
}

- (void)reveal:(NSArray<NSString *> *)keys {
  if ([self opens:keys]) [self turned];
}

- (BOOL)opens:(NSArray<NSString *> *)keys {
  // most lists have none closed, and one of thousands is chosen in with each arrow key
  if (self.grouping == MVNetworkGroupingNone || !self.groups.anyClosed || !keys.count) return NO;
  NSSet<NSString *> *asked = [NSSet setWithArray:keys];
  BOOL opened = NO;
  for (MVRow *row in self.rows)
    if ([asked containsObject:row.key]) opened |= [self.groups open:[self groupOf:row]];
  return opened;
}

/// Each found by its key once: a person who chose all of thousands has them chosen again as the list is read again.
- (void)chooseKeys:(NSArray<NSString *> *)keys {
  NSMutableDictionary<NSString *, NSNumber *> *place = [NSMutableDictionary dictionaryWithCapacity:keys.count];
  for (NSString *key in keys) place[key] = @(NSNotFound);
  [self.shown enumerateObjectsUsingBlock:^(MVRow *row, NSUInteger at, __unused BOOL *stop) {
    if (place[row.key]) place[row.key] = @(at);
  }];
  NSMutableIndexSet *rows = [NSMutableIndexSet indexSet];
  for (NSString *key in keys)
    if (place[key].unsignedIntegerValue != NSNotFound) [rows addIndex:place[key].unsignedIntegerValue];
  if (!rows.count) return [self.tableView deselectAll:nil];
  NSUInteger lastAt = place[keys.lastObject].unsignedIntegerValue;
  if (lastAt != NSNotFound) [rows removeIndex:lastAt];
  [self.tableView selectRowIndexes:rows byExtendingSelection:NO];
  if (lastAt != NSNotFound) [self.tableView selectRowIndexes:[NSIndexSet indexSetWithIndex:lastAt] byExtendingSelection:YES];
}

- (nullable MVRow *)head {
  NSInteger at = self.tableView.selectedRow;
  MVRow *row = at >= 0 && at < (NSInteger)self.shown.count ? self.shown[(NSUInteger)at] : nil;
  return row.header ? row : nil;
}

- (BOOL)turnTo:(BOOL)open {
  MVRow *head = self.head, *chosen = self.selected;
  NSString *name = head ? head.title : chosen ? [self groupOf:chosen]
                                              : @"";
  if (self.grouping == MVNetworkGroupingNone || !name.length || (open && !head)) return NO;
  // a group's row chosen is a closed one: there is no more of it to close
  if (!open && head) return YES;
  [self turnGroup:name];
  NSUInteger at = [self.shown indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger i, __unused BOOL *stop) {
    return row.header && [row.title isEqual:name];
  }];
  if (at == NSNotFound) return YES;
  NSInteger to = (NSInteger)at + (open ? 1 : 0);
  [self.tableView selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)to] byExtendingSelection:NO];
  [self.tableView scrollRowToVisible:to];
  return YES;
}

- (BOOL)bands:(NSInteger)at {
  MVRow *row = at < (NSInteger)self.shown.count ? self.shown[(NSUInteger)at] : nil;
  return row.header && (self.grouping != MVNetworkGroupingEndpoint || !row.closed);
}

@end

@implementation MVNetworkTable (Hosts)

- (BOOL)needsHosts {
  if (self.oneHost || self.grouping == MVNetworkGroupingHost || ![self.tableView tableColumnWithIdentifier:@"host"].hidden) return NO;
  NSString *first = nil;
  for (MVRow *row in self.rows) {
    // of the host found already, as most are: its address is not read again
    if (!row.host || [row.host isEqual:first]) continue;
    NSString *host = MVNetworkLeadHost(row);
    if (first && host) return YES;
    first = first ?: host;
  }
  return NO;
}

- (void)lead:(MVNetworkCell *)cell of:(MVRow *)row {
  cell.host = self.hosts ? MVNetworkLeadHost(row) : nil;
  cell.heardHost = self.oneHost ? MVNetworkLeadHost(row) : nil;
}

- (void)leadPaths {
  BOOL hosts = self.needsHosts;
  if (hosts == self.hosts) return;
  self.hosts = hosts;
  NSInteger path = [self.tableView columnWithIdentifier:@"path"];
  [self.tableView enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, NSInteger at) {
    MVNetworkCell *cell = path < view.numberOfColumns ? [view viewAtColumn:path] : nil;
    if (at >= 0 && at < (NSInteger)self.shown.count && [cell isKindOfClass:MVNetworkCell.class]) [self fill:cell key:cell.identifier row:self.shown[(NSUInteger)at]];
  }];
}

@end

@implementation MVNetworkTable (Places)

- (void)showSelected {
  if (self.tableView.selectedRow >= 0) [self.tableView scrollRowToVisible:self.tableView.selectedRow];
}

/// Where the request at that place in `rows` stands in the table, under the rows of groups above it where grouped.
- (NSInteger)tableRowOf:(NSUInteger)at {
  if (self.grouping == MVNetworkGroupingNone || at >= self.rows.count) return (NSInteger)at;
  [self reveal:@[self.rows[at].key]];
  return (NSInteger)[self indexOfKey:self.rows[at].key];
}

- (void)showRow:(NSUInteger)at {
  [self.tableView scrollRowToVisible:[self tableRowOf:at]];
}

- (NSPoint)pointOfRow:(NSUInteger)at {
  [self showRow:at];
  NSRect rect = [self.tableView rectOfRow:[self tableRowOf:at]];
  return [self.tableView convertPoint:NSMakePoint(NSMidX(rect), NSMidY(rect)) toView:nil];
}

- (void)scrollToEnd {
  if (self.shown.count) [self.tableView scrollRowToVisible:(NSInteger)self.shown.count - 1];
}

@end
