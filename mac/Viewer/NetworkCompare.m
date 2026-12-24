// Two requests chosen in the Network window, compared: the parent reads both whole, finds what an agent's `read` with
// `diff=` finds, made off this Mac's main thread, and gives it in parts, hidden values hidden unless a person shows them.
// A sheet on the window sets them out: the two with when and how each ended, then a row for each place they differ, what
// it was beside what it is. What the app sent and got comes first; their headers, of which most change with each request,
// are counted and open by their arrow.
#import "NetworkCompare.h"
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkPane.h"
#import "Passes.h"
#import "Place.h"
#import "RowCopy.h"
#import "Words.h"

static NSString *const kSheet = @"networkCompare";
static const double kWide = 720, kTall = 460, kInset = 20;
static const double kPlaceWide = 190, kValueWide = 230, kCellInset = 4, kMostLines = 6;

/// A row: a part with the places in it that differ, or one such place. A side that lacks it has no value.
@interface MVCompareRow : NSObject
@property(nonatomic, copy) NSString *title;
@property(nonatomic, copy, nullable) NSString *was, *now, *help;
/// The two read alike, as what differs in them is hidden in both.
@property(nonatomic, readonly) BOOL hidden;
@property(nonatomic, copy, nullable) NSArray<MVCompareRow *> *held;
/// How many more differ than are listed.
@property(nonatomic) NSInteger more;
/// Each column's words as they stand unwrapped in its font, measured once: a column made wider or narrower asks every
/// row's height.
@property(nonatomic, readonly) NSMutableDictionary<NSArray *, NSValue *> *unwrapped;
@end

static NSString *const kHidden = @"Different, but hidden";

@implementation MVCompareRow
- (instancetype)init {
  if ((self = [super init])) _unwrapped = [NSMutableDictionary dictionary];
  return self;
}

- (NSString *)count {
  NSUInteger all = self.held.count + (NSUInteger)self.more;
  return !all ? MVWord(@"No difference") : all == 1 ? MVWord(@"1 difference")
                                                    : MVFormat(@"%@ differences", @[MVCount(all)]);
}

- (BOOL)hidden {
  return self.was && [self.was isEqual:self.now] && [self.was containsString:@"•••"];
}

- (NSString *)line {
  if (self.held) return [NSString stringWithFormat:@"%@  %@", self.title, self.count];
  if (!self.was && !self.now) return self.title;
  NSString *line = [NSString stringWithFormat:@"%@: %@ → %@", self.title, self.was ?: MVWord(@"Not there"), self.now ?: MVWord(@"Not there")];
  return self.hidden ? [NSString stringWithFormat:@"%@, %@", line, MVWord(kHidden)] : line;
}
@end

static NSArray<NSDictionary *> *listOf(id value) {
  return [value isKindOfClass:NSArray.class] ? value : @[];
}

static MVCompareRow *partRow(NSString *title, NSArray<MVCompareRow *> *held) {
  MVCompareRow *row = [MVCompareRow new];
  row.title = MVWord(title);
  row.held = held;
  return row;
}

/// Where two requests differ, in the window's words: the side it is on, and its path there as an agent's `path` has it.
static NSString *placeName(NSDictionary *one) {
  NSString *part = [one[@"in"] description], *at = [one[@"at"] description];
  if ([part isEqual:@"query"]) return at ?: @"";
  NSString *side = MVWord(@{@"address": @"Address", @"status": @"Status", @"request": @"Request"}[part] ?: @"Response");
  return at ? [NSString stringWithFormat:@"%@ · %@", side, at] : side;
}

static MVCompareRow *placeRow(NSDictionary *one) {
  MVCompareRow *row = [MVCompareRow new];
  row.title = placeName(one);
  row.was = [one[@"was"] description];
  row.now = [one[@"now"] description];
  if (row.hidden) row.help = MVWord(@"To see both, close this, turn on Show Real Values in More and compare again");
  return row;
}

/// Two bodies compared whole, by how long each is.
static MVCompareRow *bodyRow(NSDictionary *one) {
  MVCompareRow *row = [MVCompareRow new];
  row.title = MVWord([one[@"in"] isEqual:@"request"] ? @"Request body" : @"Response body");
  row.was = one[@"was"] ? MVNetworkSize([one[@"was"] doubleValue]) : nil;
  row.now = one[@"now"] ? MVNetworkSize([one[@"now"] doubleValue]) : nil;
  row.help = MVWord(@"At least one is not JSON, so the bodies were compared whole");
  return row;
}

/// How a request ended, in the list's own words: one that never had an answer failed, and lacks no status.
static NSString *endOf(id entry) {
  MVRow *row = MVNetworkRow([entry isKindOfClass:NSDictionary.class] ? entry : @{}, 0);
  return row.code ?: row.bad ? MVWord(@"Failed")
                             : @"";
}

static NSArray<MVCompareRow *> *rowsOf(NSDictionary *compared) {
  NSMutableArray<MVCompareRow *> *bodies = [NSMutableArray array], *query = [NSMutableArray array], *headers = [NSMutableArray array];
  for (NSDictionary *one in listOf(compared[@"differ"])) {
    MVCompareRow *row = placeRow(one);
    if ([one[@"in"] isEqual:@"status"]) {
      row.was = row.was ?: endOf(compared[@"was"]);
      row.now = row.now ?: endOf(compared[@"now"]);
    }
    [[one[@"in"] isEqual:@"query"] ? query : bodies addObject:row];
  }
  for (NSDictionary *one in listOf(compared[@"unlike"])) [bodies addObject:bodyRow(one)];
  for (NSDictionary *one in listOf(compared[@"headers"])) [headers addObject:placeRow(one)];
  NSInteger more = [compared[@"more"] integerValue];
  if (more > 0) {
    MVCompareRow *rest = [MVCompareRow new];
    rest.title = MVFormat(@"%@ more differ", @[MVCount((NSUInteger)more)]);
    [bodies addObject:rest];
  }
  MVCompareRow *first = partRow(@"Status and bodies", bodies);
  // the row that says how many more is none of them
  first.more = more > 0 ? more - 1 : 0;
  NSMutableArray<MVCompareRow *> *rows = [NSMutableArray arrayWithObject:first];
  if (query.count) [rows addObject:partRow(@"Query", query)];
  [rows addObject:partRow(@"Headers", headers)];
  return rows;
}

@interface MVCompareTable () <NSOutlineViewDataSource, NSOutlineViewDelegate, NSMenuItemValidation>
@end

@implementation MVCompareTable {
  NSArray<MVCompareRow *> *_rows;
}

static NSTableColumn *columnNamed(NSString *name, NSString *title, double wide) {
  NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:name];
  column.title = MVWord(title);
  column.width = wide;
  column.minWidth = 90;
  column.resizingMask = NSTableColumnAutoresizingMask | NSTableColumnUserResizingMask;
  return column;
}

- (instancetype)initWithCompared:(NSDictionary *)compared {
  if ((self = [super initWithFrame:NSMakeRect(0, 0, kWide - 2 * kInset, 200)])) {
    _rows = rowsOf(compared);
    _outline = [NSOutlineView new];
    _outline.identifier = @"networkCompareRows";
    _outline.accessibilityLabel = MVWord(@"Differences");
    for (NSTableColumn *column in @[columnNamed(@"place", @"Field", kPlaceWide), columnNamed(@"was", @"Earlier Request", kValueWide), columnNamed(@"now", @"Later Request", kValueWide)]) [_outline addTableColumn:column];
    _outline.outlineTableColumn = _outline.tableColumns.firstObject;
    _outline.style = NSTableViewStylePlain;
    _outline.backgroundColor = NSColor.clearColor;
    _outline.indentationPerLevel = 14;
    _outline.floatsGroupRows = NO;
    _outline.allowsMultipleSelection = YES;
    _outline.allowsColumnReordering = NO;
    _outline.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
    _outline.dataSource = self;
    _outline.delegate = self;
    _outline.menu = MVCopyMenu(self);
    NSScrollView *scroll = [[NSScrollView alloc] initWithFrame:self.bounds];
    scroll.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    scroll.documentView = _outline;
    scroll.drawsBackground = NO;
    scroll.borderType = NSLineBorder;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    [self addSubview:scroll];
    // the columns and what stands between them were wider than the list, whose right edge cut the later request's values
    [_outline sizeToFit];
    [_outline reloadData];
    for (MVCompareRow *part in _rows)
      if (part != _rows.lastObject) [_outline expandItem:part];
  }
  return self;
}

- (NSString *)lineAt:(NSInteger)at {
  MVCompareRow *row = [_outline itemAtRow:at];
  return row.line;
}

- (NSArray<NSString *> *)lines {
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (NSInteger at = 0; at < _outline.numberOfRows; at++) [lines addObject:[self lineAt:at]];
  return lines;
}

- (NSInteger)outlineView:(NSOutlineView *)outline numberOfChildrenOfItem:(nullable MVCompareRow *)item {
  return (NSInteger)(item ? item.held : _rows).count;
}

- (id)outlineView:(NSOutlineView *)outline child:(NSInteger)at ofItem:(nullable MVCompareRow *)item {
  return (item ? item.held : _rows)[(NSUInteger)at];
}

- (BOOL)outlineView:(NSOutlineView *)outline isItemExpandable:(MVCompareRow *)item {
  return item.held.count > 0;
}

- (nullable NSString *)textOf:(MVCompareRow *)row in:(NSString *)column {
  if ([column isEqual:@"place"]) return row.title;
  // a part says how many of it differ where its places say what they were
  if (row.held) return [column isEqual:@"was"] ? row.count : @"";
  if (!row.was && !row.now) return @"";
  if (row.hidden && [column isEqual:@"now"]) return [NSString stringWithFormat:@"%@\n%@", row.now, MVWord(kHidden)];
  return ([column isEqual:@"was"] ? row.was : row.now) ?: MVWord(@"Not there");
}

static NSFont *fontOf(MVCompareRow *row, NSString *column) {
  if (row.held) return [column isEqual:@"place"] ? MVPaneFont(11, NSFontWeightSemibold) : MVPaneDigits(11, NSFontWeightRegular);
  BOOL value = [column isEqual:@"was"] ? row.was != nil : [column isEqual:@"now"] && row.now != nil;
  return value ? MVPaneMono(11, NSFontWeightRegular) : MVPaneFont(11, NSFontWeightRegular);
}

- (nullable NSView *)outlineView:(NSOutlineView *)outline viewForTableColumn:(nullable NSTableColumn *)column item:(MVCompareRow *)row {
  NSString *name = column.identifier ?: @"place";
  NSTableCellView *cell = [outline makeViewWithIdentifier:name owner:self];
  if (!cell) {
    cell = [NSTableCellView new];
    cell.identifier = name;
    NSTextField *field = [NSTextField wrappingLabelWithString:@""];
    field.selectable = NO;
    field.maximumNumberOfLines = (NSInteger)kMostLines;
    field.cell.truncatesLastVisibleLine = YES;
    // a long value has no spaces to wrap at
    field.lineBreakMode = NSLineBreakByCharWrapping;
    // by its frame, its words from the top: constraints in each of a hundred cells took half the pass that shows the sheet
    cell.frame = NSMakeRect(0, 0, kValueWide, 2 * kCellInset);
    field.frame = NSMakeRect(0, 0, kValueWide, kCellInset);
    field.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [cell addSubview:field];
    cell.textField = field;
  }
  NSString *text = [self textOf:row in:name];
  BOOL value = !row.held && ([name isEqual:@"was"] ? row.was : [name isEqual:@"now"] ? row.now
                                                                                     : nil) != nil;
  cell.textField.stringValue = text ?: @"";
  cell.textField.font = fontOf(row, name);
  cell.textField.textColor = value || (row.held && [name isEqual:@"place"]) ? MVInkColor() : MVQuietColor();
  // the window's own words under a value are told from it, as Not there is
  if (row.hidden && [name isEqual:@"now"]) {
    NSMutableAttributedString *said = [cell.textField.attributedStringValue mutableCopy];
    [said addAttributes:@{NSFontAttributeName: MVPaneFont(11, NSFontWeightRegular), NSForegroundColorAttributeName: MVQuietColor()} range:NSMakeRange(row.now.length, said.length - row.now.length)];
    cell.textField.attributedStringValue = said;
  }
  cell.toolTip = row.help ?: value ? text
                                   : nil;
  return cell;
}

/// As many lines as its longest side takes, up to a few; the whole of a longer one is under the pointer, and Copy has it.
- (CGFloat)outlineView:(NSOutlineView *)outline heightOfRowByItem:(MVCompareRow *)row {
  double most = 0;
  for (NSTableColumn *column in outline.tableColumns) {
    NSString *name = column.identifier, *text = [self textOf:row in:name] ?: @"";
    NSFont *font = fontOf(row, name);
    double line = ceil(font.ascender - font.descender + font.leading);
    double room = column.width - ([name isEqual:@"place"] ? 2 * outline.indentationPerLevel : 0) - 2 * kCellInset;
    NSArray *key = @[name, font];
    NSSize whole = row.unwrapped[key] ? row.unwrapped[key].sizeValue : [text sizeWithAttributes:@{NSFontAttributeName: font}];
    row.unwrapped[key] = @(whole);
    if (whole.width > room) {
      NSMutableParagraphStyle *wraps = [NSMutableParagraphStyle new];
      wraps.lineBreakMode = NSLineBreakByCharWrapping;
      whole = [text boundingRectWithSize:NSMakeSize(room, CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin attributes:@{NSFontAttributeName: font, NSParagraphStyleAttributeName: wraps}].size;
    }
    most = MAX(most, MIN(ceil(whole.height), line * kMostLines));
  }
  return most + 2 * kCellInset;
}

- (void)outlineViewColumnDidResize:(NSNotification *)note {
  [NSAnimationContext beginGrouping];
  NSAnimationContext.currentContext.duration = 0;
  [_outline noteHeightOfRowsWithIndexesChanged:[NSIndexSet indexSetWithIndexesInRange:NSMakeRange(0, (NSUInteger)_outline.numberOfRows)]];
  [NSAnimationContext endGrouping];
}

- (void)copy:(id)sender {
  MVCopyRows(_outline, ^NSString *(NSInteger row) {
    return [self lineAt:row];
  });
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  return MVCopies(item, _outline);
}
@end

/// A sheet Esc closes, as Done does.
@interface MVCompareSheet : NSPanel
@end

@implementation MVCompareSheet
- (void)cancelOperation:(id)sender {
  [self.sheetParent endSheet:self];
}

- (void)done:(id)sender {
  [self.sheetParent endSheet:self];
}
@end

/// The two over their differences: which was first, what each asked, when, and how it ended.
static NSView *bothOf(NSDictionary *compared) {
  NSMutableArray<NSArray<NSView *> *> *rows = [NSMutableArray array];
  for (NSString *which in @[@"was", @"now"]) {
    NSDictionary *entry = [compared[which] isKindOfClass:NSDictionary.class] ? compared[which] : @{};
    MVRow *row = MVNetworkRow(entry, 0);
    NSTextField *name = MVText([which isEqual:@"was"] ? @"Earlier Request" : @"Later Request", MVStyleCallout);
    NSTextField *what = MVContentText(row.title, MVStyleStrong);
    what.lineBreakMode = NSLineBreakByTruncatingMiddle;
    what.toolTip = [entry[@"url"] description];
    [what setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [what setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSTextField *code = MVContentText(endOf(entry), MVStyleStrong), *took = MVContentText(row.ends ?: @"", MVStyleCallout);
    NSTextField *when = MVContentText(MVNetworkClock(entry[@"at"], NO), MVStyleCallout);
    for (NSTextField *figure in @[code, took, when]) figure.font = MVPaneDigits(12, figure == code ? NSFontWeightSemibold : NSFontWeightRegular);
    if (row.tint) code.textColor = row.tint;
    took.textColor = when.textColor = MVQuietColor();
    [rows addObject:@[name, what, when, code, took]];
  }
  NSGridView *grid = [NSGridView gridViewWithViews:rows];
  grid.columnSpacing = 14;
  grid.rowSpacing = 6;
  grid.rowAlignment = NSGridRowAlignmentFirstBaseline;
  for (NSInteger at = 3; at < 5; at++) [grid columnAtIndex:at].xPlacement = NSGridCellPlacementTrailing;
  [grid setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationVertical];
  return grid;
}

/// What no row says: how much longer the later took, and which body was compared only as far as it was saved.
static NSString *notesOf(NSDictionary *compared) {
  NSMutableArray<NSString *> *notes = [NSMutableArray array];
  NSDictionary *was = compared[@"was"], *now = compared[@"now"];
  if (was[@"ms"] && now[@"ms"] && ![was[@"inFlight"] boolValue] && ![now[@"inFlight"] boolValue]) {
    NSInteger by = [now[@"ms"] integerValue] - [was[@"ms"] integerValue];
    NSString *ms = [NSString stringWithFormat:@"%ld ms", (long)labs(by)];
    if (by) [notes addObject:MVFormat(by < 0 ? @"The later request took %@ less." : @"The later request took %@ longer.", @[ms])];
  }
  for (NSString *side in listOf(compared[@"unsure"])) [notes addObject:MVWord([side isEqual:@"request"] ? @"Only the saved part of the request body was compared." : @"Only the saved part of the response body was compared.")];
  return [notes componentsJoinedByString:@"\n"];
}

/// The sheet with the two, what no row says, their differences and Done, laid out and not yet shown.
static NSWindow *sheetOf(NSDictionary *compare, MVCompareTable *table) {
  MVCompareSheet *sheet = [[MVCompareSheet alloc] initWithContentRect:NSMakeRect(0, 0, kWide, kTall) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:YES];
  sheet.identifier = kSheet;
  sheet.title = MVWord(@"Differences");
  sheet.releasedWhenClosed = NO;
  sheet.contentMinSize = NSMakeSize(560, 320);
  [table setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  NSTextField *notes = MVContentText(notesOf(compare), MVStyleCallout);
  notes.textColor = MVQuietColor();
  notes.hidden = !notes.stringValue.length;
  NSButton *done = [NSButton buttonWithTitle:MVWord(@"Done") target:sheet action:@selector(done:)];
  done.identifier = @"networkCompareDone";
  done.keyEquivalent = @"\r";
  NSStackView *foot = [NSStackView stackViewWithViews:@[[NSView new], done]];
  NSStackView *column = MVPaneStack(@[bothOf(compare), notes, table, foot], 12);
  column.edgeInsets = NSEdgeInsetsMake(kInset, kInset, kInset, kInset);
  sheet.contentView = column;
  sheet.initialFirstResponder = table.outline;
  [column layoutSubtreeIfNeeded];
  return sheet;
}

@implementation MVNetworkPane (Compare)

/// Compare stands over the list while two are chosen, off with why where a capture kept nothing to compare.
- (void)sayCompare {
  _compare.hidden = _list.selectedKeys.count != 2;
  NSString *why = _compare.hidden ? nil : [self whyOff:kSheet on:nil];
  _compare.enabled = !why;
  _compare.toolTip = MVWord(why ?: @"Shows what differs between the two chosen requests");
}

- (void)compareChosen:(id)sender {
  [self act:kSheet on:nil];
}

/// The two chosen, the earlier as what was and the later as what is, as an agent asks `read id=<later> diff=<earlier>`.
- (void)compareChosen {
  NSArray<NSString *> *keys = _list.selectedKeys;
  if (keys.count != 2) return;
  NSInteger one = keys[0].integerValue, two = keys[1].integerValue;
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkCompare", @"id": @(MAX(one, two)), @"diff": @(MIN(one, two))} mutableCopy];
  if (_real) m[@"real"] = @YES;
  MVPaneSend(self, m);
}

/// Its rows here, the sheet they stand in laid out in a pass of its own, and shown in another: in one pass they held the
/// main thread for what a person sees as a hitch.
- (void)showCompare:(NSDictionary *)compare {
  MVCompareTable *table = [[MVCompareTable alloc] initWithCompared:compare];
  _comparing = table;
  __block NSWindow *sheet;
  __weak MVNetworkPane *weak = self;
  // another told meanwhile comes in its place, and a window closed meanwhile takes none
  BOOL (^wanted)(void) = ^BOOL {
    MVNetworkPane *pane = weak;
    return pane && pane->_comparing == table && pane->_homeShown;
  };
  MVInPasses(@[^{ if (wanted()) sheet = sheetOf(compare, table); }, ^{ if (wanted() && sheet) [weak showCompareSheet:sheet]; }]);
}

- (void)showCompareSheet:(NSWindow *)sheet {
  NSWindow *home = self.home;
  _comparing = nil;
  // one at a time: a new answer takes the place of the one before
  if ([home.attachedSheet.identifier isEqual:kSheet]) [home endSheet:home.attachedSheet];
  [home beginSheet:sheet completionHandler:nil];
}

@end
