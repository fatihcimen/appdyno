// A tree a person opens and closes, as a Finder list does. Rows of one height, so that thousands cost what show; each
// row kept by its key, so that rows told again leave open what a person opened and chosen what they chose; and a filter
// that shows what holds its words under the rows they stand in.
#import "Outline.h"

static const CGFloat kRowHigh = 22, kIndent = 12, kSymbol = 16, kFont = 12;
/// The deepest a row steps in: a big app's views go thirty deep, which would leave a row no room for its words.
static const NSInteger kDeepest = 8;

@implementation MVOutlineRow
+ (instancetype)rowKeyed:(NSString *)key title:(NSString *)title detail:(nullable NSString *)detail symbol:(nullable NSString *)symbol {
  MVOutlineRow *row = [self new];
  row.key = key;
  row.title = title;
  row.detail = detail;
  row.symbol = symbol;
  return row;
}
@end

/// Past the deepest a row steps in, it and its triangle stand where that one does.
@interface MVOutlineView : NSOutlineView
/// How many times its rows were all read again: a row told in, let go or drawn again reads none.
@property(nonatomic) NSUInteger reloads;
@end

@implementation MVOutlineView
- (void)reloadData {
  self.reloads++;
  [super reloadData];
}

- (CGFloat)pastDeepest:(NSInteger)row {
  return MAX(0, [self levelForRow:row] - kDeepest) * self.indentationPerLevel;
}

- (NSRect)frameOfCellAtColumn:(NSInteger)column row:(NSInteger)row {
  NSRect frame = [super frameOfCellAtColumn:column row:row];
  CGFloat past = [self pastDeepest:row];
  frame.origin.x -= past;
  frame.size.width += past;
  return frame;
}

- (NSRect)frameOfOutlineCellAtRow:(NSInteger)row {
  NSRect frame = [super frameOfOutlineCellAtRow:row];
  if (!NSIsEmptyRect(frame)) frame.origin.x -= [self pastDeepest:row];
  return frame;
}
@end

/// Its symbol, its name, and quieter after it what it holds: the detail is told how the row is drawn, as the name is.
@interface MVOutlineCell : NSTableCellView
@property(nonatomic) NSTextField *detail;
@end

@implementation MVOutlineCell
- (void)setBackgroundStyle:(NSBackgroundStyle)style {
  [super setBackgroundStyle:style];
  self.detail.cell.backgroundStyle = style;
}
@end

static NSTextField *lineField(NSColor *color) {
  NSTextField *field = [NSTextField labelWithString:@""];
  field.font = [NSFont systemFontOfSize:kFont];
  field.textColor = color;
  field.lineBreakMode = NSLineBreakByTruncatingTail;
  field.translatesAutoresizingMaskIntoConstraints = NO;
  return field;
}

static MVOutlineCell *newCell(void) {
  MVOutlineCell *cell = [MVOutlineCell new];
  cell.identifier = @"outlineRow";
  NSImageView *mark = [NSImageView new];
  mark.translatesAutoresizingMaskIntoConstraints = NO;
  mark.symbolConfiguration = [NSImageSymbolConfiguration configurationWithPointSize:kFont weight:NSFontWeightRegular];
  NSTextField *title = lineField(NSColor.labelColor), *detail = lineField(NSColor.secondaryLabelColor);
  for (NSView *view in @[mark, title, detail]) [cell addSubview:view];
  cell.imageView = mark;
  cell.textField = title;
  cell.detail = detail;
  // the name keeps its room before what is said after it
  [title setContentCompressionResistancePriority:NSLayoutPriorityDefaultHigh forOrientation:NSLayoutConstraintOrientationHorizontal];
  [detail setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  [NSLayoutConstraint activateConstraints:@[
    [mark.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor],
    [mark.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    [mark.widthAnchor constraintEqualToConstant:kSymbol],
    [title.leadingAnchor constraintEqualToAnchor:mark.trailingAnchor
                                        constant:4],
    [title.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    [detail.leadingAnchor constraintEqualToAnchor:title.trailingAnchor
                                         constant:6],
    [detail.firstBaselineAnchor constraintEqualToAnchor:title.firstBaselineAnchor],
    [detail.trailingAnchor constraintLessThanOrEqualToAnchor:cell.trailingAnchor],
  ]];
  return cell;
}

/// A row that holds `words` whole, with all under it; else one with only those of its rows that hold them, or stand over
/// one that does; nil where none does and it does not.
static MVOutlineRow *_Nullable holding(MVOutlineRow *row, NSString *words) {
  if ([row.title localizedStandardContainsString:words] || [row.detail localizedStandardContainsString:words]) return row;
  NSMutableArray<MVOutlineRow *> *kept = [NSMutableArray array];
  for (MVOutlineRow *child in row.children ?: @[]) {
    MVOutlineRow *found = holding(child, words);
    if (found) [kept addObject:found];
  }
  if (!kept.count) return nil;
  MVOutlineRow *shown = [MVOutlineRow rowKeyed:row.key title:row.title detail:row.detail symbol:row.symbol];
  shown.help = row.help;
  shown.tint = row.tint;
  shown.children = row.children ? kept : nil;
  return shown;
}

/// Whether a row and all it holds stand open, a row that holds none being so; each that is, in `whole`.
static BOOL allOpen(MVOutlineRow *row, NSSet<NSString *> *open, NSMutableSet<NSString *> *whole) {
  if (!row.children) return YES;
  BOOL all = [open containsObject:row.key];
  for (MVOutlineRow *child in row.children) all = allOpen(child, open, whole) && all;
  if (all) [whole addObject:row.key];
  return all;
}

@implementation MVOutline {
  MVOutlineView *_outline;
  /// The rows on its lines: all of them, or what the filter keeps.
  NSArray<MVOutlineRow *> *_shownRows;
  /// Each row shown by its key, and the row it stands under.
  NSMutableDictionary<NSString *, MVOutlineRow *> *_byKey, *_over;
  NSMutableSet<NSString *> *_open;
  NSString *_chosenKey;
  /// Rows being told or opened again by the outline itself: no person's opening, closing or choice.
  BOOL _telling;
}

@synthesize rows = _rows;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _rows = _shownRows = @[];
    _byKey = [NSMutableDictionary dictionary];
    _over = [NSMutableDictionary dictionary];
    _open = [NSMutableSet set];
    _outline = [MVOutlineView new];
    _outline.style = NSTableViewStyleInset;
    _outline.headerView = nil;
    _outline.backgroundColor = NSColor.clearColor;
    _outline.rowSizeStyle = NSTableViewRowSizeStyleCustom;
    _outline.rowHeight = kRowHigh;
    _outline.usesAutomaticRowHeights = NO;
    _outline.indentationPerLevel = kIndent;
    NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:@"row"];
    [_outline addTableColumn:column];
    _outline.outlineTableColumn = column;
    _outline.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
    _outline.dataSource = self;
    _outline.delegate = self;
    self.documentView = _outline;
    self.hasVerticalScroller = YES;
    self.autohidesScrollers = YES;
    self.drawsBackground = NO;
  }
  return self;
}

- (NSOutlineView *)outlineView {
  return _outline;
}

- (CGFloat)rowHeight {
  return _outline.rowHeight;
}

- (void)setRowHeight:(CGFloat)rowHeight {
  _outline.rowHeight = rowHeight;
}

- (void)setAccessibilityLabel:(nullable NSString *)label {
  _outline.accessibilityLabel = label;
}

- (nullable NSString *)accessibilityLabel {
  return _outline.accessibilityLabel;
}

- (void)setRows:(NSArray<MVOutlineRow *> *)rows {
  _rows = [rows copy];
  [self tell];
}

- (void)setFilter:(nullable NSString *)filter {
  if (filter.length == _filter.length && (!filter.length || [filter isEqual:_filter])) return;
  _filter = [filter copy];
  [self tell];
}

/// The rows on its lines again: the filter's, all open, or all, open as a person left them; the one chosen chosen again.
- (void)tell {
  NSMutableArray<MVOutlineRow *> *shown = [NSMutableArray array];
  if (_filter.length)
    for (MVOutlineRow *row in _rows) {
      MVOutlineRow *found = holding(row, _filter);
      if (found) [shown addObject:found];
    }
  _shownRows = _filter.length ? shown : _rows;
  [_byKey removeAllObjects];
  [_over removeAllObjects];
  [self index:_shownRows under:nil];
  _telling = YES;
  [_outline reloadData];
  if (_filter.length) [_outline expandItem:nil expandChildren:YES];
  else [self openAgain:_shownRows];
  [self chooseAgain];
  _telling = NO;
}

/// What a person left open among `rows`, opened again.
- (void)openAgain:(NSArray<MVOutlineRow *> *)rows {
  NSMutableSet<NSString *> *whole = [NSMutableSet set];
  for (MVOutlineRow *row in rows) allOpen(row, _open, whole);
  [self openAgain:rows whole:whole];
}

/// The row a person chose chosen again where it stands on the lines; none where it does not.
- (void)chooseAgain {
  MVOutlineRow *chosen = _byKey[_chosenKey ?: @""];
  NSInteger at = chosen ? [_outline rowForItem:chosen] : -1;
  if (at == _outline.selectedRow) return;
  if (at >= 0) [_outline selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)at] byExtendingSelection:NO];
  else [_outline deselectAll:nil];
}

- (void)index:(NSArray<MVOutlineRow *> *)rows under:(nullable MVOutlineRow *)parent {
  for (MVOutlineRow *row in rows) {
    _byKey[row.key] = row;
    if (parent) _over[row.key] = parent;
    if (row.children.count) [self index:row.children under:row];
  }
}

/// Opens again what a person left open: a row whose rows are all open at once, as ⌥ opens it, where opening its rows one
/// by one held a view tree's 1,000 open rows past 100 ms; else the row, then each of its own that is open.
- (void)openAgain:(NSArray<MVOutlineRow *> *)rows whole:(NSSet<NSString *> *)whole {
  for (MVOutlineRow *row in rows) {
    if (!row.children || ![_open containsObject:row.key]) continue;
    if ([whole containsObject:row.key]) {
      [_outline expandItem:row expandChildren:YES];
      continue;
    }
    [_outline expandItem:row];
    [self openAgain:row.children whole:whole];
  }
}

- (nullable MVOutlineRow *)selected {
  NSInteger at = _outline.selectedRow;
  return at >= 0 ? [_outline itemAtRow:at] : nil;
}

- (void)selectKey:(nullable NSString *)key {
  MVOutlineRow *row = key ? _byKey[key] : nil;
  _chosenKey = row ? key : nil;
  _telling = YES;
  // the rows over it open first, as a person would have opened them, and stay open
  NSMutableArray<MVOutlineRow *> *over = [NSMutableArray array];
  for (MVOutlineRow *up = _over[key ?: @""]; up; up = _over[up.key]) [over insertObject:up atIndex:0];
  for (MVOutlineRow *up in over) {
    [_outline expandItem:up];
    if (!_filter.length) [_open addObject:up.key];
  }
  NSInteger at = row ? [_outline rowForItem:row] : -1;
  if (at >= 0) {
    [_outline selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)at] byExtendingSelection:NO];
    [_outline scrollRowToVisible:at];
  } else [_outline deselectAll:nil];
  _telling = NO;
}

- (NSSet<NSString *> *)expanded {
  return [_open copy];
}

- (void)setExpanded:(NSSet<NSString *> *)expanded {
  _open = [expanded mutableCopy];
  // closed by the outline itself, as the keys it is told say: no person's closing
  _telling = YES;
  [_outline collapseItem:nil collapseChildren:YES];
  _telling = NO;
  [self tell];
}

- (NSUInteger)shown {
  return (NSUInteger)_outline.numberOfRows;
}

- (NSArray<MVOutlineRow *> *)shownRows {
  NSMutableArray<MVOutlineRow *> *rows = [NSMutableArray arrayWithCapacity:(NSUInteger)_outline.numberOfRows];
  for (NSInteger i = 0; i < _outline.numberOfRows; i++) [rows addObject:[_outline itemAtRow:i]];
  return rows;
}

#pragma mark - one row at a time

/// The rows under `parent` as they are told, or the top ones; and those set.
- (NSArray<MVOutlineRow *> *)under:(nullable MVOutlineRow *)parent {
  return parent ? parent.children ?: @[] : _rows;
}
- (void)setUnder:(nullable MVOutlineRow *)parent rows:(NSArray<MVOutlineRow *> *)rows {
  if (parent) parent.children = rows;
  else _rows = [rows copy];
  if (!parent && !_filter.length) _shownRows = _rows;
}

/// The row told by `key`, and the row it stands under, as the rows hold them: with no filter, as the lines index them;
/// under one, sought in the rows, as the lines hold copies, or not the row at all.
- (nullable MVOutlineRow *)told:(NSString *)key in:(NSArray<MVOutlineRow *> *)rows over:(MVOutlineRow *_Nullable *_Nullable)over {
  if (!_filter.length && rows == _rows) {
    if (over) *over = _over[key];
    return _byKey[key];
  }
  for (MVOutlineRow *row in rows) {
    if ([row.key isEqual:key]) return row;
    MVOutlineRow *found = row.children ? [self told:key in:row.children over:over] : nil;
    if (found && over && !*over) *over = row;
    if (found) return found;
  }
  return nil;
}

- (void)insertRows:(NSArray<MVOutlineRow *> *)rows atIndexes:(NSIndexSet *)indexes under:(nullable NSString *)parentKey {
  MVOutlineRow *parent = parentKey ? [self told:parentKey in:_rows over:NULL] : nil;
  if (parentKey && !parent) return;
  BOOL held = !parent || parent.children;
  NSMutableArray<MVOutlineRow *> *now = [[self under:parent] mutableCopy];
  [now insertObjects:rows atIndexes:indexes];
  [self setUnder:parent rows:now];
  // a new row shows under a filter where it or a row over it holds its words: the rows told again, as `rows` tells them
  if (_filter.length) return [self tell];
  [self index:rows under:parent];
  _telling = YES;
  if (held) [_outline insertItemsAtIndexes:indexes inParent:parent withAnimation:NSTableViewAnimationEffectNone];
  // one that held none has a triangle now
  else [_outline reloadItem:parent reloadChildren:YES];
  [self openAgain:rows];
  [self chooseAgain];
  _telling = NO;
}

/// A row let go: its key and those under it neither open nor chosen, nor indexed.
- (void)forget:(MVOutlineRow *)row {
  [_byKey removeObjectForKey:row.key];
  [_over removeObjectForKey:row.key];
  [_open removeObject:row.key];
  if ([_chosenKey isEqual:row.key]) _chosenKey = nil;
  for (MVOutlineRow *child in row.children ?: @[]) [self forget:child];
}

- (void)removeRowsKeyed:(NSArray<NSString *> *)keys {
  NSSet<NSString *> *going = [NSSet setWithArray:keys];
  // each row's own that go, by the row they stand under, NSNull for the top: one under another that goes goes with it
  NSMapTable<id, NSMutableIndexSet *> *from = [NSMapTable strongToStrongObjectsMapTable];
  for (NSString *key in going) {
    MVOutlineRow *over = nil, *row = [self told:key in:_rows over:&over];
    BOOL within = NO;
    for (MVOutlineRow *up = over, *next = nil; up && !(within = [going containsObject:up.key]); up = next, next = nil) [self told:up.key in:_rows over:&next];
    if (!row || within) continue;
    id parent = over ?: NSNull.null;
    NSMutableIndexSet *at = [from objectForKey:parent] ?: [NSMutableIndexSet indexSet];
    [at addIndex:[[self under:over] indexOfObjectIdenticalTo:row]];
    [from setObject:at forKey:parent];
  }
  _telling = YES;
  for (id parent in from) {
    MVOutlineRow *over = parent == NSNull.null ? nil : parent;
    NSIndexSet *at = [from objectForKey:parent];
    NSMutableArray<MVOutlineRow *> *now = [[self under:over] mutableCopy];
    for (MVOutlineRow *row in [now objectsAtIndexes:at]) [self forget:row];
    [now removeObjectsAtIndexes:at];
    [self setUnder:over rows:now];
    if (!_filter.length) [_outline removeItemsAtIndexes:at inParent:over withAnimation:NSTableViewAnimationEffectNone];
  }
  [self chooseAgain];
  _telling = NO;
  if (_filter.length) [self tell];
}

- (void)reloadRowKeyed:(NSString *)key {
  MVOutlineRow *shown = _byKey[key], *row = _filter.length ? [self told:key in:_rows over:NULL] : shown;
  if (!shown) return;
  // a filter's copy says what its row says now
  if (row && row != shown)
    for (NSString *part in @[@"title", @"detail", @"help", @"symbol", @"tint"]) [shown setValue:[row valueForKey:part] forKey:part];
  [_outline reloadItem:shown];
}

#pragma mark - its rows

- (NSInteger)outlineView:(NSOutlineView *)outlineView numberOfChildrenOfItem:(nullable MVOutlineRow *)item {
  return (NSInteger)(item ? item.children : _shownRows).count;
}

- (id)outlineView:(NSOutlineView *)outlineView child:(NSInteger)index ofItem:(nullable MVOutlineRow *)item {
  return (item ? item.children : _shownRows)[(NSUInteger)index];
}

- (BOOL)outlineView:(NSOutlineView *)outlineView isItemExpandable:(MVOutlineRow *)item {
  return item.children != nil;
}

- (NSView *)outlineView:(NSOutlineView *)outlineView viewForTableColumn:(nullable NSTableColumn *)column item:(MVOutlineRow *)item {
  if (self.viewFor) return self.viewFor(item);
  MVOutlineCell *cell = [outlineView makeViewWithIdentifier:@"outlineRow" owner:nil] ?: newCell();
  cell.imageView.image = item.symbol ? [NSImage imageWithSystemSymbolName:item.symbol accessibilityDescription:nil] : nil;
  cell.imageView.contentTintColor = item.tint ?: NSColor.secondaryLabelColor;
  cell.textField.stringValue = item.title ?: @"";
  cell.detail.stringValue = item.detail ?: @"";
  cell.toolTip = item.help ?: (item.detail.length ? [NSString stringWithFormat:@"%@\n%@", item.title, item.detail] : item.title);
  // a screen reader hears the row whole, as its line shows it
  cell.accessibilityLabel = item.detail.length ? [NSString stringWithFormat:@"%@, %@", item.title, item.detail] : item.title;
  return cell;
}

#pragma mark - what a person does

- (void)outlineViewSelectionDidChange:(NSNotification *)note {
  if (_telling) return;
  MVOutlineRow *row = self.selected;
  _chosenKey = row.key;
  if (self.onSelect) self.onSelect(row);
}

- (void)outlineViewItemDidExpand:(NSNotification *)note {
  MVOutlineRow *row = note.userInfo[@"NSObject"];
  if (!_telling && !_filter.length && row.key) [_open addObject:row.key];
}

- (void)outlineViewItemDidCollapse:(NSNotification *)note {
  MVOutlineRow *row = note.userInfo[@"NSObject"];
  if (!_telling && !_filter.length && row.key) [_open removeObject:row.key];
}

@end
