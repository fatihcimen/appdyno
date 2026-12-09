// Rows of a title and a line beneath, with a symbol: the Inspector's lists and a sidebar. A row's words stand as given: an
// app's, a device's or an element's name is never put in another language, and a row's builder says the window's own.
#import "List.h"
#import "Place.h"
#import "Wait.h"
#import "Words.h"

static const double kLineHeight = 28;
static const double kHeaderHeight = 30, kChangeSeconds = 0.2, kTileSide = 26;
/// What a bar under a row's wait takes beneath its words, in a row a sidebar's height besides.
static const double kBarRoom = 14;
/// What an inset table's row keeps on each side, and the room a row's end keeps, all told.
static const double kWrapMargins = 28;
/// A tree's step in, and the deepest drawn: a big app's views go thirty deep, which would leave a row no room for words.
static const double kIndent = 12, kDeepest = 8;
/// The most a row's wait says on a line, a sidebar's width less its row's own margins and mark.
static const double kWaitWide = 240;

@class MVRow;
static NSString *identityOf(MVRow *row);

@implementation MVRow
- (NSString *)identity {
  return _identity ?: identityOf(self);
}

+ (instancetype)headerNamed:(NSString *)title {
  MVRow *row = [MVRow new];
  row.title = title;
  row.header = YES;
  return row;
}
@end

@implementation MVList {
  /// The row last chosen, by a click, a key or a message: one chosen anew is brought into view.
  NSString *_chosenKey;
  /// Each row's cell by what it shows, made once: a search typed takes rows away and brings them back, and each made anew,
  /// its tile drawn and its constraints solved, was much of the median letter's pass.
  NSCache<NSString *, NSView *> *_cells;
}

@synthesize rows = _rows;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _rows = @[];
    _table = [MVKeyTable new];
    _table.style = NSTableViewStyleInset;
    _table.rowHeight = 38;
    _table.headerView = nil;
    _table.backgroundColor = NSColor.clearColor;
    _table.intercellSpacing = NSMakeSize(0, 2);
    [_table addTableColumn:[[NSTableColumn alloc] initWithIdentifier:@"row"]];
    _table.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
    _table.dataSource = self;
    _table.delegate = self;
    self.documentView = _table;
    self.hasVerticalScroller = YES;
    self.autohidesScrollers = YES;
    self.drawsBackground = NO;
    // its rows drawn anew as a person asks for more than colour, or no longer: a row that did not change kept its dot
    [NSWorkspace.sharedWorkspace.notificationCenter addObserver:self selector:@selector(displayOptionsChanged:) name:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:nil];
  }
  return self;
}

- (void)displayOptionsChanged:(__unused NSNotification *)note {
  [_table reloadData];
}

static NSString *identityOf(MVRow *row) {
  return row.key ?: row.title;
}

/// What comes opens and what goes closes, where nothing else moved: a device arriving is a state changing. A row kept
/// whose looks changed, as a heading a search sets its fold aside on, is drawn anew.
- (BOOL)changeTo:(NSArray<MVRow *> *)rows {
  NSArray *before = [_rows valueForKey:@"identity"], *after = [rows valueForKey:@"identity"];
  NSIndexSet *gone = [before indexesOfObjectsPassingTest:^BOOL(id one, __unused NSUInteger i, __unused BOOL *stop) {
    return ![after containsObject:one];
  }];
  NSIndexSet *come = [after indexesOfObjectsPassingTest:^BOOL(id one, __unused NSUInteger i, __unused BOOL *stop) {
    return ![before containsObject:one];
  }];
  NSMutableArray *kept = [before mutableCopy], *still = [after mutableCopy];
  [kept removeObjectsAtIndexes:gone];
  [still removeObjectsAtIndexes:come];
  if (![kept isEqual:still] || (!gone.count && !come.count)) return NO;
  NSDictionary<NSString *, MVRow *> *was = [NSDictionary dictionaryWithObjects:_rows forKeys:before];
  _rows = [rows copy];
  [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
    context.duration = kChangeSeconds;
    [self->_table beginUpdates];
    [self->_table removeRowsAtIndexes:gone withAnimation:NSTableViewAnimationEffectFade];
    [self->_table insertRowsAtIndexes:come withAnimation:NSTableViewAnimationEffectFade | NSTableViewAnimationSlideDown];
    [self->_table endUpdates];
  }];
  [self redrawWhereDiffers:was];
  return YES;
}

- (void)setOnClick:(nullable void (^)(MVRow *))onClick {
  _onClick = [onClick copy];
  _table.target = self;
  _table.action = @selector(rowClicked:);
}

- (void)rowClicked:(id)sender {
  if (_table.clickedRow >= 0 && (NSUInteger)_table.clickedRow < _rows.count) self.onClick(_rows[_table.clickedRow]);
}

- (void)setOnClickChosen:(nullable void (^)(MVRow *))onClickChosen {
  _onClickChosen = [onClickChosen copy];
  _table.target = self;
  _table.action = @selector(chosenClicked:);
}

- (void)chosenClicked:(id)sender {
  NSInteger at = _table.clickedRow;
  if (at >= 0 && at == _table.chosenBefore && (NSUInteger)at < _rows.count) self.onClickChosen(_rows[at]);
}

- (void)useLines {
  _lines = YES;
  _table.style = NSTableViewStylePlain;
  _table.rowHeight = kLineHeight;
  _table.intercellSpacing = NSZeroSize;
  _table.floatsGroupRows = YES;
  _table.gridStyleMask = NSTableViewGridNone;
  _table.target = self;
  _table.action = @selector(lineClicked:);
  __weak MVList *weak = self;
  _table.onKey = ^BOOL(NSString *key) {
    MVList *list = weak;
    if (!list.onKey || (!list.selected && ![key isEqual:@"escape"])) return NO;
    list.onKey(key);
    return YES;
  };
}

- (void)showSelected {
  if (_table.selectedRow >= 0) [_table scrollRowToVisible:_table.selectedRow];
}

- (void)setRows:(NSArray<MVRow *> *)rows {
  if (_lines) return [self setLines:rows];
  if (_arrives && MVMoves() && _rows.count && [self changeTo:rows]) return;
  if ([self changeWhereDiffers:rows]) return;
  _rows = [rows copy];
  [_table reloadData];
}

/// A colour as it is drawn now: the palette makes its colours anew each time they are asked for.
static NSString *drawnColor(NSColor *_Nullable color) {
  NSColor *rgb = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return rgb ? [NSString stringWithFormat:@"%.4f %.4f %.4f %.4f", rgb.redComponent, rgb.greenComponent, rgb.blueComponent, rgb.alphaComponent] : @"";
}

/// All a row of a title and a line beneath shows: two that are alike here are drawn alike. A dot is drawn by its own mark
/// for a person who asked for more than colour, so a row kept from before that is no longer the row they see.
static NSString *looksOf(MVRow *row) {
  return [@[row.title ?: @"", row.detail ?: @"", row.help ?: @"", row.symbol ?: @"", row.picture ?: @"", drawnColor(row.tint), drawnColor(row.tile), drawnColor(row.dot), row.dotShape ?: @"", row.button ?: @"", @(row.wraps), @(row.header), @(row.waitsSince.timeIntervalSinceReferenceDate), row.waitsPart ?: @-1, @(MVWithoutColor())] componentsJoinedByString:@"\x1f"];
}

/// Each row whose looks differ from the row it was is drawn anew, and its height asked again: a line beneath that wraps
/// may now take more lines, or fewer.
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
  NSAnimationContext.currentContext.duration = _arrives && MVMoves() ? kChangeSeconds : 0;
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

- (void)selectKey:(nullable NSString *)key {
  if (!key) {
    _chosenKey = nil;
    return [_table deselectAll:nil];
  }
  NSUInteger at = [_rows indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger i, __unused BOOL *stop) {
    return !row.header && [row.key isEqual:key];
  }];
  if (at == NSNotFound) return;
  [_table selectRowIndexes:[NSIndexSet indexSetWithIndex:at] byExtendingSelection:NO];
  // one chosen by a message may stand under the fold; one chosen before is left where a person scrolled
  if (![key isEqual:_chosenKey]) [_table scrollRowToVisible:(NSInteger)at];
  _chosenKey = key;
}

- (void)setRowMenu:(nullable NSMenu *)menu {
  _table.menu = menu;
}

- (nullable NSMenu *)rowMenu {
  return _table.menu;
}

- (nullable NSString *)clickedKey {
  return _table.clickedRow >= 0 && (NSUInteger)_table.clickedRow < _rows.count ? _rows[_table.clickedRow].key : nil;
}

- (void)showRow:(NSUInteger)at {
  [_table scrollRowToVisible:(NSInteger)at];
}

- (NSPoint)pointOfRow:(NSUInteger)at {
  [self measureGuessedTo:at];
  NSRect row = [_table rectOfRow:at];
  return [_table convertPoint:NSMakePoint(NSMidX(row), NSMidY(row)) toView:nil];
}

- (void)scrollToEnd {
  if (_rows.count) [_table scrollRowToVisible:_rows.count - 1];
}

- (BOOL)choosingByKey {
  return _table.keying;
}

- (nullable MVRow *)selected {
  return _table.selectedRow >= 0 && (NSUInteger)_table.selectedRow < _rows.count ? _rows[_table.selectedRow] : nil;
}

- (NSInteger)numberOfRowsInTableView:(NSTableView *)table {
  return _rows.count;
}

- (BOOL)tableView:(NSTableView *)table isGroupRow:(NSInteger)at {
  return _lines && _rows[at].header;
}

- (BOOL)tableView:(NSTableView *)table shouldSelectRow:(NSInteger)at {
  if (_lines) return !_rows[at].header;
  return !self.onClick && (!_rows[at].header || _rows[at].key);
}

CGFloat MVWrapWidth(NSTableView *table, MVRow *row) {
  return NSWidth([table rectOfColumn:0]) - kWrapMargins - (row.tile ? 8 + kTileSide + 10 : 6 + 18 + 8);
}

- (CGFloat)tableView:(NSTableView *)table heightOfRow:(NSInteger)at {
  MVRow *row = _rows[at];
  if (_lines) return kLineHeight;
  if (row.header) return kHeaderHeight;
  if (row.waitsPart && row.waitsSince) return table.rowHeight + kBarRoom;
  if (!row.wraps || !row.detail.length) return table.rowHeight;
  return [self wrappedHeight:at lowest:MIN(table.rowHeight, kHeaderHeight)];
}

- (void)useSidebarStyle {
  _table.style = NSTableViewStyleSourceList;
  _table.rowHeight = 44;
  _arrives = YES;
  __weak MVList *weak = self;
  // the chosen row's button by Return or Space, as it stands only where the pointer is or the row is chosen
  _table.onKey = ^BOOL(NSString *key) {
    MVList *list = weak;
    MVRow *row = list.selected;
    if (![key isEqual:@"open"] || !row.button || !list.onButton) return NO;
    list.onButton(row);
    return YES;
  };
}

- (void)letRowsArrive {
  _arrives = YES;
}

- (NSTableRowView *)tableView:(NSTableView *)table rowViewForRow:(NSInteger)at {
  return _lines || table.style == NSTableViewStyleSourceList ? [MVRowView new] : nil;
}

- (void)tableViewSelectionDidChange:(NSNotification *)notification {
  if (self.onSelect && !_still) self.onSelect(self.selected);
}

- (NSView *)headerCell:(NSString *)text in:(NSTableCellView *)cell {
  NSTextField *title = MVContentText(text, MVStyleHeading);
  title.translatesAutoresizingMaskIntoConstraints = NO;
  [cell addSubview:title];
  [NSLayoutConstraint activateConstraints:@[
    [title.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor
                                        constant:6],
    [title.bottomAnchor constraintEqualToAnchor:cell.bottomAnchor
                                       constant:-4],
  ]];
  return cell;
}

- (NSView *)tableView:(NSTableView *)table viewForTableColumn:(NSTableColumn *)column row:(NSInteger)at {
  MVRow *row = _rows[at];
  if (_lines) return row.header ? [self hostCell:row] : [self lineCell:row];
  // a line that wraps is laid out for the table's width of when it was made
  if (row.wraps) return [self cellFor:row in:table];
  NSString *kept = [NSString stringWithFormat:@"%@\x1e%@", identityOf(row), looksOf(row)];
  NSView *made = [_cells objectForKey:kept];
  // one still in a row of the table, as a row going stands, is that row's
  if (made && !made.superview) {
    // the pointer that stood on it as its row went is not on it now
    if ([made isKindOfClass:MVRowCell.class]) [(MVRowCell *)made hover:NO];
    return made;
  }
  made = [self cellFor:row in:table];
  if (!_cells) {
    _cells = [NSCache new];
    // a row that changed is kept anew under what it now shows: the oldest go first
    _cells.countLimit = 200;
  }
  [_cells setObject:made forKey:kept];
  return made;
}

/// A row's cell, as it shows its row now.
- (NSView *)cellFor:(MVRow *)row in:(NSTableView *)table {
  MVRowCell *wraps = [self wrapCell:row in:table indent:6 + MIN(row.level, kDeepest) * kIndent];
  MVRowCell *cell = wraps ?: [MVRowCell new];
  cell.toolTip = row.help;
  BOOL sidebar = table.style == NSTableViewStyleSourceList;
  // in a sidebar the whole name, as a long one is cut where the row ends
  if (sidebar && !row.help) cell.toolTip = row.title;
  if (row.header) return [self headerCell:row.title in:cell];
  if (wraps) return wraps;
  NSView *icon = row.tile && row.picture ? MVPictureTile(row.picture, row.tile, kTileSide) : row.tile ? MVTile(row.symbol, row.tile, kTileSide)
                                                                                         : row.symbol ? [[MVInk alloc] initWithSymbol:row.symbol color:row.tint ?: MVInkColor() size:15]
                                                                                                      : [NSView new];
  // a row may have no line beneath, as a note where a list would stand has none: a label of nothing is refused
  NSTextField *title = MVContentText(row.title ?: @"", MVStyleBody);
  cell.title = title;
  // and one line beneath at most: a second, as a tool's failure brings, stood over the next row
  NSTextField *detail = MVContentText([row.detail ?: @"" stringByReplacingOccurrencesOfString:@"\n" withString:@" "], MVStyleSub);
  detail.lineBreakMode = NSLineBreakByTruncatingMiddle;
  if (row.wraps) {
    detail.lineBreakMode = NSLineBreakByWordWrapping;
    detail.maximumNumberOfLines = 0;
    detail.preferredMaxLayoutWidth = MVWrapWidth(table, row);
  }
  detail.hidden = !row.detail.length;
  NSView *beneath = detail;
  // a row that waits says so as every wait does, its time counted from when it began, whatever cell it is drawn in
  if (row.waitsSince && row.detail.length) {
    MVWaitView *wait = MVNewWait(MVStyleSub, kWaitWide);
    wait.words = row.detail;
    wait.since = row.waitsSince;
    if (row.waitsPart) {
      // a bar as low as a sidebar's own, as wide as the row leaves it beside its button: as wide as its words, a stub
      wait.part = row.waitsPart.doubleValue;
      wait.indicator.controlSize = NSControlSizeSmall;
      NSLayoutConstraint *wide = [wait.widthAnchor constraintEqualToConstant:kWaitWide];
      wide.priority = NSLayoutPriorityDefaultLow + 50;
      wide.active = YES;
    }
    beneath = wait;
  }
  NSStackView *lines = [NSStackView stackViewWithViews:@[title, beneath]];
  lines.orientation = NSUserInterfaceLayoutOrientationVertical;
  lines.alignment = NSLayoutAttributeLeading;
  lines.spacing = 1;
  [lines setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSStackView *stack = [NSStackView stackViewWithViews:@[icon, lines]];
  stack.spacing = row.tile ? 10 : 8;
  NSString *pressName = [NSString stringWithFormat:@"%@:%@", row.button, row.key ?: @""];
  BOOL pointed = row.button && row.buttonWhenPointed && sidebar;
  NSButton *press = nil;
  // a Start in words cut iPhone 18 Pro Max to read as the iPhone 18 Pro above it: a symbol leaves the name its room
  if (pointed) press = [MVSymbolButton buttonNamed:pressName symbol:@"play.fill" size:13 label:row.button target:self action:@selector(rowButton:)];
  else if (row.button) press = MVPlaceButton(row.button, pressName, self, @selector(rowButton:));
  MVInk *dot = nil;
  if (press) {
    press.translatesAutoresizingMaskIntoConstraints = NO;
    [cell addSubview:press];
    [NSLayoutConstraint activateConstraints:@[
      [press.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor
                                           constant:-6],
      [press.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    ]];
    if (pointed) [NSLayoutConstraint activateConstraints:@[[press.widthAnchor constraintEqualToConstant:22], [press.heightAnchor constraintEqualToConstant:22]]];
    __weak MVList *weak = self;
    cell.accessibilityCustomActions = @[[[NSAccessibilityCustomAction alloc] initWithName:MVWord(row.button)
                                                                                  handler:^BOOL {
                                                                                    [weak rowButton:press];
                                                                                    return YES;
                                                                                  }]];
  }
  // a button kept for where the pointer is or the row is chosen has the row's dot in its place the rest of the time;
  // elsewhere the button stands for the dot
  if (row.dot && (!press || pointed)) {
    // a dot says what it says by its colour: a person who asked for more than colour gets a mark to read
    dot = [[MVInk alloc] initWithSymbol:MVWithoutColor() ? row.dotShape ?: @"circle.fill" : @"circle.fill" color:row.dot size:MVWithoutColor() ? 12 : 8];
    dot.translatesAutoresizingMaskIntoConstraints = NO;
    [cell addSubview:dot];
    [NSLayoutConstraint activateConstraints:@[
      [dot.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor
                                         constant:-8],
      [dot.widthAnchor constraintEqualToConstant:14],
      [dot.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    ]];
  }
  stack.translatesAutoresizingMaskIntoConstraints = NO;
  [cell addSubview:stack];
  [NSLayoutConstraint activateConstraints:@[
    [icon.widthAnchor constraintEqualToConstant:row.tile ? kTileSide : 18],
    [stack.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor
                                        constant:(row.tile ? 8 : 6) + MIN(row.level, kDeepest) * kIndent],
    [stack.trailingAnchor constraintLessThanOrEqualToAnchor:dot ? dot.leadingAnchor : cell.trailingAnchor
                                                   constant:-4],
    [stack.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
  ]];
  if (!press) return cell;
  NSLayoutConstraint *clear = [stack.trailingAnchor constraintLessThanOrEqualToAnchor:press.leadingAnchor constant:-4];
  if (!pointed) clear.active = YES;
  cell.press = pointed ? press : nil;
  cell.rest = dot;
  cell.clearOfPress = pointed ? clear : nil;
  [cell choose:NO];
  return cell;
}

- (void)rowButton:(NSButton *)sender {
  for (MVRow *row in _rows)
    if (row.button && [sender.identifier isEqual:[NSString stringWithFormat:@"%@:%@", row.button, row.key ?: @""]] && self.onButton) return self.onButton(row);
}

@end
