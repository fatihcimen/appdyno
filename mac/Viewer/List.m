// Rows of a title and a line beneath, with a symbol: the Inspector's lists and a sidebar. A row's words stand as given: an
// app's, a device's or an element's name is never put in another language, and a row's builder says the window's own.
#import "List.h"
#import "Choices.h"
#import "Place.h"
#import "Wait.h"
#import "Words.h"

/// What a line of a list of lines has above and below its text: 28 pt at the pane's own size.
static const double kLinePad = 12;

static CGFloat lineHigh(void) {
  return MVLineHeight(MVPaneFont(13, NSFontWeightRegular)) + kLinePad;
}

/// A row of a list of lines: larger than the pane's own size, its words take a line of their own over its figures.
static CGFloat rowHigh(void) {
  return MVPaneTextScale() > 1 ? lineHigh() + MVLineHeight(MVPaneDigits(11, NSFontWeightRegular)) : lineHigh();
}
static const double kHeaderHeight = 30, kTileSide = 26;
/// A low row's height, the Mac's own for a sidebar of one line and its tile's room, and its tile.
static const double kLowHeight = 30, kLowTile = 20;
const NSTimeInterval MVListChangeSeconds = 0.2;
/// What a bar under a row's wait takes beneath its words, in a row a sidebar's height besides.
static const double kBarRoom = 14;
/// What an inset table's row keeps on each side, and the room a row's end keeps, all told.
static const double kWrapMargins = 28;
/// A tree's step in, and the deepest drawn: a big app's views go thirty deep, which would leave a row no room for words.
static const double kIndent = 12, kDeepest = 8;
/// The most a row's wait says on a line, a sidebar's width less its row's own margins and mark.
static const double kWaitWide = 240;

/// Fixed-height sidebar rows share the same insets. Only the space at the trailing edge
/// changes on hover, so scrolling them into view needs no stack views or constraint updates.
@interface MVSidebarCell : MVRowCell
@property(nonatomic) CGFloat tile;
@end

@implementation MVSidebarCell
- (BOOL)isFlipped {
  return YES;
}

- (void)layout {
  [super layout];
  CGFloat mid = NSMidY(self.bounds), end = NSWidth(self.bounds);
  // a low row's tile stands in the middle of the others' column, and its name in line with theirs
  self.mark.frame = NSMakeRect(8 + (kTileSide - self.tile) / 2, floor(mid - self.tile / 2), self.tile, self.tile);
  if (self.press && !self.press.hidden) {
    end -= 6 + 22;
    self.press.frame = NSMakeRect(end, floor(mid - 11), 22, 22);
  } else if (self.rest) {
    end -= 8 + 14;
    self.rest.frame = NSMakeRect(end, floor(mid - 7), 14, 14);
  }
  CGFloat x = 8 + kTileSide + 10, wide = MAX(0, end - x - 4);
  NSSize title = self.title.intrinsicContentSize;
  NSSize detail = self.subtitle.hidden ? NSZeroSize : self.subtitle.intrinsicContentSize;
  // NSTextField draws inside its frame. Align the text itself with wrapped
  // rows, whose stack uses the same alignment rects.
  CGFloat y = mid - (title.height + (detail.height ? detail.height + 1 : 0)) / 2;
  self.title.frame = [self.title frameForAlignmentRect:NSMakeRect(x, y, MIN(wide, title.width), title.height)];
  if (detail.height) self.subtitle.frame = [self.subtitle frameForAlignmentRect:NSMakeRect(x, y + title.height + 1, MIN(wide, detail.width), detail.height)];
}
@end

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
  _table.rowHeight = rowHigh();
  MVTakeTextSizes(self);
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

/// The text size chosen again: a list of lines as tall as a line of it, each row made again in it, and a card as tall as
/// its rows told.
- (void)takeTextSize {
  _table.rowHeight = rowHigh();
  [_table reloadData];
  if (self.onHeights) self.onHeights();
}

/// Moved into a window or shown again: a text size it kept comes.
- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  MVTextSizeMaySee(self);
}

- (void)viewDidUnhide {
  [super viewDidUnhide];
  MVTextSizeMaySee(self);
}

- (void)showSelected {
  if (_table.selectedRow >= 0) [_table scrollRowToVisible:_table.selectedRow];
}

- (void)setRows:(NSArray<MVRow *> *)rows {
  if (_lines) return [self setLines:rows];
  if ([self changeWhereDiffers:rows]) return;
  _rows = [rows copy];
  [_table reloadData];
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
  if (_lines) return row.header ? lineHigh() : _table.rowHeight;
  if (row.header) return kHeaderHeight;
  if (row.low) return kLowHeight;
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

- (NSView *)tableView:(NSTableView *)table viewForTableColumn:(NSTableColumn *)column row:(NSInteger)at {
  MVRow *row = _rows[at];
  if (_lines) return row.header ? [self hostCell:row] : [self lineCell:row];
  // a line that wraps is laid out for the table's width of when it was made
  if (row.wraps) return [self cellFor:row in:table];
  NSString *kept = [NSString stringWithFormat:@"%@\x1e%@", identityOf(row), MVRowLooks(row)];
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
  BOOL sidebar = table.style == NSTableViewStyleSourceList;
  BOOL pointed = row.button && row.buttonWhenPointed && sidebar;
  BOOL fixed = sidebar && row.tile && !row.level && !row.header && !row.wraps && !row.waitsSince && (!row.button || pointed);
  MVRowCell *cell = wraps ?: (fixed ? [MVSidebarCell new] : [MVRowCell new]);
  cell.toolTip = row.help;
  // in a sidebar the whole name, as a long one is cut where the row ends
  if (sidebar && !row.help) cell.toolTip = row.title;
  if (row.header) return [self headerCell:row in:cell];
  if (wraps) return wraps;
  NSView *icon = row.tile && row.picture ? MVPictureTile(row.picture, row.tile, kTileSide) : row.tile ? MVTile(row.symbol, row.tile, row.low ? kLowTile : kTileSide)
                                                                                         : row.symbol ? [[MVInk alloc] initWithSymbol:row.symbol color:row.tint ?: MVInkColor() size:15]
                                                                                                      : [NSView new];
  // a row may have no line beneath, as a note where a list would stand has none: a label of nothing is refused
  NSTextField *title = MVContentText(row.title ?: @"", MVStyleBody);
  // two phones are often told apart by their last word alone
  if (sidebar) title.lineBreakMode = NSLineBreakByTruncatingMiddle;
  cell.title = title;
  // and one line beneath at most, but in a row that wraps, as high as its lines: a second, as a tool's failure brings,
  // stood over the next row
  NSTextField *detail = MVContentText([row.detail ?: @"" stringByReplacingOccurrencesOfString:@"\n" withString:row.wraps ? @"\n" : @" "], MVStyleSub);
  detail.lineBreakMode = NSLineBreakByTruncatingMiddle;
  if (row.wraps) {
    detail.lineBreakMode = NSLineBreakByWordWrapping;
    detail.maximumNumberOfLines = 0;
    detail.preferredMaxLayoutWidth = MVWrapWidth(table, row);
  }
  detail.hidden = !row.detail.length;
  cell.subtitle = detail;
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
  NSString *pressName = [NSString stringWithFormat:@"%@:%@", row.button, row.key ?: @""];
  NSButton *press = nil;
  // a Start in words cut iPhone 18 Pro Max to read as the iPhone 18 Pro above it: a symbol leaves the name its room
  if (pointed) press = [MVSymbolButton buttonNamed:pressName symbol:@"play.fill" size:13 label:row.button target:self action:@selector(rowButton:)];
  else if (row.button) press = MVPlaceButton(row.button, pressName, self, @selector(rowButton:));
  MVInk *dot = nil;
  if (press) {
    [cell addSubview:press];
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
    [cell addSubview:dot];
  }
  if (fixed) {
    cell.mark = icon;
    ((MVSidebarCell *)cell).tile = row.low ? kLowTile : kTileSide;
    cell.press = press;
    cell.rest = dot;
    [cell addSubview:icon];
    [cell addSubview:title];
    [cell addSubview:detail];
    [cell choose:NO];
    return cell;
  }
  NSStackView *lines = [NSStackView stackViewWithViews:@[title, beneath]];
  lines.orientation = NSUserInterfaceLayoutOrientationVertical;
  lines.alignment = NSLayoutAttributeLeading;
  lines.spacing = 1;
  [lines setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSStackView *stack = [NSStackView stackViewWithViews:@[icon, lines]];
  stack.spacing = row.tile ? 10 : 8;
  if (press) {
    press.translatesAutoresizingMaskIntoConstraints = NO;
    [NSLayoutConstraint activateConstraints:@[
      [press.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor
                                           constant:-6],
      [press.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
    ]];
    if (pointed) [NSLayoutConstraint activateConstraints:@[[press.widthAnchor constraintEqualToConstant:22], [press.heightAnchor constraintEqualToConstant:22]]];
  }
  if (dot) {
    dot.translatesAutoresizingMaskIntoConstraints = NO;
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
