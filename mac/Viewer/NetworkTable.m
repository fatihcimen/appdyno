// The Network window's requests: one to a row, set out in columns a person sorts by, as a Mac's own tables are, as each
// began or under a row for each host. Rows are made once and used again as the list scrolls, so that thousands scroll as
// ten do. Read again every few seconds as a capture runs, the list keeps the row chosen and where it was scrolled to, and
// follows its end where a person was there.
#import "Choices.h"
#import "Defaults.h"
#import "NetworkColumns.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// What a row has above and below its line of text: 22 pt at the pane's own size.
static const double kRowPad = 7;
/// The list's width under which a path beside all eight columns is cut, at the pane's own text size.
static const double kNarrow = 760;

static CGFloat rowHigh(void) {
  return MVLineHeight(MVPaneFont(12, NSFontWeightRegular)) + kRowPad;
}

@interface MVNetworkTable () <MVTakesTextSize>
@end

@implementation MVNetworkTable {
  MVNetworkTableView *_table;
  /// The requests told, sorted; and the rows as the table stands, a host's over its requests where grouped.
  NSArray<MVRow *> *_requests, *_shown;
  /// A request's type as its headers named it, and its host, each by its key and its address.
  NSMutableDictionary<NSString *, NSString *> *_types, *_hosts;
  /// Rows set again choose again what was chosen, which tells no one.
  BOOL _quiet;
  /// The text size the columns stand at.
  CGFloat _scale;
  /// The columns stand as a narrow list has them, and as wide as each was before.
  BOOL _narrow;
  NSDictionary<NSString *, NSNumber *> *_widths;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _requests = _shown = @[];
    _types = [NSMutableDictionary dictionary];
    _hosts = [NSMutableDictionary dictionary];
    _table = [MVNetworkTableView new];
    _table.style = NSTableViewStyleFullWidth;
    _table.rowHeight = rowHigh();
    _scale = MVPaneTextScale();
    _table.intercellSpacing = NSMakeSize(8, 0);
    _table.backgroundColor = NSColor.clearColor;
    // two chosen are compared
    _table.allowsMultipleSelection = YES;
    _table.allowsEmptySelection = YES;
    _table.allowsColumnReordering = NO;
    // a host's row scrolls with its requests: one that floated over the first of them would hide it from a click
    _table.floatsGroupRows = NO;
    _table.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
    _table.identifier = @"networkRequests";
    _table.accessibilityLabel = MVWord(@"Requests");
    MVNetworkAddColumns(_table);
    // as each began, the newest last
    _table.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:@"at" ascending:YES]];
    // a person's widths and order of sorting stand for the next window; a test's run keeps none
    if (!MVDefaultsAreATest() && !MVPlaceIsBehind()) {
      _table.autosaveName = @"networkRequests";
      _table.autosaveTableColumns = YES;
    }
    _table.dataSource = self;
    _table.delegate = self;
    _table.target = self;
    _table.doubleAction = @selector(opened:);
    __weak MVNetworkTable *weak = self;
    _table.onKey = ^(NSString *key) {
      if (weak.onKey) weak.onKey(key);
    };
    self.documentView = _table;
    self.hasVerticalScroller = YES;
    // where even the path is at its least, the columns past the window's edge are scrolled to
    self.hasHorizontalScroller = YES;
    self.autohidesScrollers = YES;
    self.drawsBackground = NO;
    MVTakeTextSizes(self);
  }
  return self;
}

/// The text size chosen again: rows as tall as a line of it, columns grown as it did, and each cell drawn in it.
- (void)takeTextSize {
  if (_narrow) [self widen];
  MVNetworkSizeColumns(_table, MVPaneTextScale() / _scale);
  _scale = MVPaneTextScale();
  _table.rowHeight = rowHigh();
  if ([self narrowAt:NSWidth(self.frame)]) {
    [self keepWidths];
    [self narrow];
  }
  [_table reloadData];
}

/// As wide as each column is, and no width saved until the list is wide again: these are the window's, not a person's.
- (void)keepWidths {
  _widths = MVNetworkColumnWidths(_table);
  _table.autosaveTableColumns = NO;
}

- (void)narrow {
  _narrow = YES;
  MVNetworkNarrowColumns(_table);
}

- (void)widen {
  _narrow = NO;
  MVNetworkWidenColumns(_table, _widths);
  if (!_table.autosaveName.length) return;
  // what was saved is read again as this is set, and the order of sorting chosen since stays
  NSArray<NSSortDescriptor *> *sorted = _table.sortDescriptors;
  _table.autosaveTableColumns = YES;
  _table.sortDescriptors = sorted;
}

- (BOOL)narrowAt:(double)wide {
  return wide > 0 && wide < kNarrow * MVPaneTextScale();
}

/// The columns as the list's width has room for them, set only as it passes from wide to narrow or back.
- (void)setFrameSize:(NSSize)size {
  BOOL narrow = _table && [self narrowAt:size.width], turns = _table && narrow != _narrow;
  // kept before the table squeezes them into the new width
  if (turns && narrow) [self keepWidths];
  [super setFrameSize:size];
  if (!turns) return;
  if (narrow) [self narrow];
  else [self widen];
  if (_shown.count) [_table reloadDataForRowIndexes:[NSIndexSet indexSetWithIndexesInRange:NSMakeRange(0, _shown.count)] columnIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)[_table columnWithIdentifier:@"at"]]];
}

- (NSArray<MVRow *> *)rows {
  return _requests;
}

- (NSArray<MVRow *> *)shown {
  return _shown;
}

- (void)setByHost:(BOOL)byHost {
  if (byHost == _byHost) return;
  _byHost = byHost;
  self.rows = _requests;
  [self showSelected];
}

/// Rows told again: sorted as the table is, those chosen still chosen, the last chosen last, where the list was scrolled
/// to kept, and its end followed where it was in sight.
- (void)setRows:(NSArray<MVRow *> *)rows {
  NSMutableArray<NSString *> *chosen = [self.selectedKeys mutableCopy];
  NSString *last = self.selected.key;
  if (last) [chosen removeObject:last];
  NSClipView *clip = self.contentView;
  BOOL atEnd = NSMaxY(clip.documentVisibleRect) >= NSHeight(_table.frame) - _table.rowHeight;
  NSArray<MVRow *> *was = _shown;
  _requests = [self sorted:rows];
  _shown = _requests;
  if (_byHost) {
    _shown = [self grouped:_requests];
    // in the order they stand, under their hosts
    _requests = [_shown objectsAtIndexes:[_shown indexesOfObjectsPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
                          return !row.header;
                        }]];
  }
  _quiet = YES;
  [self redraw:was];
  [self chooseKeys:last ? [chosen arrayByAddingObject:last] : chosen];
  _quiet = NO;
  NSSortDescriptor *by = _table.sortDescriptors.firstObject;
  if (atEnd && _shown.count && [by.key isEqual:@"at"] && by.ascending) [_table scrollRowToVisible:(NSInteger)_shown.count - 1];
}

/// The rows that went taken out and those that came put in, where the rest keep their order, and those the table holds
/// filled again: a list told every few seconds keeps its cells, which reloading it whole made anew, 100 ms a time.
- (void)redraw:(NSArray<MVRow *> *)was {
  NSArray *before = [was valueForKey:@"key"], *after = [_shown valueForKey:@"key"];
  NSSet *had = [NSSet setWithArray:before], *has = [NSSet setWithArray:after];
  NSIndexSet *gone = [before indexesOfObjectsPassingTest:^BOOL(id key, __unused NSUInteger i, __unused BOOL *stop) {
    return ![has containsObject:key];
  }];
  NSIndexSet *came = [after indexesOfObjectsPassingTest:^BOOL(id key, __unused NSUInteger i, __unused BOOL *stop) {
    return ![had containsObject:key];
  }];
  NSMutableArray *left = [before mutableCopy], *stay = [after mutableCopy];
  [left removeObjectsAtIndexes:gone];
  [stay removeObjectsAtIndexes:came];
  // another order, or keys that are not each one row's: read whole
  if (!before.count || had.count != before.count || has.count != after.count || ![left isEqual:stay]) return [_table reloadData];
  [_table beginUpdates];
  [_table removeRowsAtIndexes:gone withAnimation:NSTableViewAnimationEffectNone];
  [_table insertRowsAtIndexes:came withAnimation:NSTableViewAnimationEffectNone];
  [_table endUpdates];
  // each row held, in sight, past it or behind the rules, filled again where its request is not the one it shows, as
  // a capture begun again numbers anew; and what each offers read again, which stands on whether a capture runs as well
  NSArray<NSTableColumn *> *columns = _table.tableColumns;
  NSDictionary<NSString *, NSDictionary *> *filled = [NSDictionary dictionaryWithObjects:[was valueForKey:@"entry"] forKeys:before];
  [_table enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, NSInteger at) {
    if (at < 0 || (NSUInteger)at >= self->_shown.count) return;
    MVRow *row = self->_shown[(NSUInteger)at];
    [self label:view row:row];
    if (row.header) {
      MVNetworkGroupCell *group = view.numberOfColumns ? [view viewAtColumn:0] : nil;
      if ([group isKindOfClass:MVNetworkGroupCell.class]) [group show:row];
      return;
    }
    // what a search found of it is no part of its entry
    BOOL same = [filled[row.key] isEqual:row.entry];
    for (NSUInteger c = 0; c < columns.count && (NSInteger)c < view.numberOfColumns; c++) {
      if (same && ![columns[c].identifier isEqual:@"path"]) continue;
      MVNetworkCell *cell = [view viewAtColumn:(NSInteger)c];
      if ([cell isKindOfClass:MVNetworkCell.class]) [self fill:cell key:columns[c].identifier row:row];
    }
  }];
}

- (NSUInteger)indexOfKey:(NSString *)key {
  return [_shown indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger i, __unused BOOL *stop) {
    return [row.key isEqual:key];
  }];
}

- (NSArray<MVRow *> *)sorted:(NSArray<MVRow *> *)rows {
  NSSortDescriptor *by = _table.sortDescriptors.firstObject;
  NSString *key = by.key ?: @"at";
  BOOL up = by ? by.ascending : YES;
  // each row's value read once, not at each comparison: a HAR of thousands sorted by host parsed each address 20 times
  NSMutableArray *values = [NSMutableArray arrayWithCapacity:rows.count];
  for (MVRow *row in rows) [values addObject:MVNetworkSortValue(row, key, _types[MVNetworkTypeKey(row)])];
  NSMutableArray<NSNumber *> *order = [NSMutableArray arrayWithCapacity:rows.count];
  for (NSUInteger i = 0; i < rows.count; i++) [order addObject:@(i)];
  [order sortWithOptions:NSSortStable
         usingComparator:^NSComparisonResult(NSNumber *a, NSNumber *b) {
           id x = values[a.unsignedIntegerValue], y = values[b.unsignedIntegerValue];
           NSComparisonResult said = [x isKindOfClass:NSString.class] ? [x localizedStandardCompare:y] : [x compare:y];
           // alike, they stand as each began
           if (said == NSOrderedSame) said = [@(rows[a.unsignedIntegerValue].key.integerValue) compare:@(rows[b.unsignedIntegerValue].key.integerValue)];
           return up ? said : -said;
         }];
  NSMutableArray<MVRow *> *out = [NSMutableArray arrayWithCapacity:rows.count];
  for (NSNumber *i in order) [out addObject:rows[i.unsignedIntegerValue]];
  return out;
}

/// A request's host, read from its address once.
- (NSString *)hostOf:(MVRow *)row {
  NSString *key = MVNetworkTypeKey(row);
  return _hosts[key] ?: (_hosts[key] = MVNetworkHostOf(row));
}

/// The requests under a row for each host: the hosts by their names, against them where the list is sorted by host the
/// other way, and each host's requests as the list is sorted. What went to no host stands first, under none. A host's
/// row counts the whole capture's of it where the parent counted them, else what is listed.
- (NSArray<MVRow *> *)grouped:(NSArray<MVRow *> *)rows {
  NSMutableDictionary<NSString *, NSMutableArray<MVRow *> *> *of = [NSMutableDictionary dictionary];
  NSMutableArray<MVRow *> *out = [NSMutableArray arrayWithCapacity:rows.count + 16];
  for (MVRow *row in rows) {
    NSString *host = [self hostOf:row];
    if (!host.length) {
      [out addObject:row];
      continue;
    }
    if (!of[host]) of[host] = [NSMutableArray array];
    [of[host] addObject:row];
  }
  NSSortDescriptor *by = _table.sortDescriptors.firstObject;
  BOOL down = [by.key isEqual:@"host"] && !by.ascending;
  NSArray<NSString *> *hosts = [of.allKeys sortedArrayUsingComparator:^NSComparisonResult(NSString *a, NSString *b) {
    NSComparisonResult said = [a localizedStandardCompare:b];
    return down ? -said : said;
  }];
  for (NSString *host in hosts) {
    NSArray<NSNumber *> *counted = _hostCounts[host];
    BOOL whole = [counted isKindOfClass:NSArray.class] && counted.count == 2;
    [out addObject:MVNetworkGroupRow(host, whole ? counted[0].unsignedIntegerValue : of[host].count, whole ? counted[1].unsignedIntegerValue : MVNetworkBad(of[host]))];
    [out addObjectsFromArray:of[host]];
  }
  return out;
}

- (void)tableView:(NSTableView *)table sortDescriptorsDidChange:(NSArray<NSSortDescriptor *> *)old {
  self.rows = _requests;
  [self showSelected];
}

- (NSString *)sortKey {
  return _table.sortDescriptors.firstObject.key ?: @"at";
}

- (void)sortBy:(NSString *)key {
  _table.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:key ascending:YES]];
}

- (void)setType:(NSString *)type ofKey:(NSString *)key {
  NSUInteger at = [self indexOfKey:key];
  if (at == NSNotFound || [_types[MVNetworkTypeKey(_shown[at])] isEqual:type]) return;
  _types[MVNetworkTypeKey(_shown[at])] = type;
  [_table reloadDataForRowIndexes:[NSIndexSet indexSetWithIndex:at] columnIndexes:[NSIndexSet indexSetWithIndex:[_table columnWithIdentifier:@"type"]]];
}

- (NSInteger)numberOfRowsInTableView:(NSTableView *)table {
  return (NSInteger)_shown.count;
}

/// A cell of a column, made once and used again: its words, and for the status the mark of how it stands.
- (MVNetworkCell *)cellFor:(NSString *)key {
  return [_table makeViewWithIdentifier:key owner:self] ?: MVNetworkMakeCell(key);
}

- (BOOL)tableView:(NSTableView *)table isGroupRow:(NSInteger)at {
  return _shown[(NSUInteger)at].header;
}

- (BOOL)tableView:(NSTableView *)table shouldSelectRow:(NSInteger)at {
  return !_shown[(NSUInteger)at].header;
}

- (NSView *)tableView:(NSTableView *)table viewForTableColumn:(nullable NSTableColumn *)column row:(NSInteger)at {
  if (_shown[(NSUInteger)at].header) {
    MVNetworkGroupCell *group = [_table makeViewWithIdentifier:@"networkGroup" owner:self] ?: [MVNetworkGroupCell new];
    [group show:_shown[(NSUInteger)at]];
    return group;
  }
  MVNetworkCell *cell = [self cellFor:column.identifier];
  [self fill:cell key:column.identifier row:_shown[(NSUInteger)at]];
  return cell;
}

/// A row's cell in a column, as it stands now.
- (void)fill:(MVNetworkCell *)cell key:(NSString *)key row:(MVRow *)row {
  MVNetworkFillCell(cell, key, row, _types[MVNetworkTypeKey(row)], _narrow);
}

- (NSTableRowView *)tableView:(NSTableView *)table rowViewForRow:(NSInteger)at {
  // used again, with the cells in it, as a row scrolls out of sight or the list is read again
  NSString *kind = _shown[(NSUInteger)at].header ? @"networkGroupRow" : @"networkRow";
  NSTableRowView *view = [table makeViewWithIdentifier:kind owner:self] ?: [NSTableRowView new];
  view.identifier = kind;
  [self label:view row:_shown[(NSUInteger)at]];
  return view;
}

/// What a screen reader has of a row, and what it offers to do to it.
- (void)label:(NSTableRowView *)view row:(MVRow *)row {
  view.accessibilityLabel = row.says ?: row.title;
  if (self.rowActions && !row.header) view.accessibilityCustomActions = self.rowActions(row);
}

- (void)tableViewSelectionDidChange:(NSNotification *)note {
  if (_quiet) return;
  if (self.onSelect) self.onSelect(self.selected);
}

- (void)opened:(id)sender {
  if (self.clickedKey && self.onKey) self.onKey(@"open");
}

- (nullable MVRow *)selected {
  NSInteger at = _table.selectedRow;
  MVRow *row = at >= 0 && at < (NSInteger)_shown.count ? _shown[(NSUInteger)at] : nil;
  return row.header ? nil : row;
}

- (NSArray<NSString *> *)selectedKeys {
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  [_table.selectedRowIndexes enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    if (at < self->_shown.count && !self->_shown[at].header) [keys addObject:self->_shown[at].key];
  }];
  return keys;
}

/// Those of these keys that are listed chosen, the last added last, as the one a card shows; none where none is. Each
/// found by its key once: a person who chose all of thousands has them chosen again as the list is read again.
- (void)chooseKeys:(NSArray<NSString *> *)keys {
  NSMutableDictionary<NSString *, NSNumber *> *place = [NSMutableDictionary dictionaryWithCapacity:keys.count];
  for (NSString *key in keys) place[key] = @(NSNotFound);
  [_shown enumerateObjectsUsingBlock:^(MVRow *row, NSUInteger at, __unused BOOL *stop) {
    if (place[row.key]) place[row.key] = @(at);
  }];
  NSMutableIndexSet *rows = [NSMutableIndexSet indexSet];
  for (NSString *key in keys)
    if (place[key].unsignedIntegerValue != NSNotFound) [rows addIndex:place[key].unsignedIntegerValue];
  if (!rows.count) return [_table deselectAll:nil];
  NSUInteger lastAt = place[keys.lastObject].unsignedIntegerValue;
  if (lastAt != NSNotFound) [rows removeIndex:lastAt];
  [_table selectRowIndexes:rows byExtendingSelection:NO];
  if (lastAt != NSNotFound) [_table selectRowIndexes:[NSIndexSet indexSetWithIndex:lastAt] byExtendingSelection:YES];
}

- (void)selectKeys:(NSArray<NSString *> *)keys {
  [self chooseKeys:keys];
}

- (void)selectKey:(nullable NSString *)key {
  NSUInteger at = key ? [self indexOfKey:key] : NSNotFound;
  if (at == NSNotFound) {
    if (_table.selectedRow >= 0) [_table deselectAll:nil];
    return;
  }
  if (_table.selectedRow == (NSInteger)at) return;
  [_table selectRowIndexes:[NSIndexSet indexSetWithIndex:at] byExtendingSelection:NO];
  [_table scrollRowToVisible:(NSInteger)at];
}

- (void)showSelected {
  if (_table.selectedRow >= 0) [_table scrollRowToVisible:_table.selectedRow];
}

/// Where the request at that place in `rows` stands in the table, under the rows of hosts above it where grouped.
- (NSInteger)tableRowOf:(NSUInteger)at {
  if (!_byHost || at >= _requests.count) return (NSInteger)at;
  return (NSInteger)[self indexOfKey:_requests[at].key];
}

- (void)showRow:(NSUInteger)at {
  [_table scrollRowToVisible:[self tableRowOf:at]];
}

- (NSPoint)pointOfRow:(NSUInteger)at {
  [self showRow:at];
  NSRect rect = [_table rectOfRow:[self tableRowOf:at]];
  return [_table convertPoint:NSMakePoint(NSMidX(rect), NSMidY(rect)) toView:nil];
}

- (void)scrollToEnd {
  if (_shown.count) [_table scrollRowToVisible:(NSInteger)_shown.count - 1];
}

- (nullable NSMenu *)rowMenu {
  return _table.menu;
}

- (void)setRowMenu:(nullable NSMenu *)rowMenu {
  _table.menu = rowMenu;
}

- (nullable NSString *)clickedKey {
  NSInteger at = _table.clickedRow;
  return at >= 0 && at < (NSInteger)_shown.count && !_shown[(NSUInteger)at].header ? _shown[(NSUInteger)at].key : nil;
}

- (NSTableView *)tableView {
  return _table;
}

@end
