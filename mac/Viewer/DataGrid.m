// The Data pane's grid: a table's rows or a query's under their columns, each drawn as it scrolls into sight, so that
// thousands show as soon as a few do; a cell too long for its column says the whole of it under the pointer.
#import "DataGrid.h"
#import "Choices.h"
#import "RowCopy.h"
#import "Style.h"

const CGFloat MVDataGridFontSize = 11;
static const CGFloat kRowHigh = 18, kNarrowest = 48, kWidest = 220, kPad = 14;
/// The rows a column's width is measured by: the first, as a person sees them first.
static const NSUInteger kMeasured = 50;

/// A cell as it reads: a string as it is, none as nothing, and any other value as it describes itself.
static NSString *cellText(id value) {
  if ([value isKindOfClass:NSString.class]) return value;
  return value == nil || value == NSNull.null ? @"" : [value description];
}

/// One field of CSV: quoted, its quotes doubled, where it holds what would end it.
static NSString *csvField(NSString *text) {
  if ([text rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@",\"\r\n"]].location == NSNotFound) return text;
  return [NSString stringWithFormat:@"\"%@\"", [text stringByReplacingOccurrencesOfString:@"\"" withString:@"\"\""]];
}

/// Each row draws its own lines; the table's are for the room no row takes, where they read as rows that are not there.
@interface MVGridTable : NSTableView
@end

@implementation MVGridTable
- (void)drawGridInClipRect:(NSRect)clip {
}
@end

@implementation MVDataGrid {
  NSTableView *_table;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _columns = @[];
    _rows = @[];
    _font = [NSFont monospacedDigitSystemFontOfSize:MVDataGridFontSize weight:NSFontWeightRegular];
    _table = [MVGridTable new];
    _table.identifier = @"dataGrid";
    _table.rowSizeStyle = NSTableViewRowSizeStyleCustom;
    _table.rowHeight = kRowHigh;
    _table.usesAutomaticRowHeights = NO;
    _table.columnAutoresizingStyle = NSTableViewNoColumnAutoresizing;
    _table.allowsColumnReordering = NO;
    _table.allowsMultipleSelection = YES;
    _table.style = NSTableViewStylePlain;
    // lines and no stripes, which the table draws on under its last row
    _table.gridStyleMask = NSTableViewSolidVerticalGridLineMask | NSTableViewSolidHorizontalGridLineMask;
    _table.dataSource = self;
    _table.delegate = self;
    self.documentView = _table;
    self.hasVerticalScroller = self.hasHorizontalScroller = YES;
    self.autohidesScrollers = YES;
    self.borderType = NSNoBorder;
    _table.menu = MVCopyMenu(self);
  }
  return self;
}

- (NSTableView *)tableView {
  return _table;
}

- (void)setFont:(NSFont *)font {
  if ([font isEqual:_font]) return;
  _font = font;
  _table.rowHeight = kRowHigh + MVLineHeight(font) - MVLineHeight([NSFont monospacedDigitSystemFontOfSize:MVDataGridFontSize weight:NSFontWeightRegular]);
  for (NSUInteger i = 0; i < _table.tableColumns.count; i++) _table.tableColumns[i].width = [self widthOf:i];
  [_table reloadData];
}

- (void)setAccessibilityLabel:(nullable NSString *)label {
  _table.accessibilityLabel = label;
}

- (nullable NSString *)accessibilityLabel {
  return _table.accessibilityLabel;
}

/// A column as wide as its name and its first values need, between a narrow one and one a long text would stretch.
- (CGFloat)widthOf:(NSUInteger)column {
  NSDictionary *font = @{NSFontAttributeName: _font};
  CGFloat wide = [_columns[column] sizeWithAttributes:@{NSFontAttributeName: [NSFont systemFontOfSize:_font.pointSize weight:NSFontWeightSemibold]}].width;
  for (NSUInteger i = 0; i < MIN(_rows.count, kMeasured); i++) {
    NSArray *row = _rows[i];
    if (column < row.count) wide = MAX(wide, [cellText(row[column]) sizeWithAttributes:font].width);
  }
  // the narrowest in step with the font; the widest not, so that the grid in the narrowest Inspector, 287 points, can
  // scroll any cell whole into sight: at Large it stood 440 points wide, its words never seen whole
  return MIN(MAX(ceil(wide) + kPad, kNarrowest * _font.pointSize / MVDataGridFontSize), kWidest);
}

- (void)showColumns:(NSArray<NSString *> *)columns rows:(NSArray<NSArray *> *)rows {
  // the old columns go while the rows they show are still those the table counts: a column taken out draws the rows
  // in sight again, and 5,000 rows then two asked for row 4,990 of the two
  while (_table.tableColumns.count) [_table removeTableColumn:_table.tableColumns.lastObject];
  // the rows and their count change in one step, with no column to draw them; the new columns then draw the new rows
  _columns = [columns copy];
  _rows = [rows copy];
  [_table reloadData];
  for (NSUInteger i = 0; i < _columns.count; i++) {
    NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:[NSString stringWithFormat:@"%lu", (unsigned long)i]];
    column.title = _columns[i];
    column.headerToolTip = _columns[i];
    column.width = [self widthOf:i];
    column.minWidth = kNarrowest;
    [_table addTableColumn:column];
  }
  [_table scrollRowToVisible:0];
}

- (NSInteger)numberOfRowsInTableView:(NSTableView *)tableView {
  return (NSInteger)_rows.count;
}

- (NSView *)tableView:(NSTableView *)tableView viewForTableColumn:(nullable NSTableColumn *)column row:(NSInteger)row {
  NSTextField *cell = [tableView makeViewWithIdentifier:@"gridCell" owner:nil];
  if (!cell) {
    // a table's own words, as they were read: cut at their end, each says itself whole under the pointer
    cell = MVContentText(@"", MVStyleBody);
    cell.textColor = NSColor.labelColor;
    cell.identifier = @"gridCell";
    cell.lineBreakMode = NSLineBreakByTruncatingTail;
    cell.cell.truncatesLastVisibleLine = YES;
  }
  cell.font = _font;
  NSArray *cells = _rows[(NSUInteger)row];
  NSUInteger at = (NSUInteger)column.identifier.integerValue;
  NSString *text = at < cells.count ? cellText(cells[at]) : @"";
  cell.stringValue = text;
  cell.toolTip = text.length ? text : nil;
  return cell;
}

/// Each row its fields joined by `between`, under a line of the columns' names, each line ended by `end` but the last.
- (NSString *)joined:(NSString *)between end:(NSString *)end field:(NSString * (^)(NSString *))field {
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithCapacity:_rows.count + 1];
  NSMutableArray<NSString *> *one = [NSMutableArray arrayWithCapacity:_columns.count];
  for (NSString *name in _columns) [one addObject:field(name)];
  [lines addObject:[one componentsJoinedByString:between]];
  for (NSArray *row in _rows) {
    [one removeAllObjects];
    for (NSUInteger i = 0; i < _columns.count; i++) [one addObject:field(cellText(i < row.count ? row[i] : nil))];
    [lines addObject:[one componentsJoinedByString:between]];
  }
  return [lines componentsJoinedByString:end];
}

- (NSString *)csv {
  // RFC 4180 ends each record with CRLF, a sheet opens it as it opens its own; a field's own line ends are its own
  return [self joined:@","
                  end:@"\r\n"
                field:^(NSString *text) {
                  return csvField(text);
                }];
}

- (NSString *)tabbed {
  return [self joined:@"\t"
                  end:@"\n"
                field:^(NSString *text) {
                  return text;
                }];
}

/// Edit › Copy, ⌘C and a row's Copy: the rows chosen, their fields a tab between each, as a sheet takes them pasted.
- (void)copy:(id)sender {
  MVCopyRows(_table, ^NSString *(NSInteger row) {
    NSArray *cells = self->_rows[(NSUInteger)row];
    NSMutableArray<NSString *> *fields = [NSMutableArray arrayWithCapacity:self->_columns.count];
    for (NSUInteger i = 0; i < self->_columns.count; i++) [fields addObject:cellText(i < cells.count ? cells[i] : nil)];
    return [fields componentsJoinedByString:@"\t"];
  });
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  return MVCopies(item, _table);
}

@end
