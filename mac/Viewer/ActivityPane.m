// What an agent did on a device, as a person would tell it: runs of work, each a heading that opens to what was done,
// newest first, the newest open. Calls close together by one client are one run. What the device kept before stands as
// the pane opens; a search finds a call among thousands, and the keyboard and a screen reader reach each row.
#import "Activity.h"
#import "List.h"
#import "Place.h"
#import "Words.h"

enum { kKept = 5000,
       kMadeHere = 64 };
static const double kQuietMs = 20000, kRowHigh = 38;

/// One call, its words made once: a list of thousands draws them, and a search reads them, without saying them again.
@interface MVCall : NSObject
@property(nonatomic) double at, end;
@property(nonatomic) BOOL failed;
@property(nonatomic, copy) NSString *title, *line, *says, *client, *found;
@end

@implementation MVCall
@end

/// Calls close together by one client, under a heading.
@interface MVRun : NSObject
@property(nonatomic) NSMutableArray<MVCall *> *calls;
@property(nonatomic) NSUInteger failed;
@property(nonatomic, copy) NSString *client;
@end

@implementation MVRun
@end

/// A time of day as this Mac sets one out, to the second.
static NSString *clockOf(double ms) {
  static NSDateFormatter *clock;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    clock = [NSDateFormatter new];
    clock.locale = NSLocale.autoupdatingCurrentLocale;
    clock.dateStyle = NSDateFormatterNoStyle;
    clock.timeStyle = NSDateFormatterMediumStyle;
  });
  return [clock stringFromDate:[NSDate dateWithTimeIntervalSince1970:ms / 1000]];
}

/// How long a call took, in the unit a person reads it in.
static NSString *tookOf(double ms) {
  if (ms < 1000) return MVFormat(@"%@ ms", @[MVCount((NSUInteger)round(ms))]);
  return ms < 60000 ? MVFormat(@"%@ s", @[MVFigure(ms / 1000, 1)]) : MVFormat(@"%@ min", @[MVFigure(ms / 60000, 1)]);
}

/// A call as the parent tells it: what it did, in its words or the tool's, at what, and why it failed.
static MVCall *callOf(NSDictionary *told) {
  MVCall *call = [MVCall new];
  call.at = [told[@"at"] doubleValue];
  double ms = [told[@"ms"] doubleValue];
  call.end = call.at + ms;
  call.failed = ![told[@"ok"] boolValue];
  // what it did names what it touched as the app does: `Tapped Settings` keeps its Settings
  NSString *did = MVSentence([told[@"said"] isKindOfClass:NSString.class] ? told[@"said"] : @"");
  if ([told[@"on"] isKindOfClass:NSString.class] && [told[@"on"] length]) did = [NSString stringWithFormat:@"%@ “%@”", did, told[@"on"]];
  // a mark is drawn, and a person who cannot see it hears the word
  call.title = call.failed ? MVFormat(@"Failed: %@", @[did]) : did;
  NSString *when = clockOf(call.at), *took = tookOf(ms), *failure = [told[@"failure"] isKindOfClass:NSString.class] ? MVWord(told[@"failure"]) : nil;
  call.line = failure.length ? [NSString stringWithFormat:@"%@ · %@", failure, when] : [NSString stringWithFormat:@"%@ · %@", when, took];
  NSMutableArray<NSString *> *heard = [NSMutableArray arrayWithObject:call.title];
  if (failure.length) [heard addObject:failure];
  [heard addObjectsFromArray:@[when, MVFormat(@"Took %@", @[took])]];
  call.says = [heard componentsJoinedByString:@", "];
  call.client = [told[@"client"] isKindOfClass:NSString.class] ? told[@"client"] : @"";
  call.found = MVFolded([@[call.title, call.line, call.client] componentsJoinedByString:@" "]);
  return call;
}

/// A call's words with each app the device lists by its name: `Launched dev.appdyno.fixture` reads Launched appdyno
/// fixture. Words of no dot are an element's, and stay.
static void nameApps(MVCall *call, NSDictionary<NSString *, NSString *> *names) {
  NSMutableArray<NSString *> *words = [[call.title componentsSeparatedByString:@" "] mutableCopy];
  NSCharacterSet *around = [NSCharacterSet characterSetWithCharactersInString:@"“”\",;:"];
  for (NSUInteger i = 0; i < words.count; i++) {
    NSString *bare = [words[i] stringByTrimmingCharactersInSet:around];
    NSString *name = [bare containsString:@"."] ? names[bare] : nil;
    if (name) words[i] = [words[i] stringByReplacingOccurrencesOfString:bare withString:name];
  }
  NSString *named = [words componentsJoinedByString:@" "];
  if ([named isEqual:call.title]) return;
  call.says = [call.says stringByReplacingOccurrencesOfString:call.title withString:named];
  call.title = named;
  call.found = MVFolded([@[call.title, call.line, call.client] componentsJoinedByString:@" "]);
}

static NSArray<MVCall *> *callsOf(NSArray *told) {
  NSMutableArray<MVCall *> *calls = [NSMutableArray arrayWithCapacity:told.count];
  for (id one in told)
    if ([one isKindOfClass:NSDictionary.class]) [calls addObject:callOf(one)];
  return calls;
}

@implementation MVActivityPane {
  NSMutableArray<MVCall *> *_calls;
  /// The device's apps by their ids, as the Apps pane is told them: a call names an app by its name.
  NSDictionary<NSString *, NSString *> *_names;
  NSArray<MVRun *> *_runs;
  /// What the list shows, a run or a call a row, top first.
  NSArray *_rows;
  /// The runs a person opened or closed, by the time of their first call: the newest stands open until they say.
  NSMutableDictionary<NSNumber *, NSNumber *> *_toggled;
  NSSearchField *_search;
  MVKeyTable *_table;
  NSView *_none, *_card, *_slack;
  NSTextField *_noMatch;
  /// Calls whose words are being made off the main thread, and a pass that lists them is due.
  NSUInteger _making;
  BOOL _due;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _calls = [NSMutableArray array];
    _runs = _rows = @[];
    _toggled = [NSMutableDictionary dictionary];
    _search = [NSSearchField new];
    _search.identifier = @"activitySearch";
    _search.placeholderString = MVWord(@"Search");
    _search.accessibilityLabel = MVWord(@"Search the calls");
    _search.target = self;
    _search.action = @selector(searched:);
    _none = MVEmptyCard(@"clock.arrow.circlepath", @"Nothing yet. Ask an AI client to use this device: each thing it does is listed here, newest first.");
    _noMatch = MVPaneNote(@"");
    MVHoldContent(_noMatch);
    _table = [MVKeyTable new];
    _table.headerView = nil;
    _table.style = NSTableViewStylePlain;
    _table.rowHeight = kRowHigh;
    _table.intercellSpacing = NSZeroSize;
    _table.backgroundColor = NSColor.clearColor;
    _table.floatsGroupRows = YES;
    _table.gridStyleMask = NSTableViewGridNone;
    _table.accessibilityLabel = MVWord(@"AI Client");
    [_table addTableColumn:[[NSTableColumn alloc] initWithIdentifier:@"call"]];
    _table.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;
    _table.dataSource = (id<NSTableViewDataSource>)self;
    _table.delegate = (id<NSTableViewDelegate>)self;
    _table.target = self;
    _table.action = @selector(clicked:);
    __weak MVActivityPane *weak = self;
    // Return or Space on a heading opens or closes it, as a click does
    _table.onKey = ^BOOL(NSString *key) {
      return [key isEqual:@"open"] && [weak toggleAt:weak.chosenRow];
    };
    NSScrollView *scroll = [NSScrollView new];
    scroll.documentView = _table;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    scroll.drawsBackground = NO;
    _card = MVCardInset(scroll, 4, 0);
    [_card setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    // what takes the room where no call is listed, as the list's card does where one is
    _slack = [NSView new];
    [_slack setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    MVPaneFill(self, @[_search, _none, _noMatch, _card, _slack], 10);
    [self list];
  }
  return self;
}

- (NSInteger)chosenRow {
  return _table.selectedRow;
}

/// Calls the parent told, oldest first: the first telling holds what the device kept before. Many are said off the main
/// thread, as two thousand of them said here held it; a few are said here, in the pass they came in.
- (void)add:(NSDictionary *)message {
  NSArray *told = [message[@"calls"] isKindOfClass:NSArray.class] ? message[@"calls"] : @[];
  if (told.count <= kMadeHere && !_making) return [self take:callsOf(told)];
  _making++;
  __weak MVActivityPane *weak = self;
  // one queue, so that tellings are listed in the order they came
  static dispatch_queue_t saying;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    saying = dispatch_queue_create("activity", dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));
  });
  dispatch_async(saying, ^{
    NSArray<MVCall *> *calls = callsOf(told);
    dispatch_async(dispatch_get_main_queue(), ^{
      MVActivityPane *pane = weak;
      if (!pane) return;
      pane->_making--;
      [pane take:calls];
    });
  });
}

- (void)take:(NSArray<MVCall *> *)calls {
  if (_names.count)
    for (MVCall *call in calls) nameApps(call, _names);
  [_calls addObjectsFromArray:calls];
  // a session of hours keeps its newest: the oldest go
  if (_calls.count > kKept) [_calls removeObjectsInRange:NSMakeRange(0, _calls.count - kKept)];
  if (_due) return;
  // the calls of a pass are listed once, after it
  _due = YES;
  dispatch_async(dispatch_get_main_queue(), ^{
    self->_due = NO;
    [self group];
    [self list];
  });
}

/// Calls close together by one client are a run: a pause of 20 s from the end of the one before, or another client, begins one.
- (void)group {
  // the run that stood open as the newest stays open where a person has a row of it chosen
  MVRun *was = _runs.lastObject;
  id chosen = _table.selectedRow >= 0 && (NSUInteger)_table.selectedRow < _rows.count ? keyOf(_rows[_table.selectedRow]) : nil;
  if (was && chosen && [was.calls indexOfObjectIdenticalTo:chosen] != NSNotFound && !_toggled[@(was.calls.firstObject.at)]) _toggled[@(was.calls.firstObject.at)] = @([self isOpen:was]);
  NSMutableArray<MVRun *> *runs = [NSMutableArray array];
  MVRun *run;
  double end = 0;
  for (MVCall *call in _calls) {
    if (!run || call.at - end > kQuietMs || ![call.client isEqual:run.client]) {
      run = [MVRun new];
      run.calls = [NSMutableArray array];
      run.client = call.client;
      [runs addObject:run];
      end = 0;
    }
    [run.calls addObject:call];
    run.failed += call.failed;
    end = MAX(end, call.end);
  }
  _runs = runs;
}

- (BOOL)isOpen:(MVRun *)run {
  NSNumber *said = _toggled[@(run.calls.firstObject.at)];
  return said ? said.boolValue : run == _runs.lastObject;
}

- (void)searched:(id)sender {
  [self list];
}

/// The rows a search leaves, each run open on its calls that match: all of them, newest first, with none.
- (void)list {
  NSString *sought = MVFolded([_search.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]);
  NSMutableArray *rows = [NSMutableArray array];
  for (MVRun *run in _runs.reverseObjectEnumerator) {
    BOOL whole = !sought.length || [MVFolded(run.client) containsString:sought];
    NSArray<MVCall *> *shown = whole ? run.calls : [run.calls filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(MVCall *call, __unused id b) {
                                                                return [call.found containsString:sought];
                                                              }]];
    if (!shown.count) continue;
    [rows addObject:run];
    if (sought.length || [self isOpen:run]) [rows addObjectsFromArray:shown.reverseObjectEnumerator.allObjects];
  }
  [self showRows:rows];
  _none.hidden = _calls.count > 0;
  _search.hidden = _card.hidden = !_none.hidden;
  _slack.hidden = !_card.hidden;
  _noMatch.hidden = rows.count || !_calls.count;
  _noMatch.stringValue = MVFormat(@"No call matches “%@”.", @[_search.stringValue]);
}

/// A row by what it shows: a call by itself, and a run, made anew each pass, by its first call.
static id keyOf(id row) {
  return [row isKindOfClass:MVRun.class] ? ((MVRun *)row).calls.firstObject : row;
}

static NSUInteger rowOf(NSArray *rows, id row) {
  id key = keyOf(row);
  return row ? [rows indexOfObjectPassingTest:^BOOL(id one, __unused NSUInteger at, __unused BOOL *stop) {
    return keyOf(one) == key && [one class] == [row class];
  }]
             : NSNotFound;
}

/// The rows anew, with the row chosen still chosen and the row at the top of a list scrolled down still there: calls that
/// come stand above it, and would push what a person reads away.
- (void)showRows:(NSArray *)rows {
  id chosen = _table.selectedRow >= 0 && (NSUInteger)_table.selectedRow < _rows.count ? _rows[_table.selectedRow] : nil;
  NSRect seen = _table.visibleRect;
  NSInteger top = NSMinY(seen) > 0 ? [_table rowAtPoint:NSMakePoint(1, NSMinY(seen) + kRowHigh)] : -1;
  id kept = top >= 0 && (NSUInteger)top < _rows.count ? _rows[top] : nil;
  double into = kept ? NSMinY(seen) - NSMinY([_table rectOfRow:top]) : 0;
  _rows = rows;
  [_table reloadData];
  NSUInteger at = rowOf(rows, chosen);
  if (at != NSNotFound) [_table selectRowIndexes:[NSIndexSet indexSetWithIndex:at] byExtendingSelection:NO];
  else [_table deselectAll:nil];
  at = rowOf(rows, kept);
  if (at != NSNotFound) [_table scrollPoint:NSMakePoint(0, NSMinY([_table rectOfRow:(NSInteger)at]) + into)];
}

- (void)clicked:(id)sender {
  [self toggleAt:_table.clickedRow];
}

/// A heading opens or closes its run, and a person's say stays as calls come.
- (BOOL)toggleAt:(NSInteger)at {
  if (at < 0 || (NSUInteger)at >= _rows.count || ![_rows[at] isKindOfClass:MVRun.class]) return NO;
  MVRun *run = _rows[at];
  _toggled[@(run.calls.firstObject.at)] = @(![self isOpen:run]);
  [self list];
  return YES;
}

- (NSInteger)numberOfRowsInTableView:(NSTableView *)table {
  return (NSInteger)_rows.count;
}

/// A heading as tall as a call: a table gives its group rows a height of their own, which its two lines overran.
- (CGFloat)tableView:(NSTableView *)table heightOfRow:(NSInteger)at {
  return kRowHigh;
}

- (BOOL)tableView:(NSTableView *)table isGroupRow:(NSInteger)at {
  return [_rows[at] isKindOfClass:MVRun.class];
}

- (NSTableRowView *)tableView:(NSTableView *)table rowViewForRow:(NSInteger)at {
  return [MVRowView new];
}

- (NSView *)tableView:(NSTableView *)table viewForTableColumn:(NSTableColumn *)column row:(NSInteger)at {
  MVActivityCell *cell = [table makeViewWithIdentifier:@"activityRow" owner:self] ?: [MVActivityCell new];
  id row = _rows[at];
  if ([row isKindOfClass:MVCall.class]) {
    MVCall *call = row;
    [cell showTitle:call.title line:call.line end:nil mark:call.failed ? MVSymbol(@"xmark.octagon.fill", MVRed(), 13, NSFontWeightRegular) : nil heading:NO says:call.says];
    cell.onPress = nil;
    return cell;
  }
  MVRun *run = row;
  BOOL open = [self isOpen:run] || _search.stringValue.length;
  NSString *title = run.client.length ? run.client : MVWord(@"An AI client");
  NSString *from = clockOf(run.calls.firstObject.at), *to = clockOf(run.calls.lastObject.end);
  NSString *line = [from isEqual:to] ? from : [NSString stringWithFormat:@"%@ – %@", from, to];
  if (run.failed) line = [NSString stringWithFormat:@"%@ · %@", line, MVFormat(@"%@ failed", @[MVCount(run.failed)])];
  NSString *count = run.calls.count == 1 ? MVWord(@"1 call") : MVFormat(@"%@ calls", @[MVCount(run.calls.count)]);
  NSString *says = [@[title, count, line, MVWord(open ? @"open" : @"closed")] componentsJoinedByString:@", "];
  [cell showTitle:title line:line end:count mark:MVSymbol(open ? @"chevron.down" : @"chevron.right", MVQuietColor(), 10, NSFontWeightSemibold) heading:YES says:says];
  __weak MVActivityPane *weak = self;
  cell.onPress = ^{
    MVActivityPane *pane = weak;
    [pane toggleAt:(NSInteger)[pane->_rows indexOfObjectIdenticalTo:run]];
  };
  return cell;
}

- (void)showApps:(NSDictionary *)message {
  NSMutableDictionary<NSString *, NSString *> *names = [NSMutableDictionary dictionary];
  for (NSDictionary *app in [message[@"apps"] isKindOfClass:NSArray.class] ? message[@"apps"] : @[])
    if ([app isKindOfClass:NSDictionary.class] && [app[@"id"] isKindOfClass:NSString.class] && [app[@"name"] isKindOfClass:NSString.class] && [app[@"name"] length])
      names[app[@"id"]] = app[@"name"];
  if ([names isEqual:_names]) return;
  _names = names;
  // the calls listed before the device named its apps
  for (MVCall *call in _calls) nameApps(call, names);
  [self list];
}

- (NSUInteger)lines {
  return _rows.count;
}

- (NSPoint)firstLinePoint {
  NSRect row = [_table rectOfRow:0];
  return [_table convertPoint:NSMakePoint(NSMidX(row), NSMidY(row)) toView:nil];
}

- (NSArray<NSString *> *)rowsSeen {
  NSMutableArray<NSString *> *seen = [NSMutableArray array];
  for (NSInteger at = 0; at < (NSInteger)_rows.count; at++) [seen addObject:((MVActivityCell *)[_table viewAtColumn:0 row:at makeIfNecessary:YES]).shownWords];
  return seen;
}

- (NSString *)firstLine {
  MVActivityCell *cell = _rows.count ? [_table viewAtColumn:0 row:0 makeIfNecessary:YES] : nil;
  return [cell.shownWords componentsSeparatedByString:@"\n"].firstObject ?: @"";
}

@end
