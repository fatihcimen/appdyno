// The Network window's list, a column at a time: what each column is called and how wide it stands, what a row sorts by
// in it, and the words and the mark its cell shows. The table that holds them is NetworkTable.m.
#import "NetworkColumns.h"
#import "Choices.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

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

/// How much of the ink every other row's ground has, and a host's heading's.
static const double kStripeAlpha = 0.04, kBandAlpha = 0.08;
/// The columns' names: their size, and how high the row they stand in is.
static const double kNameSize = 11, kNamesHigh = 26;
/// What a status's chip has beside its words, on both sides.
static const double kChipSides = 10;

/// A status's figures, or a chip's words.
static NSFont *statusFont(BOOL chip) {
  return chip ? MVPaneDigits(11, NSFontWeightSemibold) : MVPaneDigits(12, NSFontWeightRegular);
}

/// A cell's words at the text size chosen: an address and a figure are what was sent, never words of the window's own.
static NSFont *cellFont(NSString *key) {
  return [@[@"status", @"size", @"ms", @"at"] containsObject:key] ? MVPaneDigits(12, NSFontWeightRegular) : MVPaneFont(12, NSFontWeightRegular);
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

NSString *MVNetworkHostOf(MVRow *row) {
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

NSString *MVNetworkClock(NSString *at, BOOL brief) {
  static NSISO8601DateFormatter *read;
  static NSDateFormatter *write, *seconds;
  if (!read) {
    read = [NSISO8601DateFormatter new];
    read.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
    write = [NSDateFormatter new];
    write.dateFormat = @"HH:mm:ss.SSS";
    seconds = [NSDateFormatter new];
    seconds.dateFormat = @"HH:mm:ss";
  }
  NSDate *when = [at isKindOfClass:NSString.class] ? [read dateFromString:at] : nil;
  return when ? [brief ? seconds : write stringFromDate:when] : @"";
}

/// The least a column may be at the text size chosen: a status's and a kind's words whole at it, which a width a person
/// saved is held to.
static double leastOf(NSUInteger i) {
  NSString *key = @(kColumns[i].key);
  double words = [key isEqual:@"status"] ? roomOf(@[@"000", MVWord(@"Failed"), MVWord(@"Paused")], statusFont(YES)) + kChipSides : [key isEqual:@"type"] ? roomOf(MVNetworkTypeWords(), cellFont(key))
                                                                                                                                                         : 0;
  return MAX(kColumns[i].least * MVPaneTextScale(), words);
}

/// The path's room in a narrow list, at the pane's own text size: a path of two or three parts and what tells it apart.
static const double kPathRoom = 200;

/// As wide as a column is in a narrow list: its longest words whole, and a host cut as it is at its least.
static double narrowWide(NSTableColumn *column) {
  NSString *key = column.identifier;
  if ([key isEqual:@"type"]) return 0;
  if ([key isEqual:@"path"]) return kPathRoom * MVPaneTextScale();
  if ([key isEqual:@"at"]) return roomOf(@[@"00:00:00"], cellFont(key));
  NSArray<NSString *> *words = @{@"method": @[@"DELETE"],
                                 @"size": @[@"999.9 KB"],
                                 @"ms": @[@"99.9 s", @"999 ms"]}[key];
  return MAX(column.minWidth, words ? roomOf(words, cellFont(key)) : 0);
}

double MVNetworkNarrowWide(NSTableView *table) {
  double wide = 0, stands = 0;
  for (NSTableColumn *column in table.tableColumns) {
    double own = narrowWide(column);
    if (own > 0) wide += own + table.intercellSpacing.width;
    if (!column.hidden) stands += column.width + table.intercellSpacing.width;
  }
  // and the room its style keeps at each row's ends, which no call names: read off the table as it was last laid out,
  // its columns filling it
  return wide + MAX(NSWidth(table.frame) - stands, 0);
}

void MVNetworkReadyNarrow(NSTableView *table) {
  for (NSTableColumn *column in table.tableColumns) {
    double wide = narrowWide(column);
    if (wide > 0 && wide <= column.width && ![column.identifier isEqual:@"path"]) column.minWidth = wide;
  }
  table.columnAutoresizingStyle = NSTableViewReverseSequentialColumnAutoresizingStyle;
}

void MVNetworkNarrowColumns(NSTableView *table) {
  for (NSTableColumn *column in table.tableColumns) {
    double wide = narrowWide(column);
    if ([column.identifier isEqual:@"at"]) column.minWidth = MIN(column.minWidth, wide);
    if (wide > 0 && ![column.identifier isEqual:@"path"]) column.width = wide;
  }
  [table tableColumnWithIdentifier:@"type"].hidden = YES;
  // the path has what is left
  table.columnAutoresizingStyle = NSTableViewFirstColumnOnlyAutoresizingStyle;
  [table sizeToFit];
}

NSDictionary<NSString *, NSNumber *> *MVNetworkColumnWidths(NSTableView *table) {
  NSMutableDictionary<NSString *, NSNumber *> *widths = [NSMutableDictionary dictionary];
  for (NSTableColumn *column in table.tableColumns) widths[column.identifier] = @(column.width);
  return widths;
}

NSDictionary<NSString *, NSNumber *> *MVNetworkGrownWidths(NSDictionary<NSString *, NSNumber *> *widths, double grown) {
  NSMutableDictionary<NSString *, NSNumber *> *now = [NSMutableDictionary dictionary];
  for (NSString *key in widths) now[key] = @(widths[key].doubleValue * grown);
  return now;
}

void MVNetworkWidenColumns(NSTableView *table, NSDictionary<NSString *, NSNumber *> *widths) {
  // all the list has now, which the path took as it grew: each other column has its own width back, the path the rest
  double left = 0;
  for (NSTableColumn *column in table.tableColumns)
    if (!column.hidden) left += column.width + table.intercellSpacing.width;
  [table tableColumnWithIdentifier:@"type"].hidden = NO;
  NSTableColumn *path = [table tableColumnWithIdentifier:@"path"];
  for (NSUInteger i = 0; i < kColumnCount; i++) {
    NSTableColumn *column = [table tableColumnWithIdentifier:@(kColumns[i].key)];
    column.minWidth = leastOf(i);
    if (column != path) column.width = widths[column.identifier].doubleValue;
    if (column != path) left -= column.width + table.intercellSpacing.width;
  }
  path.width = MAX(left - table.intercellSpacing.width, path.minWidth);
  table.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
  if (left - table.intercellSpacing.width < path.minWidth) [table sizeToFit];
}

NSString *MVNetworkTypeKey(MVRow *row) {
  return [NSString stringWithFormat:@"%@ %@", row.key, row.entry[@"url"]];
}

@implementation MVNetworkTableView
- (void)keyDown:(NSEvent *)event {
  unichar c = event.charactersIgnoringModifiers.length ? [event.charactersIgnoringModifiers characterAtIndex:0] : 0;
  NSString *key = @{@13: @"open", @3: @"open", @27: @"escape", @(NSDeleteCharacter): @"delete"}[@(c)];
  if (key && self.onKey) return self.onKey(key);
  [super keyDown:event];
}

/// Every other row faintly striped over the page, and a host's heading on a band: each where the table has the row, as a
/// heading is not as high as a request. Past the last one the page is left plain: stripes with nothing in them read as
/// rows that did not load.
- (void)drawBackgroundInClipRect:(NSRect)clip {
  NSRange rows = [self rowsInRect:clip];
  for (NSUInteger row = rows.location; row < NSMaxRange(rows); row++) {
    BOOL heads = [self.delegate respondsToSelector:@selector(tableView:isGroupRow:)] && [self.delegate tableView:self isGroupRow:(NSInteger)row];
    if (!heads && row % 2 == 0) continue;
    [MVRule(heads ? kBandAlpha : kStripeAlpha) setFill];
    NSRect box = [self rectOfRow:(NSInteger)row];
    NSRectFillUsingOperation(NSMakeRect(NSMinX(clip), NSMinY(box), NSWidth(clip), NSHeight(box)), NSCompositingOperationSourceOver);
  }
}

- (void)cancelOperation:(id)sender {
  if (self.onKey) self.onKey(@"escape");
}

/// Edit › Copy, ⌘C, while the list has the keyboard: dim where none is chosen.
- (void)copy:(id)sender {
  if (self.onKey) self.onKey(@"copy");
}

- (BOOL)validateUserInterfaceItem:(id<NSValidatedUserInterfaceItem>)item {
  return item.action == @selector(copy:) ? self.numberOfSelectedRows > 0 : [super validateUserInterfaceItem:item];
}
@end

@implementation MVNetworkGroupCell {
  NSTextField *_host, *_failed, *_count;
  MVInk *_mark;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.identifier = @"networkGroup";
    _host = MVContentText(@"", MVStyleHeading);
    _host.lineBreakMode = NSLineBreakByTruncatingMiddle;
    [_host setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    _failed = MVContentText(@"", MVStyleSub);
    _count = MVContentText(@"", MVStyleSub);
    _count.textColor = MVQuietColor();
    _mark = [[MVInk alloc] initWithSymbol:@"exclamationmark.triangle.fill" color:MVMarkRed() size:10];
    for (NSView *view in @[_host, _mark, _failed, _count]) {
      view.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:view];
      [view.centerYAnchor constraintEqualToAnchor:self.centerYAnchor].active = YES;
    }
    for (NSView *end in @[_mark, _failed, _count]) [end setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [NSLayoutConstraint activateConstraints:@[
      [_host.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                          constant:4],
      [_count.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                            constant:-8],
      [_failed.trailingAnchor constraintEqualToAnchor:_count.leadingAnchor
                                             constant:-10],
      [_mark.trailingAnchor constraintEqualToAnchor:_failed.leadingAnchor
                                           constant:-3],
      [_mark.widthAnchor constraintEqualToConstant:12],
      [_mark.heightAnchor constraintEqualToConstant:12],
      [_host.trailingAnchor constraintLessThanOrEqualToAnchor:_mark.leadingAnchor
                                                     constant:-8],
    ]];
  }
  return self;
}

- (void)show:(MVRow *)row {
  // at the text size chosen, which may have changed since the cell was made
  _host.font = MVPaneFont(12, NSFontWeightSemibold);
  _failed.font = MVPaneDigits(11, NSFontWeightSemibold);
  _count.font = MVPaneDigits(11, NSFontWeightRegular);
  _host.stringValue = row.title;
  _count.stringValue = MVFormat(row.count == 1 ? @"%@ request" : @"%@ requests", @[MVCount(row.count)]);
  _failed.stringValue = MVFormat(@"%@ failed", @[MVCount(row.failed)]);
  _failed.hidden = _mark.hidden = row.failed == 0;
  self.accessibilityLabel = row.says;
}

- (NSString *)words {
  return [NSString stringWithFormat:@"%@|%@|%@", _host.stringValue, _failed.hidden ? @"" : _failed.stringValue, _count.stringValue];
}
@end

MVRow *MVNetworkGroupRow(NSString *host, NSUInteger count, NSUInteger failed) {
  MVRow *row = [MVRow headerNamed:host];
  // no request's: a request's key is its number
  row.key = [@"host " stringByAppendingString:host];
  row.count = count;
  row.failed = failed;
  NSMutableArray<NSString *> *says = [NSMutableArray arrayWithObjects:host, MVFormat(count == 1 ? @"%@ request" : @"%@ requests", @[MVCount(count)]), nil];
  if (failed) [says addObject:MVFormat(@"%@ failed", @[MVCount(failed)])];
  row.says = [says componentsJoinedByString:@", "];
  return row;
}

void MVNetworkAddColumns(NSTableView *table) {
  for (NSUInteger i = 0; i < kColumnCount; i++) {
    NSString *key = @(kColumns[i].key);
    NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:key];
    column.title = MVWord(@(kColumns[i].title));
    column.width = kColumns[i].wide;
    column.resizingMask = NSTableColumnAutoresizingMask | NSTableColumnUserResizingMask;
    column.sortDescriptorPrototype = [NSSortDescriptor sortDescriptorWithKey:key ascending:![@[@"size", @"ms"] containsObject:key]];
    if (kColumns[i].right) column.headerCell.alignment = NSTextAlignmentRight;
    [table addTableColumn:column];
  }
  MVNetworkSizeColumns(table, MVPaneTextScale());
}

/// The columns' names over the rows: small, medium and quiet, in a row of their own a little higher than a request's.
static void sizeNames(NSTableView *table) {
  NSFont *font = MVPaneFont(kNameSize, NSFontWeightMedium);
  for (NSTableColumn *column in table.tableColumns) column.headerCell.font = font;
  NSRect names = table.headerView.frame;
  names.size.height = round(kNamesHigh * MVPaneTextScale());
  table.headerView.frame = names;
  [table.enclosingScrollView tile];
}

void MVNetworkSizeColumns(NSTableView *table, double grown) {
  double scale = MVPaneTextScale();
  sizeNames(table);
  for (NSUInteger i = 0; i < kColumnCount; i++) {
    NSString *key = @(kColumns[i].key);
    NSTableColumn *column = [table tableColumnWithIdentifier:key];
    double least = leastOf(i);
    double width = column.width * grown;
    column.minWidth = 0;
    column.maxWidth = MAX(kColumns[i].most * scale, least);
    column.minWidth = least;
    column.width = MIN(MAX(width, least), column.maxWidth);
  }
}

id MVNetworkSortValue(MVRow *row, NSString *key, NSString *_Nullable told) {
  NSDictionary *e = row.entry;
  if ([key isEqual:@"status"]) return @([e[@"status"] integerValue]);
  if ([key isEqual:@"method"]) return row.method ?: @"";
  if ([key isEqual:@"host"]) return MVNetworkHostOf(row);
  if ([key isEqual:@"path"]) return pathOf(row);
  if ([key isEqual:@"type"]) return MVNetworkTypeOf(e, told, NULL);
  if ([key isEqual:@"size"]) return @([e[@"bytes"] doubleValue]);
  if ([key isEqual:@"ms"]) return @([e[@"ms"] doubleValue]);
  return @(row.key.integerValue);
}

MVNetworkCell *MVNetworkMakeCell(NSString *key) {
  NSFont *font = cellFont(key);
  NSLineBreakMode cut = [key isEqual:@"path"] || [key isEqual:@"host"] ? NSLineBreakByTruncatingMiddle : NSLineBreakByTruncatingTail;
  NSTextAlignment alignment = [@[@"size", @"ms", @"at"] containsObject:key] ? NSTextAlignmentRight : NSTextAlignmentLeft;
  return [[MVNetworkCell alloc] initWithKey:key font:font alignment:alignment cut:cut marked:[key isEqual:@"path"]];
}

void MVNetworkFillCell(MVNetworkCell *cell, NSString *key, MVRow *row, NSString *_Nullable told, BOOL brief) {
  NSDictionary *e = row.entry;
  NSImage *mark = nil;
  NSFont *font = cellFont(key);
  NSString *text = @"";
  NSColor *ink = MVInkColor(), *hue = nil;
  BOOL theirs = NO;
  if ([key isEqual:@"status"]) {
    hue = MVNetworkStatusHue(e);
    ink = hue ?: ink;
    text = row.code ?: @"";
    if ([e[@"holding"] isKindOfClass:NSDictionary.class]) text = MVWord(@"Paused");
    else if (!row.code && [e[@"inFlight"] boolValue]) text = @"…";
    else if (!row.code && [e[@"error"] length]) text = MVWord(@"Failed");
  } else if ([key isEqual:@"path"]) {
    text = pathOf(row);
    mark = row.symbol ? MVSymbol(row.symbol, row.tint ?: MVQuietColor(), 11, NSFontWeightSemibold) : nil;
  } else if ([key isEqual:@"method"]) text = row.method ?: @"";
  else if ([key isEqual:@"host"]) text = MVNetworkHostOf(row);
  else if ([key isEqual:@"type"]) text = MVNetworkTypeOf(e, told, &theirs);
  else if ([key isEqual:@"size"]) text = [e[@"bytes"] doubleValue] > 0 ? MVNetworkSize([e[@"bytes"] doubleValue]) : @"";
  else if ([key isEqual:@"ms"]) text = row.ends ?: @"";
  else text = MVNetworkClock(e[@"at"], brief);
  if ([key isEqual:@"method"]) ink = MVNetworkMethodInk(row.method);
  else if (![key isEqual:@"status"] && ![key isEqual:@"path"]) ink = MVQuietColor();
  if ([key isEqual:@"status"]) font = statusFont(hue != nil);
  [cell showWords:text ink:ink font:font mark:mark];
  cell.chip = hue && text.length;
  cell.theirs = theirs;
  if ([key isEqual:@"path"]) cell.aside = row.aside;
  // all of an address that a column cuts, where the pointer rests, and all of a type its server named
  NSString *tip = [key isEqual:@"path"] || [key isEqual:@"host"] ? [e[@"url"] description] : [key isEqual:@"at"] && brief ? MVNetworkClock(e[@"at"], NO)
                                                                                         : theirs                         ? (told ?: [e[@"mime"] description])
                                                                                                                          : nil;
  if (!(tip == cell.toolTip || [tip isEqual:cell.toolTip])) cell.toolTip = tip;
}
