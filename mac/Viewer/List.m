// Rows of a title and a line beneath, with a symbol: the Inspector's lists and a sidebar. A row's words stand as given: an
// app's, a device's or an element's name is never put in another language, and a row's builder says the window's own.
#import "List.h"
#import "Place.h"
#import "Words.h"

static const double kLineHeight = 28, kFloatAlpha = 0.9;
static const double kHeaderHeight = 30, kChangeSeconds = 0.2, kTileSide = 26, kChosenAlpha = 0.2, kChosenRound = 10, kChosenInset = 4;
/// What an inset table's row keeps on each side, and the room a row's end keeps, all told.
static const double kWrapMargins = 28;

@interface MVRowView : NSTableRowView
@end

@implementation MVRowView
- (void)drawSelectionInRect:(NSRect)dirty {
  NSRect pill = NSInsetRect(self.bounds, kChosenInset, 1);
  NSBezierPath *shape = [NSBezierPath bezierPathWithRoundedRect:pill xRadius:kChosenRound yRadius:kChosenRound];
  [[MVAccent() colorWithAlphaComponent:kChosenAlpha] setFill];
  [shape fill];
  if (!MVWithoutColor()) return;
  [MVInkColor() setStroke];
  [shape stroke];
}

- (void)weigh {
  for (NSView *view in self.subviews)
    if ([view isKindOfClass:MVRowCell.class] && !((MVRowCell *)view).line.header) {
      ((MVRowCell *)view).title.font = [NSFont systemFontOfSize:NSFont.systemFontSize weight:self.selected ? NSFontWeightSemibold : NSFontWeightRegular];
      [(MVRowCell *)view choose:self.selected];
    }
}

/// A heading held at the list's top as its rows pass under it stands on a ground of its own, so that they do not show through.
- (void)drawBackgroundInRect:(NSRect)dirty {
  if (!self.isGroupRowStyle || !self.isFloating) return;
  // held, and not merely the first heading of a list at rest: only then do rows pass under it
  NSTableView *table = (NSTableView *)self.superview;
  NSInteger row = [table isKindOfClass:NSTableView.class] ? [table rowForView:self] : -1;
  if (row < 0 || NSMinY(self.frame) <= NSMinY([table rectOfRow:row]) + 0.5) return;
  [[MVSurface() colorWithAlphaComponent:kFloatAlpha] setFill];
  NSRectFillUsingOperation(self.bounds, NSCompositingOperationSourceOver);
}

- (void)setSelected:(BOOL)selected {
  super.selected = selected;
  [self weigh];
}

- (void)didAddSubview:(NSView *)subview {
  [super didAddSubview:subview];
  // what a screen reader may do on the row is its cell's: a Start it has, whether or not the button stands
  if ([subview isKindOfClass:MVRowCell.class]) self.accessibilityCustomActions = subview.accessibilityCustomActions;
  [self weigh];
}
@end

@class MVRow;
static NSString *identityOf(MVRow *row);

@implementation MVRow
- (NSString *)identity {
  return identityOf(self);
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
  }
  return self;
}

static NSString *identityOf(MVRow *row) {
  return row.key ?: row.title;
}

/// What comes opens and what goes closes, where nothing else moved: a device arriving is a state changing.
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
  _rows = [rows copy];
  [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
    context.duration = kChangeSeconds;
    [self->_table beginUpdates];
    [self->_table removeRowsAtIndexes:gone withAnimation:NSTableViewAnimationEffectFade];
    [self->_table insertRowsAtIndexes:come withAnimation:NSTableViewAnimationEffectFade | NSTableViewAnimationSlideDown];
    [self->_table endUpdates];
  }];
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

/// All a row of a title and a line beneath shows: two that are alike here are drawn alike.
static NSString *looksOf(MVRow *row) {
  return [@[row.title ?: @"", row.detail ?: @"", row.help ?: @"", row.symbol ?: @"", drawnColor(row.tint), drawnColor(row.tile), drawnColor(row.dot), row.dotShape ?: @"", row.button ?: @"", @(row.wraps), @(row.header)] componentsJoinedByString:@"\x1f"];
}

/// The same rows told again: one that moved is moved, and only those that differ are drawn anew. A list of thirty devices
/// told again as one of them started laid all thirty out again, for a twentieth of a second.
- (BOOL)changeWhereDiffers:(NSArray<MVRow *> *)rows {
  NSArray *before = [_rows valueForKey:@"identity"], *after = [rows valueForKey:@"identity"];
  NSSet *same = [NSSet setWithArray:after];
  if (!_rows.count || before.count != after.count || same.count != after.count || ![same isEqualToSet:[NSSet setWithArray:before]]) return NO;
  NSDictionary<NSString *, MVRow *> *was = [NSDictionary dictionaryWithObjects:_rows forKeys:before];
  NSMutableArray *order = [before mutableCopy];
  NSMutableIndexSet *changed = [NSMutableIndexSet indexSet];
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
    if (![looksOf(rows[at]) isEqual:looksOf(was[after[at]])]) [changed addIndex:at];
  }
  [_table endUpdates];
  if (changed.count) {
    [_table reloadDataForRowIndexes:changed columnIndexes:[NSIndexSet indexSetWithIndex:0]];
    // a line beneath that wraps may now take more lines, or fewer
    [_table noteHeightOfRowsWithIndexesChanged:changed];
  }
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
  NSRect row = [_table rectOfRow:at];
  return [_table convertPoint:NSMakePoint(NSMidX(row), NSMidY(row)) toView:nil];
}

- (void)scrollToEnd {
  if (_rows.count) [_table scrollRowToVisible:_rows.count - 1];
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

/// How wide a row's line beneath may wrap: the column's width, less the inset style's margins and what stands before it.
static CGFloat wrapWidth(NSTableView *table, MVRow *row) {
  return NSWidth([table rectOfColumn:0]) - kWrapMargins - (row.tile ? 8 + kTileSide + 10 : 6 + 18 + 8);
}

static NSDictionary *subLine(void) {
  return @{NSFontAttributeName: [NSFont systemFontOfSize:11]};
}

- (CGFloat)tableView:(NSTableView *)table heightOfRow:(NSInteger)at {
  MVRow *row = _rows[at];
  if (_lines) return kLineHeight;
  if (row.header) return kHeaderHeight;
  if (!row.wraps || !row.detail.length) return table.rowHeight;
  // as many lines more as its line beneath takes past the first
  NSDictionary *font = subLine();
  CGFloat one = NSHeight([@"X" boundingRectWithSize:NSMakeSize(CGFLOAT_MAX, CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin attributes:font]);
  CGFloat all = NSHeight([row.detail boundingRectWithSize:NSMakeSize(wrapWidth(table, row), CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin attributes:font]);
  return table.rowHeight + MAX(0, ceil(all - one));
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
  MVRowCell *cell = [MVRowCell new];
  cell.toolTip = row.help;
  BOOL sidebar = table.style == NSTableViewStyleSourceList;
  // in a sidebar the whole name, as a long one is cut where the row ends
  if (sidebar && !row.help) cell.toolTip = row.title;
  if (row.header) return [self headerCell:row.title in:cell];
  NSView *icon = row.tile ? MVTile(row.symbol, row.tile, kTileSide) : row.symbol ? [[MVInk alloc] initWithSymbol:row.symbol color:row.tint ?: MVInkColor() size:15]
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
    detail.preferredMaxLayoutWidth = wrapWidth(table, row);
  }
  detail.hidden = !row.detail.length;
  NSStackView *lines = [NSStackView stackViewWithViews:@[title, detail]];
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
                                        constant:row.tile ? 8 : 6],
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
