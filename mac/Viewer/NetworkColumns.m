// The Network window's list, a column at a time: what each column is called and how wide it stands, what a row sorts by
// in it, and the words and the mark its cell shows. The table that holds them is NetworkTable.m.
#import "NetworkColumns.h"
#import "Choices.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// Each column: the key it sorts by, its name, how wide it starts, may become and may grow, whether its figures stand
/// right, and where it shows. The mark of how a request stands leads, then what tells it apart at a glance: its number,
/// how it was answered, and where it went, the path with whatever room the others leave.
static const struct {
  const char *key, *title;
  double wide, least, most;
  BOOL right;
  MVNetworkColumnShow show;
} kColumns[] = {
    {"mark", "", 22, 22, 22, NO, MVNetworkColumnAlways},
    {"id", "ID", 40, 36, 90, YES, MVNetworkColumnWide},
    {"status", "Status", 52, 44, 120, NO, MVNetworkColumnAlways},
    {"method", "Method", 58, 46, 120, NO, MVNetworkColumnAlways},
    {"path", "Path", 260, 160, 10000, NO, MVNetworkColumnAlways},
    {"host", "Host", 150, 100, 400, NO, MVNetworkColumnWide},
    {"at", "Started", 84, 80, 140, YES, MVNetworkColumnWide},
    {"ms", "Duration", 72, 52, 140, YES, MVNetworkColumnAlways},
    {"size", "Size", 64, 44, 140, YES, MVNetworkColumnWide},
    {"type", "Type", 58, 40, 200, NO, MVNetworkColumnAsked},
};

enum { kColumnCount = sizeof kColumns / sizeof kColumns[0] };

static NSUInteger indexOf(NSString *key) {
  for (NSUInteger i = 0; i < kColumnCount; i++)
    if ([key isEqual:@(kColumns[i].key)]) return i;
  return 0;
}

NSArray<NSString *> *MVNetworkColumnKeys(void) {
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  for (NSUInteger i = 0; i < kColumnCount; i++) [keys addObject:@(kColumns[i].key)];
  return keys;
}

MVNetworkColumnShow MVNetworkColumnShows(NSString *key) {
  return kColumns[indexOf(key)].show;
}

double MVNetworkColumnStart(NSString *key) {
  return kColumns[indexOf(key)].wide;
}

BOOL MVNetworkColumnStays(NSString *key) {
  return [key isEqual:@"mark"] || [key isEqual:@"path"];
}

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
  return [@[@"id", @"status", @"size", @"ms", @"at"] containsObject:key] ? MVPaneDigits(12, NSFontWeightRegular) : MVPaneFont(12, NSFontWeightRegular);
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
static NSString *pathOf(MVRow *row) {
  NSURL *url = urlOf(row);
  if (!url.host) return row.title ?: @"";
  return url.path.length ? url.path : @"/";
}

NSString *MVNetworkClock(NSString *at, BOOL brief) {
  static NSISO8601DateFormatter *read;
  static NSDateFormatter *write, *tenths;
  if (!read) {
    read = [NSISO8601DateFormatter new];
    read.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
    write = [NSDateFormatter new];
    write.dateFormat = @"HH:mm:ss.SSS";
    tenths = [NSDateFormatter new];
    tenths.dateFormat = @"HH:mm:ss.S";
  }
  NSDate *when = [at isKindOfClass:NSString.class] ? [read dateFromString:at] : nil;
  return when ? [brief ? tenths : write stringFromDate:when] : @"";
}

/// The least a column may be at the text size chosen: a status's and a kind's words whole at it, which a width a person
/// saved is held to.
static double leastOf(NSUInteger i) {
  NSString *key = @(kColumns[i].key);
  double words = [key isEqual:@"status"] ? roomOf(@[@"000", MVWord(@"Failed"), MVWord(@"Paused")], statusFont(YES)) + kChipSides : [key isEqual:@"type"] ? roomOf(MVNetworkTypeWords(), cellFont(key))
                                                                                                                                                         : 0;
  return MAX(kColumns[i].least * MVPaneTextScale(), words);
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
    column.title = kColumns[i].title[0] ? MVWord(@(kColumns[i].title)) : @"";
    column.width = kColumns[i].wide;
    // the path alone follows the list's width: the others stand as wide as a person left them
    column.resizingMask = [key isEqual:@"mark"] ? NSTableColumnNoResizing : NSTableColumnUserResizingMask | ([key isEqual:@"path"] ? NSTableColumnAutoresizingMask : 0);
    if (![key isEqual:@"mark"]) column.sortDescriptorPrototype = [NSSortDescriptor sortDescriptorWithKey:key ascending:![@[@"size", @"ms"] containsObject:key]];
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
  NSTextAlignment alignment = kColumns[indexOf(key)].right ? NSTextAlignmentRight : NSTextAlignmentLeft;
  return [[MVNetworkCell alloc] initWithKey:key font:font alignment:alignment cut:cut marked:[key isEqual:@"mark"]];
}

/// What a column says of a request, and whether those are its server's words and not the window's own.
static NSString *wordsOf(NSString *key, MVRow *row, NSString *_Nullable told, BOOL *theirs) {
  NSDictionary *e = row.entry;
  if ([key isEqual:@"mark"]) return @"";
  if ([key isEqual:@"id"]) return row.key.length && !row.header ? [@"#" stringByAppendingString:row.key] : @"";
  if ([key isEqual:@"path"]) return pathOf(row);
  if ([key isEqual:@"method"]) return row.method ?: @"";
  if ([key isEqual:@"host"]) return MVNetworkHostOf(row);
  if ([key isEqual:@"type"]) return MVNetworkTypeOf(e, told, theirs);
  if ([key isEqual:@"size"]) return [e[@"bytes"] doubleValue] > 0 ? MVNetworkSize([e[@"bytes"] doubleValue]) : @"";
  if ([key isEqual:@"ms"]) return row.ends ?: @"";
  if ([key isEqual:@"at"]) return MVNetworkClock(e[@"at"], YES);
  if (MVNetworkPaused(e)) return MVWord(@"Paused");
  if (row.code) return row.code;
  return [e[@"inFlight"] boolValue] ? @"…" : [e[@"error"] length] ? MVWord(@"Failed")
                                                                  : @"";
}

void MVNetworkFillCell(MVNetworkCell *cell, NSString *key, MVRow *row, NSString *_Nullable told) {
  NSDictionary *e = row.entry;
  BOOL theirs = NO, path = [key isEqual:@"path"], status = [key isEqual:@"status"], mark = [key isEqual:@"mark"];
  NSString *text = wordsOf(key, row, told, &theirs);
  NSColor *hue = status ? MVNetworkStatusHue(e) : nil;
  NSColor *ink = status ? hue ?: MVInkColor() : path                  ? MVInkColor()
                                            : [key isEqual:@"method"] ? MVNetworkMethodInk(row.method)
                                                                      : MVQuietColor();
  [cell showWords:text ink:ink font:status ? statusFont(hue != nil) : cellFont(key) mark:mark && row.symbol ? MVSymbol(row.symbol, row.tint ?: MVQuietColor(), 11 * MVPaneTextScale(), NSFontWeightSemibold) : nil];
  cell.chip = hue && text.length;
  cell.theirs = theirs;
  if (path) {
    cell.aside = row.aside;
    // what it asked, where nothing that tells it apart is said there
    NSString *query = row.aside.length ? nil : urlOf(row).query;
    cell.query = query.length ? [@"?" stringByAppendingString:query] : nil;
  }
  // all of an address that a column cuts, where the pointer rests, all of a type its server named, and a time to the
  // millisecond
  NSString *tip = path || [key isEqual:@"host"] ? [e[@"url"] description] : [key isEqual:@"at"] ? MVNetworkClock(e[@"at"], NO)
                                                                        : theirs                ? (told ?: [e[@"mime"] description])
                                                                                                : nil;
  if (!(tip == cell.toolTip || [tip isEqual:cell.toolTip])) cell.toolTip = tip;
}

/// How many of a column's longest words are measured: letters are not each as wide, and measuring thousands of rows
/// would hold the main thread for what a person sees.
static const NSUInteger kMeasured = 24;

double MVNetworkFitWide(NSTableColumn *column, NSArray<MVRow *> *rows, NSString *_Nullable (^told)(MVRow *row)) {
  NSString *key = column.identifier;
  NSMutableSet<NSString *> *all = [NSMutableSet set];
  for (MVRow *row in rows) {
    BOOL theirs = NO;
    NSString *words = row.header ? @"" : wordsOf(key, row, told(row), &theirs);
    if ([key isEqual:@"path"] && row.aside.length) words = [words stringByAppendingFormat:@"  %@", row.aside];
    if (words.length) [all addObject:words];
  }
  NSArray<NSString *> *longest = [all.allObjects sortedArrayUsingComparator:^NSComparisonResult(NSString *a, NSString *b) {
    return [@(b.length) compare:@(a.length)];
  }];
  BOOL status = [key isEqual:@"status"];
  double words = roomOf([longest subarrayWithRange:NSMakeRange(0, MIN(longest.count, kMeasured))], status ? statusFont(YES) : cellFont(key)) + (status ? kChipSides : 0);
  return MIN(MAX(MAX(words, column.headerCell.cellSize.width), column.minWidth), column.maxWidth);
}
