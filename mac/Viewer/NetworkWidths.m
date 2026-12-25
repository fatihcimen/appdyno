// A request list's columns by its width and by a person's choice. A column shown, hidden or set moves every cell after
// it, in each row the table holds: with thousands of requests a list whose every column was squeezed as a card opened
// beside it held the main thread for what a person sees as a hitch. So only the path's width follows the list's, and a
// narrow list lets go of its wide columns before it is made narrow.
#import "NetworkWidths.h"
#import "Choices.h"
#import "NetworkColumns.h"
#import "Words.h"

/// The list's width from which it has room for every column, at the pane's own text size.
static const double kWide = 900;
/// What is kept of a person's choice; and how a column shows where they made one: never, in a wide list, or in any.
static NSString *const kShown = @"shown", *const kOrder = @"order", *const kWidths = @"widths", *const kSort = @"sort", *const kUp = @"up";
static NSString *const kNever = @"never", *const kInWide = @"wide", *const kAlways = @"always";

@implementation MVNetworkWidths {
  __weak NSTableView *_table;
  /// The text size the columns stand at.
  CGFloat _scale;
  /// What is set here is no choice of a person's.
  BOOL _setting;
  NSMutableDictionary<NSString *, NSString *> *_shown;
  /// The widths a person set, at the pane's own text size.
  NSMutableDictionary<NSString *, NSNumber *> *_wide;
}

- (instancetype)initWithTable:(NSTableView *)table {
  if ((self = [super init])) {
    _table = table;
    _scale = MVPaneTextScale();
    _shown = [NSMutableDictionary dictionary];
    _wide = [NSMutableDictionary dictionary];
    _menu = [[NSMenu alloc] initWithTitle:MVWord(@"Columns")];
    _menu.delegate = self;
    table.headerView.menu = _menu;
    [self show];
  }
  return self;
}

static NSString *firstHow(NSString *key) {
  MVNetworkColumnShow show = MVNetworkColumnShows(key);
  return show == MVNetworkColumnAsked ? kNever : show == MVNetworkColumnWide ? kInWide
                                                                             : kAlways;
}

/// Whether a column stands in a list that narrow.
- (BOOL)shows:(NSString *)key narrow:(BOOL)narrow {
  NSString *how = _shown[key] ?: firstHow(key);
  if ([key isEqual:@"host"] && _grouped) return NO;
  return [how isEqual:kAlways] || (!narrow && [how isEqual:kInWide]);
}

- (BOOL)shows:(NSString *)key {
  return ![_table tableColumnWithIdentifier:key].hidden;
}

/// Each column shown or gone as the list has room and a person chose; none told that stands so already.
- (void)show {
  BOOL was = _setting;
  _setting = YES;
  for (NSTableColumn *column in _table.tableColumns) {
    BOOL hidden = ![self shows:column.identifier narrow:_narrow];
    if (column.hidden != hidden) column.hidden = hidden;
  }
  _setting = was;
}

/// The path takes what the others leave, or gives it.
- (void)fill {
  BOOL was = _setting;
  _setting = YES;
  [_table sizeToFit];
  _setting = was;
}

- (void)setGrouped:(BOOL)grouped {
  if (grouped == _grouped) return;
  _grouped = grouped;
  [self show];
  [self fill];
}

static BOOL narrowAt(double wide) {
  return wide > 0 && wide < kWide * MVPaneTextScale();
}

- (BOOL)wide:(double)wide set:(void (^)(void))set {
  BOOL narrow = narrowAt(wide), turns = narrow != _narrow;
  _narrow = narrow;
  // fewer columns first where the list turns narrow, and more once it is wide: the path never passes under its least
  if (turns && narrow) [self show];
  set();
  if (turns && !narrow) [self show];
  if (turns) [self fill];
  return turns;
}

- (void)takeTextSizeAt:(double)wide rowHeight:(CGFloat)rowHeight {
  double grown = MVPaneTextScale() / _scale;
  _scale = MVPaneTextScale();
  NSMutableIndexSet *chosen = [_table.selectedRowIndexes mutableCopy];
  NSInteger last = _table.selectedRow;
  // the rows let go first, as no cell then moves with the columns; and with them which were chosen
  [_table reloadData];
  _setting = YES;
  _narrow = narrowAt(wide);
  [self show];
  MVNetworkSizeColumns(_table, grown);
  _table.rowHeight = rowHeight;
  // the last of them last, as the one a card shows
  if (last >= 0) {
    [chosen removeIndex:(NSUInteger)last];
    [_table selectRowIndexes:chosen byExtendingSelection:NO];
    [_table selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)last] byExtendingSelection:YES];
  }
  [self fill];
  _setting = NO;
}

- (double)least {
  // and what the table keeps before the first of them
  double wide = _table.intercellSpacing.width;
  for (NSTableColumn *column in _table.tableColumns)
    if ([self shows:column.identifier narrow:YES]) wide += column.minWidth + _table.intercellSpacing.width;
  return wide;
}

- (void)moved {
  if (!_setting && self.onChoose) self.onChoose();
}

- (void)resized:(NSTableColumn *)column {
  if (_setting || column.hidden || [column.identifier isEqual:@"path"]) return;
  _wide[column.identifier] = @(column.width / _scale);
  [self fill];
  if (self.onChoose) self.onChoose();
}

/// Turned on in a wide list, a column is as it was at first where it showed there, and in a narrow one it stands in any.
- (void)turn:(NSString *)key {
  NSString *how = [self shows:key] ? kNever : _narrow ? kAlways
                                                      : kInWide;
  // a column that stands in a narrow list at first is asked back for both
  if ([how isEqual:kInWide] && [firstHow(key) isEqual:kAlways]) how = kAlways;
  _shown[key] = [how isEqual:firstHow(key)] ? nil : how;
  [self show];
  [self fill];
  if (self.onChoose) self.onChoose();
}

- (NSDictionary<NSString *, id> *)chosen {
  NSSortDescriptor *by = _table.sortDescriptors.firstObject;
  return @{kShown: [_shown copy],
           kOrder: [_table.tableColumns valueForKey:@"identifier"],
           kWidths: [_wide copy],
           kSort: by.key ?: @"at",
           kUp: @(by ? by.ascending : YES)};
}

static id of(NSDictionary *kept, NSString *key, Class kind) {
  return [kept[key] isKindOfClass:kind] ? kept[key] : nil;
}

/// Set at once: a column moved by the table slides to its place, and what is set after it slides with it.
- (void)setChosen:(NSDictionary<NSString *, id> *)chosen {
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = 0;
  [self take:chosen];
  [NSAnimationContext endGrouping];
}

/// As it was kept, each part of it read only where it is what this version keeps.
- (void)take:(NSDictionary<NSString *, id> *)chosen {
  _setting = YES;
  NSDictionary *shown = of(chosen, kShown, NSDictionary.class), *widths = of(chosen, kWidths, NSDictionary.class);
  NSArray *order = of(chosen, kOrder, NSArray.class);
  [_shown removeAllObjects];
  [_wide removeAllObjects];
  for (NSString *key in MVNetworkColumnKeys()) {
    if ([@[kNever, kInWide, kAlways] containsObject:shown[key]] && !MVNetworkColumnStays(key)) _shown[key] = shown[key];
    if ([widths[key] isKindOfClass:NSNumber.class]) _wide[key] = widths[key];
    NSTableColumn *column = [_table tableColumnWithIdentifier:key];
    column.width = MIN(MAX((_wide[key].doubleValue ?: MVNetworkColumnStart(key)) * _scale, column.minWidth), column.maxWidth);
  }
  // the mark leads whatever was kept, and a column this version has and that one had not keeps its place
  NSInteger to = 1;
  for (NSString *key in order.count ? order : MVNetworkColumnKeys()) {
    NSInteger from = [key isKindOfClass:NSString.class] ? [_table columnWithIdentifier:key] : -1;
    if (from < 1) continue;
    if (from != to) [_table moveColumn:from toColumn:to];
    to++;
  }
  NSString *sort = of(chosen, kSort, NSString.class);
  if (sort && [MVNetworkColumnKeys() containsObject:sort]) _table.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:sort ascending:[of(chosen, kUp, NSNumber.class) ?: @YES boolValue]]];
  [self show];
  [self fill];
  _setting = NO;
}

- (void)menuNeedsUpdate:(NSMenu *)menu {
  [menu removeAllItems];
  for (NSTableColumn *column in _table.tableColumns) {
    NSString *key = column.identifier;
    if (MVNetworkColumnStays(key)) continue;
    NSMenuItem *item = [menu addItemWithTitle:column.title action:@selector(turned:) keyEquivalent:@""];
    item.target = self;
    item.identifier = key;
    item.state = [self shows:key] ? NSControlStateValueOn : NSControlStateValueOff;
    // the rows of the hosts say it
    if ([key isEqual:@"host"] && _grouped) item.action = NULL;
  }
  [menu addItem:NSMenuItem.separatorItem];
  [menu addItemWithTitle:MVWord(@"Restore Default Columns") action:@selector(restore:) keyEquivalent:@""].target = self;
}

- (void)turned:(NSMenuItem *)item {
  [self turn:item.identifier];
}

- (void)restore:(id)sender {
  NSMutableDictionary *first = [self.chosen mutableCopy];
  // the order of its rows is no part of how its columns stand
  [first removeObjectsForKeys:@[kShown, kOrder, kWidths]];
  self.chosen = first;
  if (self.onChoose) self.onChoose();
}

@end
