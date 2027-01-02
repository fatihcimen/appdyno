// A request list's columns by its width and by a person's choice. A column shown, hidden or set moves every cell after
// it, in each row the table holds: with thousands of requests a list whose every column was squeezed as a card opened
// beside it held the main thread for what a person sees as a hitch. So only the path's width follows the list's, a list
// lets go of the columns it will have no room for before it is made narrow, and the others give of their own width only
// where the path is at its least and the last of them would stand past the edge.
#import "NetworkWidths.h"
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkOwn.h"
#import "Words.h"

/// The list's width from which it has room for a column that stands in none until it is asked for, at the pane's own
/// text size.
static const double kAskedRoom = 900;
/// What stands between a mark and a status's chip.
static const double kMarkApart = 5;
/// What is kept of a person's choice; and how a column shows where they made one: never, in a list that has room for it,
/// or in any.
static NSString *const kShown = @"shown", *const kOrder = @"order", *const kWidths = @"widths", *const kSort = @"sort", *const kUp = @"up", *const kOwn = @"own";
static NSString *const kMark = @"mark", *const kPath = @"path";
static NSString *const kNever = @"never", *const kInWide = @"wide", *const kAlways = @"always";

@implementation MVNetworkWidths {
  __weak NSTableView *_table;
  /// The text size the columns stand at.
  CGFloat _scale;
  /// The list's width at the pane's own text size: without end before it has one.
  double _room;
  /// What is set here is no choice of a person's; and the list is being made wider or narrower, its columns set after.
  BOOL _setting, _widening;
  /// The room the path was last fitted to.
  double _fitted;
  NSMutableDictionary<NSString *, NSString *> *_shown;
  /// The widths a person set, at the pane's own text size.
  NSMutableDictionary<NSString *, NSNumber *> *_wide;
  MVNetworkColumnForm *_form;
}

- (instancetype)initWithTable:(NSTableView *)table {
  if ((self = [super init])) {
    _table = table;
    _scale = MVPaneTextScale();
    _room = INFINITY;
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
  double room = MVNetworkColumnRoom(key);
  return room < 0 ? kNever : room > 0 ? kInWide
                                      : kAlways;
}

/// The list's width from which it has room for a column.
static double roomFor(NSString *key) {
  double room = MVNetworkColumnRoom(key);
  return room < 0 ? kAskedRoom : room;
}

/// Whether a list with that room has a column, by a person's choice.
- (BOOL)has:(NSString *)key in:(double)room {
  NSString *how = _shown[key] ?: firstHow(key);
  if ([key isEqual:@"host"] && _grouped) return NO;
  return [how isEqual:kAlways] || ([how isEqual:kInWide] && room >= roomFor(key));
}

/// Whether it stands in the list with that room now.
- (BOOL)shows:(NSString *)key in:(double)room {
  return !([key isEqual:@"host"] && _oneHost) && [self has:key in:room];
}

- (BOOL)shows:(NSString *)key {
  return ![_table tableColumnWithIdentifier:key].hidden;
}

/// Each column shown or gone as the list has room and a person chose, and whether any was; none told that stands so
/// already.
- (BOOL)show {
  BOOL was = _setting, turned = NO;
  _setting = YES;
  for (NSTableColumn *column in _table.tableColumns) {
    BOOL hidden = ![self shows:column.identifier in:_room];
    if (column.hidden == hidden) continue;
    column.hidden = hidden;
    turned = YES;
  }
  _setting = was;
  if (turned && self.onShow) self.onShow();
  return turned;
}

/// The width of the mark's column, which leads the others in from the window's edge: a mark begins where the scope bar
/// over it does, and with none in the list the first column's words do.
- (double)leadIn:(BOOL)marked {
  double apart = _table.intercellSpacing.width;
  if (marked) return round(MVNetworkEdge - apart * 1.5 + MVNetworkMarkWide * _scale + kMarkApart);
  for (NSTableColumn *column in _table.tableColumns)
    if (!column.hidden && ![column.identifier isEqual:kMark]) return MAX(MVNetworkEdge - apart * 1.5 - MVNetworkWordsIn(column.identifier), 0);
  return 0;
}

- (void)leadIn {
  NSTableColumn *mark = [_table tableColumnWithIdentifier:kMark];
  double wide = [self leadIn:_marked];
  if (mark.width == wide) return;
  BOOL was = _setting;
  _setting = YES;
  mark.width = wide;
  _setting = was;
}

- (void)setMarked:(BOOL)marked {
  if (marked == _marked) return;
  _marked = marked;
  [self fill];
}

/// The width a column other than the path asks for: the one a person set, or the one it starts at.
- (double)asked:(NSTableColumn *)column {
  if ([column.identifier isEqual:kMark]) return column.width;
  double wide = _wide[column.identifier].doubleValue ?: MVNetworkColumnStart(column.identifier);
  return MIN(MAX(wide * _scale, column.minWidth), column.maxWidth);
}

/// Where even the path at its least leaves the others too little, each gives its part of what it has over its own least,
/// and has it again with the room: Duration, the last in a narrow list, stood past its edge at a large text.
- (void)share {
  double room = _table.enclosingScrollView.contentSize.width, needs = self.leadOut, spare = 0;
  if (room <= 0) return;
  for (NSTableColumn *column in _table.tableColumns) {
    if (column.hidden) continue;
    double asked = [column.identifier isEqual:kPath] ? column.minWidth : [self asked:column];
    needs += asked + _table.intercellSpacing.width;
    // the marks' gives none of its own
    if (![column.identifier isEqual:kMark]) spare += asked - column.minWidth;
  }
  double part = spare > 0 ? MIN(MAX(needs - room, 0) / spare, 1) : 0;
  BOOL was = _setting;
  _setting = YES;
  for (NSTableColumn *column in _table.tableColumns) {
    if (column.hidden || [@[kPath, kMark] containsObject:column.identifier]) continue;
    double asked = [self asked:column], to = part > 0 ? MAX(floor(asked - part * (asked - column.minWidth)), column.minWidth) : asked;
    if (fabs(column.width - to) >= 0.5) column.width = to;
  }
  _setting = was;
}

/// What the last column leaves of the list, so that its figures end as far in from its edge as its first words begin.
- (double)leadOut {
  return MVNetworkEdge - _table.intercellSpacing.width / 2 - MVNetworkFigureEnd;
}

/// The path takes what the others leave, or gives it. By hand, as the table's own fitting leaves nothing at its end.
- (void)fitPath {
  NSTableColumn *path = [_table tableColumnWithIdentifier:kPath];
  _fitted = _table.enclosingScrollView.contentSize.width;
  double left = _fitted - self.leadOut;
  if (_fitted <= 0) return;
  for (NSTableColumn *column in _table.tableColumns)
    if (!column.hidden) left -= _table.intercellSpacing.width + (column == path ? 0 : column.width);
  BOOL was = _setting;
  _setting = YES;
  path.width = MAX(left, path.minWidth);
  _setting = was;
}

- (void)fill {
  [self leadIn];
  [self share];
  [self fitPath];
}

/// Whether the list has the text size chosen last: one that has yet to is set whole by the pass that takes it.
- (BOOL)taken {
  return _scale == MVPaneTextScale();
}

- (void)roomed {
  if (!_widening && !_setting && self.taken && _table.enclosingScrollView.contentSize.width != _fitted) [self fill];
}

- (void)setGrouped:(BOOL)grouped {
  if (grouped == _grouped) return;
  _grouped = grouped;
  [self show];
  [self fill];
}

- (void)setOneHost:(BOOL)oneHost {
  if (oneHost == _oneHost) return;
  _oneHost = oneHost;
  [self show];
  [self fill];
}

/// By the text size the columns stand at, which the list takes in a pass of its own: another part that took the one
/// chosen first may move the list before.
- (double)roomAt:(double)wide {
  return wide > 0 ? wide / _scale : INFINITY;
}

- (void)wide:(double)wide set:(void (^)(void))set {
  double was = _room;
  _room = [self roomAt:wide];
  _widening = YES;
  // fewer columns first where the list turns narrow, and more once it is wide: the path never passes under its least
  if (_room < was) [self show];
  set();
  // a list with another text size to take is given its columns and their widths by that one, in the pass that takes it:
  // those that came before it were made to go again, and each cell drawn in a width it had for that while alone
  if (_room > was && self.taken) [self show];
  _widening = NO;
  if (self.taken) [self fill];
}

- (void)takeTextSizeAt:(double)wide rowHeight:(CGFloat)rowHeight {
  double grown = MVPaneTextScale() / _scale;
  _scale = MVPaneTextScale();
  NSMutableIndexSet *chosen = [_table.selectedRowIndexes mutableCopy];
  NSInteger last = _table.selectedRow;
  // the rows let go first, as no cell then moves with the columns; and with them which were chosen
  [_table reloadData];
  _setting = YES;
  // before a column goes, which lays the rows out: each is asked for its height then, and kept at it
  _table.rowHeight = rowHeight;
  _room = [self roomAt:wide];
  [self show];
  MVNetworkSizeColumns(_table, grown);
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
  // with the room of a mark, whether one stands in the list now, and of a host's column while the list is of one: a
  // window's least is not to move as one comes
  double wide = self.leadOut + [self leadIn:YES];
  for (NSTableColumn *column in _table.tableColumns)
    if ([self has:column.identifier in:0]) wide += ([column.identifier isEqual:kMark] ? 0 : column.minWidth) + _table.intercellSpacing.width;
  return wide;
}

- (void)moved {
  // another may be the first now, whose words begin further in or less
  if (!_setting) [self fill];
  if (!_setting && self.onChoose) self.onChoose();
}

- (void)resized:(NSTableColumn *)column {
  if (_setting || column.hidden) return;
  // its own edge moved by hand goes back: it has what the others leave
  if ([column.identifier isEqual:kPath]) return [self fitPath];
  _wide[column.identifier] = @(column.width / _scale);
  // no other gives while a person holds this one's edge
  [self fitPath];
  if (self.onChoose) self.onChoose();
}

/// Turned on in a list with room for it, a column is as it was at first where it showed there, and in a narrower one it
/// stands in any.
- (void)turn:(NSString *)key {
  NSString *how = [self shows:key] ? kNever : _room < roomFor(key) ? kAlways
                                                                   : kInWide;
  // a column that stands in a narrow list at first is asked back for both
  if ([how isEqual:kInWide] && [firstHow(key) isEqual:kAlways]) how = kAlways;
  _shown[key] = [how isEqual:firstHow(key)] ? nil : how;
  [self show];
  [self fill];
  if (self.onChoose) self.onChoose();
}

/// Those a person added, in the order they stand.
- (NSArray<NSString *> *)own {
  return [[_table.tableColumns valueForKey:@"identifier"] filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSString *key, __unused NSDictionary *bindings) { return MVNetworkOwnField(key) != nil; }]];
}

- (void)setOwn:(NSArray<NSString *> *)keys {
  BOOL was = _setting;
  _setting = YES;
  MVNetworkSetOwnColumns(_table, keys);
  // what its rows stood by may have gone
  if (![_table tableColumnWithIdentifier:_table.sortDescriptors.firstObject.key ?: @"at"]) _table.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:@"at" ascending:YES]];
  _setting = was;
  if (self.onOwn) self.onOwn(self.own);
}

- (BOOL)add:(NSString *)key {
  NSArray<NSString *> *own = self.own;
  // a header's name is the same in any case
  for (NSString *one in own)
    if ([one caseInsensitiveCompare:key] == NSOrderedSame && ([key hasPrefix:@"header:"] || [one isEqual:key])) {
      if (![self shows:one]) [self turn:one];
      return YES;
    }
  if (own.count >= MVNetworkOwnMost) return NO;
  self.own = [own arrayByAddingObject:key];
  [self fill];
  [_table scrollColumnToVisible:[_table columnWithIdentifier:key]];
  if (self.onChoose) self.onChoose();
  return YES;
}

- (void)addOwn:(id)sender {
  if (!_form) _form = [MVNetworkColumnForm new];
  __weak MVNetworkWidths *weak = self;
  NSView *names = _table.headerView;
  // at the end of the names in sight, where the new one comes
  [_form openAt:names.superview ?: names
           then:^(NSString *key) {
             [weak add:key];
           }];
}

- (void)removeOwn:(NSMenuItem *)item {
  NSString *key = item.identifier;
  _shown[key] = nil;
  _wide[key] = nil;
  self.own = [self.own filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"self != %@", key]];
  [self fill];
  if (self.onChoose) self.onChoose();
}

- (NSDictionary<NSString *, id> *)chosen {
  NSSortDescriptor *by = _table.sortDescriptors.firstObject;
  return @{kShown: [_shown copy],
           kOwn: self.own,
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
  NSMutableOrderedSet<NSString *> *own = [NSMutableOrderedSet orderedSet];
  for (NSString *key in of(chosen, kOwn, NSArray.class))
    if ([key isKindOfClass:NSString.class] && MVNetworkOwnField(key) && own.count < MVNetworkOwnMost) [own addObject:key];
  self.own = own.array;
  NSArray<NSString *> *all = [MVNetworkColumnKeys() arrayByAddingObjectsFromArray:own.array];
  for (NSString *key in all) {
    NSString *when = shown[key];
    if (when && [@[kNever, kInWide, kAlways] containsObject:when] && !MVNetworkColumnStays(key)) _shown[key] = when;
    if ([widths[key] isKindOfClass:NSNumber.class]) _wide[key] = widths[key];
    NSTableColumn *column = [_table tableColumnWithIdentifier:key];
    column.width = [self asked:column];
  }
  // the mark leads whatever was kept, and a column this version has and that one had not keeps its place
  NSInteger to = 1;
  for (NSString *key in order.count ? order : all) {
    NSInteger from = [key isKindOfClass:NSString.class] ? [_table columnWithIdentifier:key] : -1;
    if (from < 1) continue;
    if (from != to) [_table moveColumn:from toColumn:to];
    to++;
  }
  NSString *sort = of(chosen, kSort, NSString.class);
  if (sort && [all containsObject:sort]) _table.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:sort ascending:[of(chosen, kUp, NSNumber.class) ?: @YES boolValue]]];
  [self show];
  [self fill];
  _setting = NO;
}

- (void)menuNeedsUpdate:(NSMenu *)menu {
  [menu removeAllItems];
  for (NSTableColumn *column in _table.tableColumns) {
    NSString *key = column.identifier;
    if (MVNetworkColumnStays(key)) continue;
    NSMenuItem *item = [menu addItemWithTitle:MVNetworkColumnName(key) action:@selector(turned:) keyEquivalent:@""];
    item.target = self;
    item.identifier = key;
    item.state = [self shows:key] ? NSControlStateValueOn : NSControlStateValueOff;
    // the rows of the hosts say it, or what the list is narrowed by
    if ([key isEqual:@"host"] && (_grouped || _oneHost)) item.action = NULL;
  }
  [menu addItem:NSMenuItem.separatorItem];
  NSArray<NSString *> *own = self.own;
  [menu addItemWithTitle:MVWord(@"Add Column…") action:own.count < MVNetworkOwnMost ? @selector(addOwn:) : NULL keyEquivalent:@""].target = self;
  if (own.count) {
    NSMenuItem *remove = [menu addItemWithTitle:MVWord(@"Remove Column") action:NULL keyEquivalent:@""];
    remove.submenu = [[NSMenu alloc] initWithTitle:remove.title];
    for (NSString *key in own) {
      NSMenuItem *one = [remove.submenu addItemWithTitle:MVNetworkOwnName(key) action:@selector(removeOwn:) keyEquivalent:@""];
      one.target = self;
      one.identifier = key;
    }
  }
  [menu addItemWithTitle:MVWord(@"Restore Default Columns") action:@selector(restore:) keyEquivalent:@""].target = self;
}

- (void)turned:(NSMenuItem *)item {
  [self turn:item.identifier];
}

- (void)restore:(id)sender {
  NSMutableDictionary *first = [self.chosen mutableCopy];
  // the order of its rows is no part of how its columns stand
  [first removeObjectsForKeys:@[kShown, kOrder, kWidths, kOwn]];
  self.chosen = first;
  if (self.onChoose) self.onChoose();
}

@end
