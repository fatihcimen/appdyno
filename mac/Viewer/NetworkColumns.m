// The Network window's list, a column at a time: what each column is called and how wide it stands, what a row sorts by
// in it, and the words and the mark its cell shows. The table that holds them is NetworkTable.m.
#import "NetworkColumns.h"
#import "Choices.h"
#import "NetworkOwn.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// Each column: the key it sorts by, its name, how wide it starts, may become and may grow, whether its figures stand
/// right, and the list's width it comes at; the mark's own is as wide as the list has marks. The mark of how a request stands leads, then what tells it apart at a glance:
/// its number, how it was answered, and where it went, the path with whatever room the others leave. Beside a request
/// open its start stands yet, as what came before it is what is looked for there; its number and its host are in its card.
typedef struct {
  const char *key, *title;
  double wide, least, most;
  BOOL right;
  double room;
} MVColumn;
static const MVColumn kColumns[] = {
    {"mark", "", 24, 0, 0, NO, 0},
    {"id", "ID", 52, 36, 90, NO, 900},
    {"status", "Status", 52, 44, 120, NO, 0},
    {"method", "Method", 58, 46, 120, NO, 0},
    {"path", "Path", 260, 160, 10000, NO, 0},
    {"host", "Host", 150, 100, 400, NO, 900},
    {"at", "Started", 84, 80, 140, YES, 600},
    {"ms", "Duration", 72, 52, 140, YES, 0},
    {"size", "Size", 64, 44, 140, YES, 720},
    {"type", "Type", 58, 40, 200, NO, -1},
    {"timeline", "Timeline", 180, 80, 600, NO, 1080},
};

enum { kColumnCount = sizeof kColumns / sizeof kColumns[0] };
/// What a column's words begin in from its edge, as the name over them does; and a status's, which its chip stands about.
static const double kWordsIn = 2, kChipIn = 5, kChipSides = 2 * kChipIn;

/// One a person added, in a list of any width: they asked for it.
static const MVColumn kOwn = {"", "", 120, 60, 600, NO, 0};

static const MVColumn *columnOf(NSString *key) {
  for (NSUInteger i = 0; i < kColumnCount; i++)
    if ([key isEqual:@(kColumns[i].key)]) return &kColumns[i];
  return &kOwn;
}

NSArray<NSString *> *MVNetworkColumnKeys(void) {
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  for (NSUInteger i = 0; i < kColumnCount; i++) [keys addObject:@(kColumns[i].key)];
  return keys;
}

double MVNetworkColumnRoom(NSString *key) {
  return columnOf(key)->room;
}

NSString *MVNetworkColumnName(NSString *key) {
  return MVNetworkOwnField(key) ? MVNetworkOwnName(key) : MVWord(@(columnOf(key)->title));
}

double MVNetworkColumnStart(NSString *key) {
  return columnOf(key)->wide;
}

double MVNetworkWordsIn(NSString *key) {
  return [key isEqual:@"status"] ? kChipIn : columnOf(key)->right ? 0
                                                                  : kWordsIn;
}

BOOL MVNetworkColumnStays(NSString *key) {
  return [key isEqual:@"mark"] || [key isEqual:@"path"];
}

/// How much of the ink every other row's ground has, and a group's row's.
static const double kStripeAlpha = 0.04, kBandAlpha = 0.08;
/// The columns' names: their size, and how high the row they stand in is.
static const double kNameSize = 11, kNamesHigh = 26;
/// What the system leaves past the end of a column's name.
static const double kNameEnd = 2;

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
  return widest + MVNetworkFigureEnd;
}

static NSURL *_Nullable urlOf(MVRow *row) {
  return [NSURL URLWithString:MVNetworkPlain(row.entry[@"url"])];
}

/// An address's query from its `?` to its end, as it is written: a hidden value in it stands as its dots.
static NSString *_Nullable queryOf(id _Nullable address) {
  if (![address isKindOfClass:NSString.class]) return nil;
  NSString *sent = [address componentsSeparatedByString:@"#"][0];
  NSUInteger from = [sent rangeOfString:@"?"].location;
  return from == NSNotFound || from + 1 == sent.length ? nil : [sent substringFromIndex:from];
}

NSString *MVNetworkHostOf(MVRow *row) {
  return row.host ?: @"";
}

NSString *MVNetworkEndpointOf(MVRow *row) {
  if ([row.entry[@"endpoint"] isKindOfClass:NSString.class]) return row.entry[@"endpoint"];
  NSURL *url = urlOf(row);
  if (!url.host) return @"";
  return [NSString stringWithFormat:@"%@ %@%@", row.method ?: @"CONNECT", MVNetworkHostOf(row), url.path.length ? url.path : @"/"];
}

double MVNetworkOwnMs(MVRow *row) {
  NSDictionary *e = row.entry;
  return !e[@"ms"] || [e[@"inFlight"] boolValue] || MVNetworkPaused(e) || [row.ends isEqual:@"—"] ? -1 : [e[@"ms"] doubleValue];
}

/// A part of a date by its place in it, and less than none where no figures stand there.
static NSInteger figuresAt(const char *text, NSUInteger from, NSUInteger many) {
  NSInteger all = 0;
  for (NSUInteger i = from; i < from + many; i++) {
    if (text[i] < '0' || text[i] > '9') return -1;
    all = all * 10 + text[i] - '0';
  }
  return all;
}

/// When a date as the parent writes it is, `2026-12-19T16:00:15.812Z`, in milliseconds from 1970. By its figures: a
/// date formatter takes 25 ms for the 5,000 a list may have.
static double momentOf(NSString *_Nullable at) {
  const char *text = [at isKindOfClass:NSString.class] ? at.UTF8String : NULL;
  if (!text || strlen(text) != 24 || text[10] != 'T' || text[23] != 'Z') return NAN;
  NSInteger year = figuresAt(text, 0, 4), month = figuresAt(text, 5, 2), day = figuresAt(text, 8, 2), hour = figuresAt(text, 11, 2), minute = figuresAt(text, 14, 2), second = figuresAt(text, 17, 2), rest = figuresAt(text, 20, 3);
  if (MIN(MIN(MIN(year, month), MIN(day, hour)), MIN(MIN(minute, second), rest)) < 0) return NAN;
  // the days since 1970, by a year that begins in March: a leap day then ends one
  NSInteger from = month > 2 ? year : year - 1, along = (153 * (month > 2 ? month - 3 : month + 9) + 2) / 5 + day - 1;
  NSInteger days = from * 365 + from / 4 - from / 100 + from / 400 + along - 719468;
  return (((double)days * 24 + (double)hour) * 60 + (double)minute) * 60000 + (double)second * 1000 + (double)rest;
}

MVNetworkSpan MVNetworkSpanOf(MVRow *row) {
  NSDictionary *e = row.entry;
  BOOL open = [e[@"inFlight"] boolValue] || MVNetworkPaused(e);
  return (MVNetworkSpan){momentOf(e[@"at"]), open ? MAX(0, [e[@"ms"] doubleValue]) : MAX(0, MVNetworkOwnMs(row)), open};
}

/// Its path, which ends in its file's name, as the pane's list has it, or a count's words where it went to no address.
static NSString *pathOf(MVRow *row) {
  NSURL *url = urlOf(row);
  if (!url.host) return row.title ?: @"";
  return url.path.length ? url.path : @"/";
}

/// How much of a path only leads to what tells it apart, as `/v2/` does in most of a list's: all before its last part
/// that is no id, `orders/81` of `/v2/orders/81`. The endpoint has `{id}` where the path has one.
static NSUInteger leadOf(NSString *path, NSString *_Nullable endpoint) {
  NSArray<NSString *> *parts = [path componentsSeparatedByString:@"/"];
  // its method and host stand where the path has nothing yet, before its first slash; its operation ends it
  NSArray<NSString *> *named = [[endpoint componentsSeparatedByString:@" · "].firstObject componentsSeparatedByString:@"/"];
  if (named.count != parts.count) named = nil;
  NSUInteger last = parts.count;
  while (last-- > 1)
    if (parts[last].length && ![named[last] isEqual:@"{id}"]) return [[parts subarrayWithRange:NSMakeRange(0, last)] componentsJoinedByString:@"/"].length + 1;
  return 0;
}

NSString *MVNetworkLeadHost(MVRow *row) {
  return urlOf(row).host ? row.host : nil;
}

BOOL MVNetworkMarked(MVRow *row) {
  return row.symbol && !row.spins;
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
static double leastOf(NSString *key) {
  double words = [key isEqual:@"status"] ? roomOf(@[@"000", MVWord(@"Failed"), MVWord(@"Paused")], statusFont(YES)) + kChipSides : [key isEqual:@"type"] ? roomOf(MVNetworkTypeWords(), cellFont(key))
                                                                                                                                                         : 0;
  return MAX(columnOf(key)->least * MVPaneTextScale(), words);
}

NSString *MVNetworkTypeKey(MVRow *row) {
  return [NSString stringWithFormat:@"%@ %@", row.key, row.entry[@"url"]];
}

@implementation MVNetworkTableView
- (void)keyDown:(NSEvent *)event {
  unichar c = event.charactersIgnoringModifiers.length ? [event.charactersIgnoringModifiers characterAtIndex:0] : 0;
  if ((c == NSRightArrowFunctionKey || c == NSLeftArrowFunctionKey) && self.onTurn && self.onTurn(c == NSRightArrowFunctionKey)) return;
  NSString *key = @{@13: @"open", @3: @"open", @27: @"escape", @32: @"keep", @(NSDeleteCharacter): @"delete"}[@(c)];
  if (key && self.onKey) return self.onKey(key);
  _moves = c == NSUpArrowFunctionKey || c == NSDownArrowFunctionKey;
  [super keyDown:event];
  _moves = NO;
}

/// A first press, in a window that is not in front, chooses the row wherever it lands, as one on its words does: between
/// two columns there is only the row's own view, which leaves such a press to bring the window forward alone.
- (NSView *)hitTest:(NSPoint)point {
  NSView *hit = [super hitTest:point];
  for (NSView *view = hit; view && view != self; view = view.superview) {
    if ([view isKindOfClass:NSTableCellView.class]) return hit;
    if ([view isKindOfClass:NSTableRowView.class]) return self;
  }
  return hit;
}

/// Every other row faintly striped over the page, and a group's row on a band over its requests: each where the table has
/// the row, as a group's is not as high as a request. Closed endpoints, each a line of the list, are striped as requests
/// are. Past the last one the page is left plain: stripes with nothing in them read as rows that did not load.
- (void)drawBackgroundInClipRect:(NSRect)clip {
  NSRange rows = [self rowsInRect:clip];
  for (NSUInteger row = rows.location; row < NSMaxRange(rows); row++) {
    BOOL heads = self.bands && self.bands((NSInteger)row);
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

static void addColumn(NSTableView *table, NSString *key) {
  const MVColumn *is = columnOf(key);
  NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:key];
  column.title = MVNetworkOwnField(key) ? MVNetworkOwnName(key) : is->title[0] ? MVWord(@(is->title))
                                                                               : @"";
  // all of a path, whose name over the list may be cut
  column.headerToolTip = MVNetworkOwnField(key)[@"name"];
  // the mark's may be of no width, less than the system has a column of be
  column.minWidth = 0;
  column.width = is->wide;
  // the path alone follows the list's width: the others stand as wide as a person left them
  column.resizingMask = [key isEqual:@"mark"] ? NSTableColumnNoResizing : NSTableColumnUserResizingMask | ([key isEqual:@"path"] ? NSTableColumnAutoresizingMask : 0);
  // when each began and how long it took have columns of their own to sort by
  if (![@[@"mark", @"timeline"] containsObject:key]) column.sortDescriptorPrototype = [NSSortDescriptor sortDescriptorWithKey:key ascending:![@[@"size", @"ms"] containsObject:key]];
  if (is->right) column.headerCell.alignment = NSTextAlignmentRight;
  // the mark's has no name to see
  if (!column.title.length) column.headerCell.accessibilityLabel = MVWord(@"Mark");
  [table addTableColumn:column];
}

void MVNetworkAddColumns(NSTableView *table) {
  for (NSString *key in MVNetworkColumnKeys()) addColumn(table, key);
  MVNetworkSizeColumns(table, MVPaneTextScale());
}

void MVNetworkSetOwnColumns(NSTableView *table, NSArray<NSString *> *keys) {
  for (NSTableColumn *column in [table.tableColumns copy])
    if (MVNetworkOwnField(column.identifier) && ![keys containsObject:column.identifier]) [table removeTableColumn:column];
  double scale = MVPaneTextScale();
  for (NSString *key in keys) {
    if ([table tableColumnWithIdentifier:key]) continue;
    addColumn(table, key);
    NSTableColumn *column = table.tableColumns.lastObject;
    column.maxWidth = kOwn.most * scale;
    column.minWidth = leastOf(key);
    column.width = kOwn.wide * scale;
  }
  MVNetworkNameColumns(table);
}

/// The quiet ink of a column's name. The system blends the row of them with what is behind it, which in dark lights the
/// ink up to a shade under the main one: there it is thinner by as much.
static NSColor *nameInk(void) {
  return [NSColor colorWithName:nil
                dynamicProvider:^NSColor *(NSAppearance *look) {
                  return MVIsDark(look) && !MVStrongContrast() ? [MVQuietColor() colorWithAlphaComponent:0.75] : MVQuietColor();
                }];
}

void MVNetworkNameColumns(NSTableView *table) {
  NSString *by = table.sortDescriptors.firstObject.key;
  for (NSTableColumn *column in table.tableColumns) {
    BOOL sorts = [column.identifier isEqual:by];
    NSTableHeaderCell *cell = column.headerCell;
    NSMutableParagraphStyle *line = [NSMutableParagraphStyle new];
    line.alignment = cell.alignment;
    line.lineBreakMode = NSLineBreakByTruncatingTail;
    // over the figures it names: a header ends its words 2 points in by itself
    if (line.alignment == NSTextAlignmentRight) line.tailIndent = kNameEnd - MVNetworkFigureEnd;
    if ([column.identifier isEqual:@"status"]) line.firstLineHeadIndent = kChipIn - kWordsIn;
    cell.font = MVPaneFont(kNameSize, sorts ? NSFontWeightSemibold : NSFontWeightMedium);
    cell.attributedStringValue = [[NSAttributedString alloc] initWithString:cell.stringValue attributes:@{NSFontAttributeName: cell.font, NSForegroundColorAttributeName: sorts ? MVInkColor() : nameInk(), NSParagraphStyleAttributeName: line}];
  }
  table.headerView.needsDisplay = YES;
}

/// The columns' names in a row of their own, a little higher than a request's.
static void sizeNames(NSTableView *table) {
  MVNetworkNameColumns(table);
  NSRect names = table.headerView.frame;
  names.size.height = round(kNamesHigh * MVPaneTextScale());
  table.headerView.frame = names;
  [table.enclosingScrollView tile];
}

void MVNetworkSizeColumns(NSTableView *table, double grown) {
  double scale = MVPaneTextScale();
  sizeNames(table);
  for (NSTableColumn *column in table.tableColumns) {
    NSString *key = column.identifier;
    // the mark's is as wide as the list has marks
    if ([key isEqual:@"mark"]) continue;
    double least = leastOf(key);
    double width = column.width * grown;
    column.minWidth = 0;
    column.maxWidth = MAX(columnOf(key)->most * scale, least);
    column.minWidth = least;
    column.width = MIN(MAX(width, least), column.maxWidth);
  }
}

void MVNetworkDrawGroups(NSTableView *table) {
  [table enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, __unused NSInteger at) {
    NSView *group = view.numberOfColumns ? [view viewAtColumn:0] : nil;
    if ([group isKindOfClass:MVNetworkGroupCell.class]) group.needsDisplay = YES;
  }];
}

id MVNetworkSortValue(MVRow *row, NSString *key, NSString *_Nullable told) {
  NSDictionary *e = row.entry;
  if (MVNetworkOwnField(key)) return told ?: @"";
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
  if ([key isEqual:@"timeline"]) return [[MVNetworkSpanCell alloc] initWithKey:key font:font alignment:NSTextAlignmentLeft cut:NSLineBreakByTruncatingTail marked:NO];
  NSLineBreakMode cut = [key isEqual:@"path"] || [key isEqual:@"host"] ? NSLineBreakByTruncatingMiddle : NSLineBreakByTruncatingTail;
  NSTextAlignment alignment = columnOf(key)->right ? NSTextAlignmentRight : NSTextAlignmentLeft;
  return [[MVNetworkCell alloc] initWithKey:key font:font alignment:alignment cut:cut marked:[key isEqual:@"mark"]];
}

/// What a column says of a request, and whether those are its server's words and not the window's own.
static NSString *wordsOf(NSString *key, MVRow *row, NSString *_Nullable told, BOOL *theirs) {
  NSDictionary *e = row.entry;
  if ([key isEqual:@"mark"] || [key isEqual:@"timeline"]) return @"";
  if (MVNetworkOwnField(key)) {
    *theirs = told != nil;
    return told ?: @"";
  }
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
  if ([e[@"inFlight"] boolValue]) return [e[@"kind"] isKindOfClass:NSString.class] ? MVWord(@"Live") : @"…";
  return [e[@"error"] length] ? MVWord(@"Failed") : @"";
}

void MVNetworkFillCell(MVNetworkCell *cell, NSString *key, MVRow *row, NSString *_Nullable told) {
  NSDictionary *e = row.entry;
  BOOL theirs = NO, path = [key isEqual:@"path"], status = [key isEqual:@"status"], mark = [key isEqual:@"mark"];
  NSString *text = wordsOf(key, row, told, &theirs);
  NSColor *hue = status ? MVNetworkStatusHue(e) : nil;
  NSColor *ink = status ? hue ?: MVInkColor() : path                  ? MVInkColor()
                                            : [key isEqual:@"method"] ? MVNetworkMethodInk(row.method)
                                                                      : MVQuietColor();
  [cell showWords:text ink:ink font:status ? statusFont(hue != nil) : cellFont(key) mark:mark && MVNetworkMarked(row) ? MVSymbol(row.symbol, row.tint ?: MVQuietColor(), 11 * MVPaneTextScale(), NSFontWeightSemibold) : nil];
  cell.chip = hue && text.length;
  cell.broken = status && MVNetworkBroke(e);
  cell.theirs = theirs;
  if (path) {
    cell.aside = row.aside;
    cell.kept = row.kept;
    cell.noted = [row.mark[@"note"] length] > 0;
    // what it asked, where nothing that tells it apart is said there
    cell.query = row.aside.length ? nil : queryOf(e[@"url"]);
    cell.lead = urlOf(row).host ? leadOf(text, [e[@"endpoint"] isKindOfClass:NSString.class] ? e[@"endpoint"] : nil) : 0;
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

double MVNetworkFitWide(NSTableColumn *column, NSArray<MVRow *> *rows, BOOL hosts, NSString *_Nullable (^told)(MVRow *row)) {
  NSString *key = column.identifier;
  NSMutableSet<NSString *> *all = [NSMutableSet set];
  for (MVRow *row in rows) {
    BOOL theirs = NO;
    NSString *words = row.header ? @"" : wordsOf(key, row, told(row), &theirs);
    if ([key isEqual:@"path"] && hosts) words = [MVNetworkLeadHost(row) ?: @"" stringByAppendingString:words];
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
