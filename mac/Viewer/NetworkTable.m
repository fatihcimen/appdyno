// The Network window's requests: one to a row, set out in columns a person sorts by, as a Mac's own tables are. Rows are
// made once and used again as the list scrolls, so that thousands scroll as ten do. Read again every few seconds as a
// capture runs, the list keeps the row chosen and where it was scrolled to, and follows its end where a person was there.
#import "Defaults.h"
#import "Network.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kRowHigh = 22;

/// Each column: the key it sorts by, its name, how wide it starts, may become and may grow, and whether its figures stand
/// right. The path comes first, with the mark of how the request stands, as a file's name does in a Finder list; what
/// the window gives or takes back is shared by all, and past their figures' room goes to the path and the host. A host
/// with its port and a time to the millisecond keep their room beside a request open.
static const struct {
  const char *key, *title;
  double wide, least, most;
  BOOL right;
} kColumns[] = {
    {"path", "Path", 260, 110, 10000, NO},
    {"method", "Method", 62, 46, 80, NO},
    {"status", "Status", 58, 44, 70, NO},
    {"host", "Host", 150, 100, 280, NO},
    {"type", "Type", 58, 40, 80, NO},
    {"size", "Size", 64, 44, 90, YES},
    {"ms", "Duration", 72, 52, 100, YES},
    {"at", "Time", 92, 86, 110, YES},
};

enum { kColumnCount = sizeof kColumns / sizeof kColumns[0] };

/// A status's figures, in the weight of one that failed where it is strong.
static NSFont *statusFont(BOOL strong) {
  return [NSFont monospacedDigitSystemFontOfSize:12 weight:strong ? NSFontWeightSemibold : NSFontWeightRegular];
}

/// The room the widest of a column's own words takes in the window's language: cut, "Başarısız" read "Başarı…", its opposite.
static double roomOf(NSArray<NSString *> *words, NSFont *font) {
  double widest = 0;
  for (NSString *word in words) widest = MAX(widest, ceil([word sizeWithAttributes:@{NSFontAttributeName: font}].width));
  return widest + 2;
}

static NSURL *_Nullable urlOf(MVRow *row) {
  NSString *url = [row.entry[@"url"] isKindOfClass:NSString.class] ? row.entry[@"url"] : nil;
  return url ? [NSURL URLWithString:url] : nil;
}

static NSString *hostOf(MVRow *row) {
  NSURL *url = urlOf(row);
  if (!url.host) return [row.entry[@"host"] description] ?: @"";
  return url.port ? [NSString stringWithFormat:@"%@:%@", url.host, url.port] : url.host;
}

/// Its path, which ends in its file's name, as the pane's list has it, or a count's words where it went to no address.
/// What it asks is in its address, under the pointer: after the path, a middle cut kept the query's end in sight.
static NSString *pathOf(MVRow *row) {
  NSURL *url = urlOf(row);
  if (!url.host) return row.title ?: @"";
  return url.path.length ? url.path : @"/";
}

static NSString *clockOf(NSString *at) {
  static NSISO8601DateFormatter *read;
  static NSDateFormatter *write;
  if (!read) {
    read = [NSISO8601DateFormatter new];
    read.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
    write = [NSDateFormatter new];
    write.dateFormat = @"HH:mm:ss.SSS";
  }
  NSDate *when = [at isKindOfClass:NSString.class] ? [read dateFromString:at] : nil;
  return when ? [write stringFromDate:when] : @"";
}

/// What a request's type is kept by: its key and its address, as a new capture or a HAR numbers its own from 1.
static NSString *typeKey(MVRow *row) {
  return [NSString stringWithFormat:@"%@ %@", row.key, row.entry[@"url"]];
}

/// The keys of the table view: Return opens the request chosen, Esc leaves it.
@interface MVNetworkTableView : NSTableView
@property(nonatomic, copy, nullable) void (^onKey)(NSString *key);
@end

@implementation MVNetworkTableView
- (void)keyDown:(NSEvent *)event {
  unichar c = event.charactersIgnoringModifiers.length ? [event.charactersIgnoringModifiers characterAtIndex:0] : 0;
  NSString *key = @{@13: @"open", @3: @"open", @27: @"escape", @(NSDeleteCharacter): @"delete"}[@(c)];
  if (key && self.onKey) return self.onKey(key);
  [super keyDown:event];
}

/// Every other row faintly striped over the card, which shows through: the system's stripes are a solid grey of their own.
- (void)drawBackgroundInClipRect:(NSRect)clip {
  CGFloat high = self.rowHeight + self.intercellSpacing.height;
  [MVRule(0.05) setFill];
  for (NSInteger row = (NSInteger)floor(NSMinY(clip) / high); row * high < NSMaxY(clip); row++)
    if (row % 2) NSRectFillUsingOperation(NSMakeRect(NSMinX(clip), row * high, NSWidth(clip), high), NSCompositingOperationSourceOver);
}

- (void)cancelOperation:(id)sender {
  if (self.onKey) self.onKey(@"escape");
}
@end

@implementation MVNetworkTable {
  MVNetworkTableView *_table;
  NSArray<MVRow *> *_shown;
  NSMutableDictionary<NSString *, NSString *> *_types;
  /// Rows set again choose again what was chosen, which tells no one.
  BOOL _quiet;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _shown = @[];
    _types = [NSMutableDictionary dictionary];
    _table = [MVNetworkTableView new];
    _table.style = NSTableViewStyleFullWidth;
    _table.rowHeight = kRowHigh;
    _table.intercellSpacing = NSMakeSize(8, 0);
    _table.backgroundColor = NSColor.clearColor;
    // two chosen are compared
    _table.allowsMultipleSelection = YES;
    _table.allowsEmptySelection = YES;
    _table.allowsColumnReordering = NO;
    _table.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
    _table.identifier = @"networkRequests";
    _table.accessibilityLabel = MVWord(@"Requests");
    for (NSUInteger i = 0; i < kColumnCount; i++) {
      NSString *key = @(kColumns[i].key);
      NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:key];
      column.title = MVWord(@(kColumns[i].title));
      // a status's and a kind's words whole at the least the window gives them, which a width a person saved is held to
      double least = MAX(kColumns[i].least, [key isEqual:@"status"] ? roomOf(@[@"000", @"…", MVWord(@"Failed")], statusFont(YES)) : [key isEqual:@"type"] ? roomOf(MVNetworkTypeWords(), [NSFont systemFontOfSize:12])
                                                                                                                                                          : 0);
      column.minWidth = least;
      column.maxWidth = MAX(kColumns[i].most, least);
      column.width = MAX(kColumns[i].wide, least);
      column.resizingMask = NSTableColumnAutoresizingMask | NSTableColumnUserResizingMask;
      column.sortDescriptorPrototype = [NSSortDescriptor sortDescriptorWithKey:key ascending:![@[@"size", @"ms"] containsObject:key]];
      if (kColumns[i].right) column.headerCell.alignment = NSTextAlignmentRight;
      [_table addTableColumn:column];
    }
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
  }
  return self;
}

- (NSArray<MVRow *> *)rows {
  return _shown;
}

/// Rows told again: sorted as the table is, those chosen still chosen, the last chosen last, where the list was scrolled
/// to kept, and its end followed where it was in sight.
- (void)setRows:(NSArray<MVRow *> *)rows {
  NSMutableArray<NSString *> *chosen = [self.selectedKeys mutableCopy];
  NSString *last = self.selected.key;
  if (last) [chosen removeObject:last];
  NSClipView *clip = self.contentView;
  BOOL atEnd = NSMaxY(clip.documentVisibleRect) >= NSHeight(_table.frame) - kRowHigh;
  NSArray<MVRow *> *was = _shown;
  _shown = [self sorted:rows];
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
    if ([filled[row.key] isEqual:row.entry]) return;
    for (NSUInteger c = 0; c < columns.count && (NSInteger)c < view.numberOfColumns; c++) {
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

/// What a row sorts by in a column: its figures as numbers, its words as words.
- (id)valueOf:(MVRow *)row key:(NSString *)key {
  NSDictionary *e = row.entry;
  if ([key isEqual:@"status"]) return @([e[@"status"] integerValue]);
  if ([key isEqual:@"method"]) return row.method ?: @"";
  if ([key isEqual:@"host"]) return hostOf(row);
  if ([key isEqual:@"path"]) return pathOf(row);
  if ([key isEqual:@"type"]) return MVNetworkTypeOf(e, _types[typeKey(row)], NULL);
  if ([key isEqual:@"size"]) return @([e[@"bytes"] doubleValue]);
  if ([key isEqual:@"ms"]) return @([e[@"ms"] doubleValue]);
  return @(row.key.integerValue);
}

- (NSArray<MVRow *> *)sorted:(NSArray<MVRow *> *)rows {
  NSSortDescriptor *by = _table.sortDescriptors.firstObject;
  NSString *key = by.key ?: @"at";
  BOOL up = by ? by.ascending : YES;
  // each row's value read once, not at each comparison: a HAR of thousands sorted by host parsed each address 20 times
  NSMutableArray *values = [NSMutableArray arrayWithCapacity:rows.count];
  for (MVRow *row in rows) [values addObject:[self valueOf:row key:key]];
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

- (void)tableView:(NSTableView *)table sortDescriptorsDidChange:(NSArray<NSSortDescriptor *> *)old {
  self.rows = _shown;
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
  if (at == NSNotFound || [_types[typeKey(_shown[at])] isEqual:type]) return;
  _types[typeKey(_shown[at])] = type;
  [_table reloadDataForRowIndexes:[NSIndexSet indexSetWithIndex:at] columnIndexes:[NSIndexSet indexSetWithIndex:[_table columnWithIdentifier:@"type"]]];
}

- (NSInteger)numberOfRowsInTableView:(NSTableView *)table {
  return (NSInteger)_shown.count;
}

/// A cell of a column, made once and used again: its words, and for the status the mark of how it stands.
- (MVNetworkCell *)cellFor:(NSString *)key {
  MVNetworkCell *cell = [_table makeViewWithIdentifier:key owner:self];
  if (cell) return cell;
  // an address and a figure are what was sent, never words of the window's own
  BOOL figures = [@[@"status", @"size", @"ms", @"at"] containsObject:key];
  NSFont *font = figures ? [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightRegular] : [NSFont systemFontOfSize:12];
  NSLineBreakMode cut = [key isEqual:@"path"] || [key isEqual:@"host"] ? NSLineBreakByTruncatingMiddle : NSLineBreakByTruncatingTail;
  NSTextAlignment alignment = [@[@"size", @"ms", @"at"] containsObject:key] ? NSTextAlignmentRight : NSTextAlignmentLeft;
  return [[MVNetworkCell alloc] initWithKey:key font:font alignment:alignment cut:cut marked:[key isEqual:@"path"]];
}

- (NSView *)tableView:(NSTableView *)table viewForTableColumn:(NSTableColumn *)column row:(NSInteger)at {
  MVNetworkCell *cell = [self cellFor:column.identifier];
  [self fill:cell key:column.identifier row:_shown[(NSUInteger)at]];
  return cell;
}

/// A row's cell in a column, as it stands now.
- (void)fill:(MVNetworkCell *)cell key:(NSString *)key row:(MVRow *)row {
  NSDictionary *e = row.entry;
  NSImage *mark = nil;
  NSFont *font = cell.font;
  NSString *text = @"";
  NSColor *ink = MVInkColor();
  BOOL theirs = NO;
  if ([key isEqual:@"status"]) {
    text = row.code ?: @"";
    if (!row.code && [e[@"inFlight"] boolValue]) text = @"…";
    else if (!row.code && [e[@"error"] length]) text = MVWord(@"Failed");
    if (row.bad || row.tint) ink = row.tint ?: MVMarkRed();
  } else if ([key isEqual:@"path"]) {
    text = pathOf(row);
    mark = row.symbol ? MVSymbol(row.symbol, row.tint ?: MVQuietColor(), 11, NSFontWeightSemibold) : nil;
  } else if ([key isEqual:@"method"]) text = row.method ?: @"";
  else if ([key isEqual:@"host"]) text = hostOf(row);
  else if ([key isEqual:@"type"]) text = MVNetworkTypeOf(e, _types[typeKey(row)], &theirs);
  else if ([key isEqual:@"size"]) text = [e[@"bytes"] doubleValue] > 0 ? MVNetworkSize([e[@"bytes"] doubleValue]) : @"";
  else if ([key isEqual:@"ms"]) text = row.ends ?: @"";
  else text = clockOf(e[@"at"]);
  if (![key isEqual:@"status"] && ![key isEqual:@"path"]) ink = MVQuietColor();
  if ([key isEqual:@"status"]) font = statusFont(row.strong);
  [cell showWords:text ink:ink font:font mark:mark];
  cell.theirs = theirs;
  // all of an address that a column cuts, where the pointer rests, and all of a type its server named
  NSString *tip = [key isEqual:@"path"] || [key isEqual:@"host"] ? [e[@"url"] description] : theirs ? _types[typeKey(row)]
                                                                                                    : nil;
  if (!(tip == cell.toolTip || [tip isEqual:cell.toolTip])) cell.toolTip = tip;
}

- (NSTableRowView *)tableView:(NSTableView *)table rowViewForRow:(NSInteger)at {
  // used again, with the cells in it, as a row scrolls out of sight or the list is read again
  NSTableRowView *view = [table makeViewWithIdentifier:@"networkRow" owner:self] ?: [NSTableRowView new];
  view.identifier = @"networkRow";
  [self label:view row:_shown[(NSUInteger)at]];
  return view;
}

/// What a screen reader has of a row, and what it offers to do to it.
- (void)label:(NSTableRowView *)view row:(MVRow *)row {
  view.accessibilityLabel = row.says ?: row.title;
  if (self.rowActions) view.accessibilityCustomActions = self.rowActions(row);
}

- (void)tableViewSelectionDidChange:(NSNotification *)note {
  if (_quiet) return;
  if (self.onSelect) self.onSelect(self.selected);
}

- (void)opened:(id)sender {
  if (_table.clickedRow >= 0 && self.onKey) self.onKey(@"open");
}

- (nullable MVRow *)selected {
  NSInteger at = _table.selectedRow;
  return at >= 0 && at < (NSInteger)_shown.count ? _shown[(NSUInteger)at] : nil;
}

- (NSArray<NSString *> *)selectedKeys {
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  [_table.selectedRowIndexes enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    if (at < self->_shown.count) [keys addObject:self->_shown[at].key];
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

- (void)showRow:(NSUInteger)at {
  [_table scrollRowToVisible:(NSInteger)at];
}

- (NSPoint)pointOfRow:(NSUInteger)at {
  [self showRow:at];
  NSRect rect = [_table rectOfRow:(NSInteger)at];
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
  return at >= 0 && at < (NSInteger)_shown.count ? _shown[(NSUInteger)at].key : nil;
}

- (NSTableView *)tableView {
  return _table;
}

@end
