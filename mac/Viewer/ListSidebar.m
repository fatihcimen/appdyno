// A sidebar's rows, as the hub's: a mark, a name and one quiet line beneath it, with a state or a button at the end. Each
// part is placed by hand, so that scrolling a row into view needs no stack views and solves no constraints.
#import "List.h"
#import "Place.h"
#import "Wait.h"
#import "Words.h"

/// The Mac's own row of one line, and one of two.
static const double kLowHeight = 28, kHighHeight = 40;
/// What a bar under a row's wait takes beneath its words.
static const double kBarRoom = 14;
/// The most a row's wait says on a line, a sidebar's width less its row's own margins and mark.
static const double kWaitWide = 240;
/// The column its marks stand in, and what is between them and the names. A heading starts where the marks do.
static const double kMarkAt = 6, kMarkWide = 18, kMarkGap = 8, kMarkSize = 14;
/// What stands at a row's end: a state's mark, a button that is a symbol, and a button with words.
static const double kRestSide = 14, kSymbolSide = 22, kEnd = 8, kButtonEnd = 6;

@interface MVSidebarCell : MVRowCell
/// A wait stands in place of the line beneath, as every wait does, its time counted from when it began.
@property(nonatomic, nullable) MVWaitView *wait;
/// What its mark is, painted again as the row is chosen.
@property(nonatomic) MVRow *row;
@end

@implementation MVSidebarCell
- (BOOL)isFlipped {
  return YES;
}

/// With Increase Contrast a chosen row's ground stands further from the sidebar, and nearer the accent of its mark: 3.4:1
/// on it, less than with no more contrast asked for. The mark is the ink there, as the row's words are.
- (void)choose:(BOOL)chosen {
  [super choose:chosen];
  if (!MVStrongContrast()) return;
  NSColor *own = self.row.tint ?: MVInkColor();
  [(MVInk *)self.mark paint:self.row.symbol ?: @"circle" color:chosen ? MVInkColor() : own];
}

- (void)layout {
  [super layout];
  CGFloat mid = NSMidY(self.bounds), end = NSWidth(self.bounds);
  self.mark.frame = NSMakeRect(kMarkAt, floor(mid - kMarkWide / 2), kMarkWide, kMarkWide);
  if (self.press && !self.press.hidden) {
    BOOL symbol = [self.press isKindOfClass:MVSymbolButton.class];
    NSSize size = symbol ? NSMakeSize(kSymbolSide, kSymbolSide) : self.press.intrinsicContentSize;
    end -= kButtonEnd + size.width;
    self.press.frame = NSMakeRect(end, floor(mid - size.height / 2), size.width, size.height);
  } else if (self.rest) {
    end -= kEnd + kRestSide;
    self.rest.frame = NSMakeRect(end, floor(mid - kRestSide / 2), kRestSide, kRestSide);
  }
  CGFloat x = kMarkAt + kMarkWide + kMarkGap, wide = MAX(0, end - x - 4);
  NSSize title = self.title.intrinsicContentSize;
  NSView *beneath = self.wait ?: self.subtitle.hidden ? nil
                                                      : self.subtitle;
  // a wait is as wide as its row leaves it, so that a bar is no stub as wide as its words
  NSSize detail = !beneath ? NSZeroSize : self.wait ? NSMakeSize(wide, self.wait.fittingSize.height)
                                                    : self.subtitle.intrinsicContentSize;
  // NSTextField draws inside its frame. Align the text itself with wrapped rows, whose stack uses the same alignment rects.
  CGFloat y = mid - (title.height + (beneath ? detail.height + 1 : 0)) / 2;
  self.title.frame = [self.title frameForAlignmentRect:NSMakeRect(x, y, MIN(wide, title.width), title.height)];
  beneath.frame = [beneath frameForAlignmentRect:NSMakeRect(x, y + title.height + 1, MIN(wide, detail.width), detail.height)];
}
@end

@implementation MVList (Sidebar)

- (void)useSidebarStyle {
  _table.style = NSTableViewStyleSourceList;
  _table.rowHeight = kHighHeight;
  _table.intercellSpacing = NSZeroSize;
  _arrives = YES;
  __weak MVList *weak = self;
  // the chosen row's button by Return or Space, as it stands only where the pointer is or the row is chosen; and a
  // heading that folds, which the arrows pass
  _table.onKey = ^BOOL(NSString *key) {
    MVList *list = weak;
    MVRow *row = list.selected;
    if (![key isEqual:@"open"]) return NO;
    if ((row.header || row.opens) && list.onSelect) list.onSelect(row);
    else if (row.button && list.onButton) list.onButton(row);
    else return NO;
    return YES;
  };
}

/// The first row the arrows stop at from an end of the list, chosen as they choose one, with the keyboard on it.
- (void)enterFrom:(BOOL)top {
  NSInteger at = -1;
  for (NSUInteger i = 0; i < _rows.count && at < 0; i++) {
    NSInteger row = (NSInteger)(top ? i : _rows.count - 1 - i);
    if ([self tableView:_table shouldSelectRow:row]) at = row;
  }
  if (at < 0) return;
  [_table.window makeFirstResponder:_table];
  [_table chooseByKey:at];
}

- (void)goOnTo:(MVList *)under {
  __weak MVList *above = self, *below = under;
  _table.joined = under->_table;
  under->_table.joined = _table;
  under->_table.after = YES;
  _table.onPast = ^(BOOL down) {
    if (down) [below enterFrom:YES];
  };
  under->_table.onPast = ^(BOOL down) {
    if (!down) [above enterFrom:NO];
  };
}

- (void)standWhole {
  self.hasVerticalScroller = NO;
  self.verticalScrollElasticity = NSScrollElasticityNone;
  // all the table takes, with what the style leaves under its last row: short of it, the last one chosen scrolled the rest
  if (!_whole) _whole = [self.heightAnchor constraintEqualToConstant:0];
  _whole.constant = _table.intrinsicContentSize.height;
  _whole.active = YES;
}

- (CGFloat)sidebarHeight:(MVRow *)row {
  if (row.low) return kLowHeight;
  return row.waitsPart && row.waitsSince ? kHighHeight + kBarRoom : kHighHeight;
}

- (MVRowCell *)sidebarCell:(MVRow *)row {
  MVSidebarCell *cell = [MVSidebarCell new];
  cell.row = row;
  // the whole name, as a long one is cut where the row ends
  cell.toolTip = row.help ?: row.title;
  cell.mark = [[MVInk alloc] initWithSymbol:row.symbol ?: @"circle" color:row.tint ?: MVInkColor() size:kMarkSize];
  cell.title = MVContentText(row.title ?: @"", MVStyleBody);
  // two phones are often told apart by their last word alone
  cell.title.lineBreakMode = NSLineBreakByTruncatingMiddle;
  cell.subtitle = MVContentText(row.detail ?: @"", MVStyleSub);
  cell.subtitle.lineBreakMode = NSLineBreakByTruncatingMiddle;
  cell.subtitle.hidden = !row.detail.length;
  if (row.waitsSince && row.detail.length) {
    cell.wait = MVNewWait(MVStyleSub, kWaitWide);
    cell.wait.words = row.detail;
    cell.wait.since = row.waitsSince;
    if (row.waitsPart) {
      cell.wait.part = row.waitsPart.doubleValue;
      cell.wait.indicator.controlSize = NSControlSizeSmall;
    }
  }
  for (NSView *part in @[cell.mark, cell.title, cell.wait ?: cell.subtitle]) [cell addSubview:part];
  if (row.button) [self standButton:row in:cell];
  // a button kept for where the pointer is or the row is chosen has the row's state in its place the rest of the time;
  // elsewhere the button stands for the state
  if (row.dot && (!row.button || row.buttonWhenPointed)) {
    // one that runs is a dot, which says it by its colour alone: a person who asked for more than colour gets a shape
    BOOL shaped = row.dotShape && (MVWithoutColor() || row.shaped);
    cell.rest = [[MVInk alloc] initWithSymbol:shaped ? row.dotShape : @"circle.fill" color:row.dot size:shaped ? 12 : 8];
    [cell addSubview:cell.rest];
    // what the line had no room for is the mark's to say
    if (row.says) {
      cell.rest.accessibilityElement = YES;
      cell.rest.accessibilityRole = NSAccessibilityImageRole;
      cell.rest.accessibilityLabel = row.says;
    }
  }
  [cell choose:NO];
  return cell;
}

/// A row's button, in words where it always stands and a symbol where it comes with the pointer: a Start in words cut
/// iPhone 18 Pro Max to read as the iPhone 18 Pro above it.
- (void)standButton:(MVRow *)row in:(MVSidebarCell *)cell {
  NSString *name = [NSString stringWithFormat:@"%@:%@", row.button, row.key ?: @""];
  NSButton *press = row.buttonWhenPointed ? [MVSymbolButton buttonNamed:name symbol:@"play.fill" size:13 label:row.button target:self action:@selector(rowButton:)]
                                          : MVPlaceButton(row.button, name, self, @selector(rowButton:));
  cell.press = press;
  cell.pressStays = !row.buttonWhenPointed;
  [self stand:press of:row in:cell];
}

@end
