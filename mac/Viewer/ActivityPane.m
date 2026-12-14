// What an agent did on a device, as a person would tell it: runs of work in an outline, each a row that opens to what was
// done, newest first, the newest open. Calls close together by one client are one run. What the device kept before
// stands as the pane opens; a search finds a call among thousands, Copy takes a run or a call, and the keyboard and a
// screen reader reach each row.
#import "Activity.h"
#import "Outline.h"
#import "Place.h"
#import "Toast.h"
#import "Window.h"
#import "Words.h"

enum { kKept = 5000,
       kMadeHere = 64 };
static const double kQuietMs = 20000, kRowHigh = 38;

@interface MVActivityPane () <NSMenuDelegate, NSMenuItemValidation>
@end

/// A run by its first call: it stays the run it is as calls come after it.
static NSString *runKey(MVRun *run) {
  return [@"run " stringByAppendingString:run.calls.firstObject.key];
}

@implementation MVActivityPane {
  NSMutableArray<MVCall *> *_calls;
  /// The device's apps by their ids, as the Apps pane is told them: a call names an app by its name.
  NSDictionary<NSString *, NSString *> *_names;
  NSArray<MVRun *> *_runs;
  /// What each row of the outline stands for, a run or a call, by its key.
  NSDictionary<NSString *, id> *_byKey;
  /// The newest run as the list last showed it, and that run again while it stands open because the pane opened it: it
  /// closes as a newer one comes, unless a person closed it and opened it again, or has a row of it chosen.
  NSString *_newest, *_opened;
  /// How many calls the pane has taken: each is known by its number among them.
  NSUInteger _taken;
  NSSearchField *_search;
  MVOutline *_outline;
  NSView *_none, *_card, *_slack;
  NSTextField *_noMatch;
  /// Calls whose words are being made off the main thread, and a pass that lists them is due.
  NSUInteger _making;
  BOOL _due;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _calls = [NSMutableArray array];
    _runs = @[];
    _byKey = @{};
    _search = [NSSearchField new];
    _search.identifier = @"activitySearch";
    _search.placeholderString = MVWord(@"Search");
    _search.accessibilityLabel = MVWord(@"Search the calls");
    _search.target = self;
    _search.action = @selector(searched:);
    _none = MVEmptyCard(@"clock.arrow.circlepath", @"Nothing yet. Ask an AI client to use this device: each thing it does is listed here, newest first.");
    _noMatch = MVPaneNote(@"");
    MVHoldContent(_noMatch);
    _outline = [MVOutline new];
    _outline.rowHeight = kRowHigh;
    _outline.accessibilityLabel = MVWord(@"AI Client");
    __weak MVActivityPane *weak = self;
    _outline.viewFor = ^NSView *(MVOutlineRow *row) {
      return [weak cellFor:row] ?: [NSView new];
    };
    NSMenu *menu = [NSMenu new];
    menu.delegate = self;
    _outline.outlineView.menu = menu;
    _card = MVCardInset(_outline, 4, 0);
    [_card setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    // what takes the room where no call is listed, as the list's card does where one is
    _slack = [NSView new];
    [_slack setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    MVPaneFill(self, @[_search, _none, _noMatch, _card, _slack], 10);
    [self list];
  }
  return self;
}

/// Calls the parent told, oldest first: the first telling holds what the device kept before. Many are said off the main
/// thread, as two thousand of them said here held it; a few are said here, in the pass they came in.
- (void)add:(NSDictionary *)message {
  NSArray *told = [message[@"calls"] isKindOfClass:NSArray.class] ? message[@"calls"] : @[];
  if (told.count <= kMadeHere && !_making) return [self take:MVCallsOf(told)];
  _making++;
  __weak MVActivityPane *weak = self;
  // one queue, so that tellings are listed in the order they came
  static dispatch_queue_t saying;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    saying = dispatch_queue_create("activity", dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));
  });
  dispatch_async(saying, ^{
    NSArray<MVCall *> *calls = MVCallsOf(told);
    dispatch_async(dispatch_get_main_queue(), ^{
      MVActivityPane *pane = weak;
      if (!pane) return;
      pane->_making--;
      [pane take:calls];
    });
  });
}

- (void)take:(NSArray<MVCall *> *)calls {
  for (MVCall *call in calls) {
    call.key = [NSString stringWithFormat:@"%lu", (unsigned long)++_taken];
    if (_names.count) MVNameApps(call, _names);
  }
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

- (void)searched:(id)sender {
  _outline.filter = [_search.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  [self showState];
}

/// The runs on the outline's rows, newest first, each over its calls, newest first: a search finds a call by its title or
/// its line, and a run whole by its client.
- (void)list {
  NSMutableArray<MVOutlineRow *> *rows = [NSMutableArray arrayWithCapacity:_runs.count];
  NSMutableDictionary<NSString *, id> *byKey = [NSMutableDictionary dictionaryWithCapacity:_calls.count + _runs.count];
  for (MVRun *run in _runs.reverseObjectEnumerator) {
    NSMutableArray<MVOutlineRow *> *calls = [NSMutableArray arrayWithCapacity:run.calls.count];
    for (MVCall *call in run.calls.reverseObjectEnumerator) {
      [calls addObject:[MVOutlineRow rowKeyed:call.key title:call.title detail:call.line symbol:nil]];
      byKey[call.key] = call;
    }
    MVOutlineRow *heading = [MVOutlineRow rowKeyed:runKey(run) title:MVRunClient(run) detail:MVRunLine(run) symbol:nil];
    heading.children = calls;
    byKey[heading.key] = run;
    [rows addObject:heading];
  }
  _byKey = byKey;
  [self keepingPlace:^{
    self->_outline.rows = rows;
    [self openNewest];
  }];
  [self showState];
}

/// The newest run opens as it comes, and the one that stood open before it, if the pane opened it, closes: unless a row
/// of it is chosen, or a person closed it and opened it again, which makes it theirs.
- (void)openNewest {
  NSString *newest = _runs.count ? runKey(_runs.lastObject) : nil;
  NSMutableSet<NSString *> *open = [_outline.expanded mutableCopy];
  if (_opened && ![open containsObject:_opened]) _opened = nil;
  if (newest == _newest || [newest isEqual:_newest]) return;
  NSString *before = _opened;
  _newest = newest;
  _opened = nil;
  if (before && ![self isChosenIn:before]) [open removeObject:before];
  if (newest && ![open containsObject:newest]) {
    [open addObject:newest];
    _opened = newest;
  }
  if (![open isEqual:_outline.expanded]) _outline.expanded = open;
}

- (BOOL)isChosenIn:(NSString *)key {
  NSString *chosen = _outline.selected.key;
  MVRun *run = _byKey[key];
  id call = chosen ? _byKey[chosen] : nil;
  return [chosen isEqual:key] || (call && [run isKindOfClass:MVRun.class] && [run.calls containsObject:call]);
}

/// Rows told anew with the row at the top of a list scrolled down still there: calls that come stand above it, and would
/// push what a person reads away.
- (void)keepingPlace:(dispatch_block_t)tell {
  NSOutlineView *view = _outline.outlineView;
  NSRect seen = view.visibleRect;
  NSInteger top = NSMinY(seen) > 0 ? [view rowAtPoint:NSMakePoint(NSMidX(seen), NSMinY(seen) + 1)] : -1;
  NSString *kept = top >= 0 ? ((MVOutlineRow *)[view itemAtRow:top]).key : nil;
  CGFloat into = kept ? NSMinY(seen) - NSMinY([view rectOfRow:top]) : 0;
  tell();
  if (!kept) return;
  // what came stands above it: it is at the row it was or after
  NSInteger rows = view.numberOfRows;
  for (NSInteger i = 0; i < rows; i++) {
    NSInteger at = (top + i) % rows;
    if (![((MVOutlineRow *)[view itemAtRow:at]).key isEqual:kept]) continue;
    [view scrollPoint:NSMakePoint(0, NSMinY([view rectOfRow:at]) + into)];
    return;
  }
}

- (void)showState {
  _none.hidden = _calls.count > 0;
  _search.hidden = _card.hidden = !_none.hidden;
  _slack.hidden = !_card.hidden;
  _noMatch.hidden = _outline.shown || !_calls.count;
  _noMatch.stringValue = MVFormat(@"No call matches “%@”.", @[_search.stringValue]);
}

/// A row as it is drawn: a call, its mark where it failed; or the heading of a run, which a screen reader presses to open
/// or close it, as the triangle does.
- (nullable NSView *)cellFor:(MVOutlineRow *)row {
  NSOutlineView *view = _outline.outlineView;
  MVActivityCell *cell = [view makeViewWithIdentifier:@"activityRow" owner:nil] ?: [MVActivityCell new];
  id told = _byKey[row.key];
  cell.onPress = nil;
  if ([told isKindOfClass:MVCall.class]) {
    MVCall *call = told;
    [cell showTitle:call.title line:call.line end:nil mark:call.failed ? MVSymbol(@"xmark.octagon.fill", MVRed(), 13, NSFontWeightRegular) : nil heading:NO says:call.says];
    return cell;
  }
  if (![told isKindOfClass:MVRun.class]) return nil;
  MVRun *run = told;
  NSString *title = MVRunClient(run), *line = MVRunLine(run), *count = MVRunCount(run);
  [cell showTitle:title line:line end:count mark:nil heading:YES says:[@[title, count, line] componentsJoinedByString:@", "]];
  __weak MVActivityCell *drawn = cell;
  __weak NSOutlineView *outline = view;
  cell.onPress = ^{
    NSInteger at = [outline rowForView:drawn];
    id item = at >= 0 ? [outline itemAtRow:at] : nil;
    if (!item) return;
    if ([outline isItemExpanded:item]) [outline collapseItem:item];
    else [outline expandItem:item];
  };
  return cell;
}

#pragma mark - Copy

/// What an item is for: the row its menu opened on, or in the menu bar the row chosen.
- (nullable id)toldFor:(nullable NSMenuItem *)item {
  NSOutlineView *view = _outline.outlineView;
  NSInteger at = item.menu == view.menu && view.clickedRow >= 0 ? view.clickedRow : view.selectedRow;
  return at >= 0 && at < view.numberOfRows ? _byKey[((MVOutlineRow *)[view itemAtRow:at]).key] : nil;
}

/// The menu of the row it opens on: Copy Run on a run's heading, Copy Call on a call, Edit › Copy's twin.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  [menu removeAllItems];
  NSOutlineView *view = _outline.outlineView;
  id told = view.clickedRow >= 0 ? _byKey[((MVOutlineRow *)[view itemAtRow:view.clickedRow]).key] : nil;
  if (!told) return;
  NSMenuItem *copy = [[NSMenuItem alloc] initWithTitle:MVWord([told isKindOfClass:MVRun.class] ? @"Copy Run" : @"Copy Call") action:@selector(copy:) keyEquivalent:@"c"];
  copy.target = self;
  [menu addItem:copy];
}

/// A run with its calls, or a call, as its rows say them, to paste in a note or a report.
- (void)copy:(nullable id)sender {
  id told = [self toldFor:[sender isKindOfClass:NSMenuItem.class] ? sender : nil];
  if (!told) return;
  MVCopyText([told isKindOfClass:MVRun.class] ? MVRunText(told) : MVCallText(told), MVPlaceBoard());
  MVToast(self.window, MVWord(@"Copied"), nil, nil);
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  return item.action != @selector(copy:) || [self toldFor:item] != nil;
}

#pragma mark - what the window and a test read

- (void)showApps:(NSDictionary *)message {
  NSMutableDictionary<NSString *, NSString *> *names = [NSMutableDictionary dictionary];
  for (NSDictionary *app in [message[@"apps"] isKindOfClass:NSArray.class] ? message[@"apps"] : @[])
    if ([app isKindOfClass:NSDictionary.class] && [app[@"id"] isKindOfClass:NSString.class] && [app[@"name"] isKindOfClass:NSString.class] && [app[@"name"] length])
      names[app[@"id"]] = app[@"name"];
  if ([names isEqual:_names]) return;
  _names = names;
  // the calls listed before the device named its apps
  for (MVCall *call in _calls) MVNameApps(call, names);
  [self list];
}

- (NSUInteger)lines {
  return _outline.shown;
}

- (NSPoint)firstLinePoint {
  NSOutlineView *view = _outline.outlineView;
  NSRect triangle = view.numberOfRows ? [view frameOfOutlineCellAtRow:0] : NSZeroRect;
  return [view convertPoint:NSMakePoint(NSMidX(triangle), NSMidY(triangle)) toView:nil];
}

- (NSArray<NSString *> *)rowsSeen {
  NSOutlineView *view = _outline.outlineView;
  NSMutableArray<NSString *> *seen = [NSMutableArray array];
  for (NSInteger at = 0; at < view.numberOfRows; at++) [seen addObject:((MVActivityCell *)[view viewAtColumn:0 row:at makeIfNecessary:YES]).shownWords];
  return seen;
}

- (NSString *)firstLine {
  NSOutlineView *view = _outline.outlineView;
  MVActivityCell *cell = view.numberOfRows ? [view viewAtColumn:0 row:0 makeIfNecessary:YES] : nil;
  return [cell.shownWords componentsSeparatedByString:@"\n"].firstObject ?: @"";
}

@end
