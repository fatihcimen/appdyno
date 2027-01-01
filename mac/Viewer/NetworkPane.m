// The Network pane: the app's requests as `capture_network` gives them, by the capture that op keeps for the device, so
// an agent's and this pane's are one. It fills a window of its own, under a toolbar of what acts on the whole capture:
// the requests in columns, and the one chosen beside them or under them. What a way does is said where a capture starts,
// in the card that holds Start; what failed stays at the pane's foot until it is read. The parent offers only the ways
// this device has, a proxy only where one is set already: no window sets a proxy.
#import "NetworkPane.h"
#import "Choices.h"
#import "Defaults.h"
#import "NetworkColumns.h"
#import "NetworkOwn.h"
#import "NetworkRuns.h"
#import "NetworkSources.h"
#import "NetworkSpread.h"
#import "NetworkWhere.h"
#import "Passes.h"
#import "Place.h"
#import "Present.h"
#import "Toast.h"
#import "Words.h"

/// What the parts over and under the list have at their sides: the list and what it opens reach the window's edges.
static const double kInset = 14, kNoteWide = 1200, kAnswerWide = 640;
static NSString *const kFresh = @"network";

static NSString *const kBodiesKept = @"networkBodies";

/// The list and what it opens, on one ground: one line parts them, of the ink that parts everything on it.
@interface MVPaneSplit : NSSplitView
@end

@implementation MVPaneSplit
- (NSColor *)dividerColor {
  return MVRule(0.14);
}

/// None where nothing is open beside the list: AppKit draws a hidden divider where it stood last, over the rows.
- (void)drawDividerInRect:(NSRect)rect {
  if (!self.subviews.lastObject.hidden && self.subviews.count > 1) [super drawDividerInRect:rect];
}
@end

/// The names the parent said, each a string; none where it said none.
static NSArray<NSString *> *namesOf(id said) {
  if (![said isKindOfClass:NSArray.class]) return @[];
  return [said filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(id one, __unused NSDictionary *bindings) {
                 return [one isKindOfClass:NSString.class];
               }]];
}

@implementation MVNetworkPane

@synthesize onSend = _onSend, watching = _watching, answer = _answer;
@dynamic rules;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _entries = _told = _found = @[];
    _windows = [NSMutableDictionary dictionary];
    __weak MVNetworkPane *weak = self;
    [self makeBar];
    _begin = MVPlacePrimary(@"Start", @"networkBegin", self, @selector(go:));
    _way = [NSPopUpButton new];
    _way.identifier = @"networkWay";
    _way.accessibilityLabel = MVWord(@"Way to capture");
    _way.target = self;
    _way.action = @selector(wayChosen:);
    _filter.onChange = ^{
      [weak sifted];
    };
    _filter.onLeave = ^BOOL(BOOL toFound) {
      return [weak leaveSearch:toFound];
    };
    _note = MVPaneNote(@"");
    _note.maximumNumberOfLines = 0;
    MVHoldContent(_note);
    MVWrapsAtItsWidth(_note, kNoteWide);
    [_note setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _listHead = MVInsetIn([NSView new], _note, NSEdgeInsetsMake(2, kInset, 6, kInset));
    _keptLine = [MVNetworkKept new];
    _keptLine.onDrop = ^(NSDictionary *control) {
      MVPaneSend(weak, control);
    };
    // the row takes the column's width as a view's own priority, which outlasts its leaving the column and coming back
    [_note setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [self makeCard];
    _answer = [MVAnswerView new];
    MVToastAbove(_answer);
    _answer.widest = kAnswerWide;
    _answer.edgeInsets = NSEdgeInsetsMake(0, kInset, kInset, kInset);
    _list = [MVNetworkTable new];
    _list.onSelect = ^(MVRow *row) {
      [weak showDetail:row.key];
      [weak sayCompare];
    };
    _list.onSize = ^{
      // before its rows are laid out anew: after, they were laid out twice in the pass
      [weak keepLine];
      [weak fitBar];
      // in passes of their own, the sidebar's button and the sidebar: another width in this one laid the rows out twice too
      MVInPasses(@[^{
                     [weak takeTextSize];
                   },
                   ^{
                     [weak fitSources];
                   }]);
    };
    _list.own.onAsk = ^(NSArray<NSDictionary *> *columns, NSArray<NSNumber *> *ids) {
      MVPaneSend(weak, @{@"op": @"control", @"name": @"networkCells", @"columns": columns, @"ids": ids});
    };
    _list.onKey = ^(NSString *key) {
      if ([key isEqual:@"escape"]) [weak leave];
      if ([key isEqual:@"open"]) [weak detailAct:@"networkRequestWindow"];
      if ([key isEqual:@"copy"]) [weak copyChosen];
      MVNetworkPane *pane = weak;
      if (pane && [key isEqual:@"keep"]) [pane turnKept:pane->_list.selectedKeys];
    };
    _list.rowActions = ^(MVRow *row) {
      return [weak actionsOn:row];
    };
    _list.rowMenu = [NSMenu new];
    _list.rowMenu.delegate = self;
    _scope = [[MVNetworkScope alloc] initWithFilter:_filter list:_list];
    MVNetworkArrange(_scope.arranging, self);
    _scope.onAct = ^(NSString *name) {
      [weak choose:name];
    };
    _conditions = [[MVNetworkWhereBar alloc] initWithFilter:_filter];
    _conditions.onAsk = ^NSView * {
      return [weak placeToAsk];
    };
    _conditions.whyOff = ^NSString * {
      return [weak whyNoAsk];
    };
    _conditions.onKept = ^{
      [weak keptChanged];
    };
    _scope.conditions = _conditions;
    _spread = [[MVNetworkSpread alloc] initWithFilter:_filter];
    _conditions.onRange = ^{
      [weak focusSpread];
    };
    // the list beside what is open of the request chosen, or over it, the line between them a person's to move
    [self readLayout];
    _split = [MVPaneSplit new];
    _split.vertical = YES;
    _split.dividerStyle = NSSplitViewDividerStyleThin;
    _split.delegate = self;
    // in a view of its own, which the split moves more than once as a request opens: the list, its columns and their cells
    // take the last of those widths alone
    [_split addSubview:MVInsetIn([NSView new], _list, NSEdgeInsetsZero)];
    MVToastColumn(_split.subviews[0], 12);
    [_split setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    // with no list, what is left goes under it all, and the answer stands at the pane's foot
    _slack = [self makeNone];
    _rulesSaid = @[];
    [self makeMenu];
    // the card that starts a capture, and the iPhone's under it, over the scope bar, which with its note stands right on
    // the list
    _column = MVPaneFill([self makeSources], @[_keptLine, _cardPlace, _scope, _conditions, _spread, _listHead, _split, _slack, _answer], 10);
    for (NSView *row in @[_scope, _conditions, _spread]) [_column setCustomSpacing:0 afterView:row];
    [_column setCustomSpacing:0 afterView:_listHead];
    [self makeRoot];
    [self takeDrops];
    [self layOut];
  }
  return self;
}

/// Where a capture starts, and what there is to say while none lists a request: Start under the words, and under it the
/// way, where the device has more than one, and what to keep.
- (void)makeCard {
  _bodies = MVCheckbox(MVWord(@"Keep headers and bodies"), self, @selector(bodiesChosen:));
  _bodies.identifier = @"networkBodies";
  // the least a pointer is sure to land on, its row as tall
  [_bodies.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  _bodies.toolTip = MVWord(@"Keeps each request's headers and text bodies until a new capture or a clear");
  // on unless a person turned it off: a request's detail is what one opens it for
  _bodies.state = [MVDefaults() objectForKey:kBodiesKept] && ![MVDefaults() boolForKey:kBodiesKept] ? NSControlStateValueOff : NSControlStateValueOn;
  _agent = MVContentText(MVFormat(@"Or ask your AI agent: %@", @[[NSString stringWithFormat:@"“%@”", MVWord(@"Connect my iPhone to the proxy.")]]), MVStyleCallout);
  _agent.textColor = MVQuietColor();
  _agent.identifier = @"networkAskAgent";
  _agent.hidden = YES;
  _card = [[MVEmptyState alloc] initWithName:@"networkRoom" symbol:kFresh acts:@[_begin, _way, _bodies, _agent] inPane:NO];
  _cardTitle = _card.title;
  _cardWords = _card.words;
  _cardPlace = _card.room;
}

/// What is done to the whole capture, behind the pane's own button, and in the Network menu as well: each by the name the
/// parent takes it by. A HAR file is opened and saved from File, while the window is key.
- (void)makeMenu {
  _menu = [NSMenu new];
  _menu.autoenablesItems = YES;
  for (NSMenuItem *item in MVNetworkMoreItems(self)) [_menu addItem:item];
  [_menu addItem:NSMenuItem.separatorItem];
  [_menu addItem:MVNetworkBarItem(@"networkWay", self)];
}

- (void)setWatching:(BOOL)watching {
  if (watching == _watching) return;
  _watching = watching;
  MVPaneWatch(self, @"network", watching, nil);
  [self keepTime];
}

/// The time gone ticks only while a person sees it, in its window, and is said as it comes back to be seen. The
/// Inspector's summary says since when, which a second does not change: it ticked there, closed or covered, for nothing.
- (void)keepTime {
  BOOL ticks = _watching && _capturing && MVSeen(self);
  if (ticks == (_tick != nil)) return;
  [_tick invalidate];
  __weak MVNetworkPane *weak = self;
  _tick = ticks ? [NSTimer scheduledTimerWithTimeInterval:1
                                                  repeats:YES
                                                    block:^(__unused NSTimer *timer) {
                                                      // ordered out with no change of what covers it, as a test's window behind
                                                      // goes, it stops at its next second, saying nothing
                                                      MVNetworkPane *pane = weak;
                                                      if (pane && MVSeen(pane)) [pane sayState];
                                                      else [pane keepTime];
                                                    }]
                : nil;
  if (ticks) [self sayState];
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  [self keepTime];
}

- (void)choose:(NSString *)name {
  // the groups are this window's, kept while it is open: none, or each host's, endpoint's or action's under its row, all
  // sorted as the list is
  if ([name hasPrefix:@"networkSort"]) return [_list sortBy:[name substringFromIndex:@"networkSort".length].lowercaseString];
  for (MVNetworkGrouping by = MVNetworkGroupingNone; by <= MVNetworkGroupingAct; by++)
    if ([name isEqual:MVNetworkGroupingName(by)]) {
      _scope.grouping = _list.grouping = by;
      return;
    }
  if ([name isEqual:@"networkRules"]) return [self turnRules];
  if ([name isEqual:@"networkNew"]) return [self writeNew];
  if ([name isEqual:@"networkCondition"]) return [_conditions writeFor:nil];
  if ([name isEqual:@"networkSpread"]) return [self turnSpread];
  if ([name isEqual:@"networkLayout"]) return [self turnLayout];
  if ([name isEqual:@"networkSidebar"]) return [self toggleSidebar:nil];
  if ([name isEqual:@"networkFold"]) return [_list closeAll:!_list.allClosed];
  if ([name isEqual:@"networkGo"]) return [self go:nil];
  if ([name isEqual:@"networkRead"]) return [self readAgain:nil];
  if ([name hasPrefix:@"networkPhone"]) return [self phoneChosen:name];
  // what is done to the request chosen, or to the two chosen, as its card does it
  if ([MVNetworkDeedNames() containsObject:name]) return [self detailAct:name];
  if (![self acts:name]) return;
  if ([name isEqual:@"networkSave"]) return [self saveHar];
  if (![name isEqual:@"networkReal"]) return [self send:name];
  BOOL hides = _real;
  if (hides) [self hideReal];
  else self.real = YES;
  [self showDetail:_list.selected.key];
  // each request open in a window of its own is asked for again, as it was sent or hidden
  if (!hides) [self askRequests];
  [self followRequests];
}

- (BOOL)real {
  return _real;
}

/// The parent's `network`, and the answer of a start or a stop.
- (void)show:(NSDictionary *)m {
  if ([m[@"op"] isEqual:@"answer"]) {
    if ([m[@"sent"] isKindOfClass:NSNumber.class]) _sent = m;
    // an editor waiting on what it sent hears its own request's answer and no other, and says itself why it was refused
    BOOL refused = m[@"ok"] && [self editorAnswered:m] && ![m[@"ok"] boolValue];
    // said once: where it can be taken back in the line that offers it, else in the foot
    [self foot:refused || [self offersBack:m] || [self saysStop:m] ? @{} : m];
    if (_fileAlone && m[@"ok"]) [self heardOfFile:m];
    // a rule that waits hears the answer that names its own Save, and no other: a speed set, or a scenario, is none
    if (m[@"ok"] && [m[@"turn"] isKindOfClass:NSNumber.class]) [_rules answered:[m[@"ok"] boolValue] turn:[m[@"turn"] integerValue]];
    if (m[@"ok"]) [self startAnswered:m];
    [self offerGo];
    return;
  }
  // what is told of one request goes to the cards that show it, beside the list and in windows of their own: nothing
  // else of the pane changes
  if ([m[@"detail"] isKindOfClass:NSDictionary.class] || [m[@"messages"] isKindOfClass:NSDictionary.class] || [m[@"held"] isKindOfClass:NSDictionary.class] || [m[@"repeat"] isKindOfClass:NSDictionary.class] || [m[@"compare"] isKindOfClass:NSDictionary.class]) return [self tellRequests:m];
  if ([m[@"runs"] isKindOfClass:NSDictionary.class]) return [_runs show:m[@"runs"]];
  if ([m[@"cells"] isKindOfClass:NSDictionary.class]) return [_list showCells:m[@"cells"]];
  if (m[@"phone"]) return [self showPhone:m[@"phone"]];
  if ([m[@"copy"] isKindOfClass:NSString.class]) {
    MVCopyText(m[@"copy"], MVPlaceBoard());
    MVToast(_copyAt ?: _home, MVWord(!_keeps ? @"Copied without headers or body. They were not saved." : m[@"bodiless"] ? @"Copied without the body. It was not saved as it was sent."
                                                                                                                        : @"Copied"),
            nil, nil);
    return;
  }
  // a rule made of a request opens in its form, for a person to set; and which requests the form's rule would take
  if ([m[@"form"] isKindOfClass:NSDictionary.class] || [m[@"rule"] isKindOfClass:NSString.class]) return [self fillRule:m];
  if ([m[@"trying"] isKindOfClass:NSDictionary.class]) return [_rules showTrying:m[@"trying"]];
  // a HAR's requests hold the list in place of the capture's, which the next whole state takes back
  if ([m[@"har"] isKindOfClass:NSString.class]) return [self showHarList:m];
  // told by itself of a file; what was found in a capture that runs comes with its list
  if ([m[@"inside"] isKindOfClass:NSArray.class] && !m[@"capturing"]) return [self showInside:m];
  // what is kept, told by itself as it changes: the list and all that is said of its capture stand
  if (m[@"pins"] && !m[@"capturing"]) return [self showPins:m];
  if (m[@"marks"] && !m[@"capturing"]) return [self showMarks:m];
  BOOL hadHar = _har != nil, hadFile = self.ofFile;
  if (m[@"capturing"]) [self showHar:nil];
  NSString *capturing = [m[@"capturing"] isKindOfClass:NSString.class] ? m[@"capturing"] : nil;
  if (m[@"capturing"]) _kept = !capturing && [m[@"kept"] boolValue];
  _keeps = (capturing || _kept) && [m[@"bodies"] boolValue];
  if ([m[@"rules"] isKindOfClass:NSArray.class] || !capturing) [_rules show:_rulesSaid = [m[@"rules"] isKindOfClass:NSArray.class] ? m[@"rules"] : @[]];
  if ([m[@"throttle"] isKindOfClass:NSString.class]) [self showThrottle:m[@"throttle"]];
  else if (!capturing) [self showThrottle:@"full"];
  if (m[@"throttle"] || !capturing) _throttleBy = [m[@"throttleBy"] isKindOfClass:NSString.class] ? m[@"throttleBy"] : nil;
  if (m[@"capturing"]) _endedBy = [m[@"endedBy"] isKindOfClass:NSString.class] ? m[@"endedBy"] : nil;
  if (m[@"capturing"]) _lost = [m[@"lost"] boolValue];
  if (m[@"capturing"]) _capturedBy = capturing && [m[@"by"] isKindOfClass:NSString.class] ? m[@"by"] : nil;
  // set by an agent, or in another window, since this one was last told: said once, and to a screen reader
  if ([m[@"elsewhere"] boolValue]) [self foot:@{@"ok": @YES, @"text": @"The rules or the speed were changed elsewhere"}];
  if (m[@"strict"] || m[@"unmatched"] || !capturing) [_rules showStrict:_strictSaid = [m[@"strict"] boolValue] unmatched:_unmatchedSaid = [m[@"unmatched"] isEqual:@"fail"]];
  // the project's scenarios come with each list, and while no capture runs, with the one whose rules hold
  if (m[@"entries"] || m[@"scenarios"]) [_rules showScenarios:_scenariosSaid = namesOf(m[@"scenarios"]) chosen:_scenarioSaid = [m[@"scenario"] isKindOfClass:NSString.class] ? m[@"scenario"] : nil];
  if (m[@"ways"]) {
    _waysTold = [m[@"ways"] isKindOfClass:NSArray.class] ? m[@"ways"] : @[];
    _proxy = [m[@"proxy"] isKindOfClass:NSString.class] ? m[@"proxy"] : nil;
    _needs = [m[@"needs"] isKindOfClass:NSString.class] ? m[@"needs"] : nil;
    _android = [m[@"platform"] isEqual:@"android"];
    _ways = nil;
    [self fillWays];
  }
  if (m[@"capturing"]) _own = capturing && [m[@"own"] boolValue];
  if (capturing) _wasProbe = NO;
  else if (m[@"was"]) _wasProbe = [m[@"was"] isEqual:@"probe"] || [m[@"own"] boolValue];
  BOOL ended = _capturing && !capturing;
  if (ended) _stopped = MVNow();
  if (!capturing && _real) [self hideReal];
  // one an agent stopped and began again between two reads is told by its time alone
  NSNumber *since = [m[@"since"] isKindOfClass:NSNumber.class] ? m[@"since"] : nil;
  BOOL began = capturing && (!_capturing || (since && _since && fabs(since.doubleValue / 1000 - _since.timeIntervalSince1970) > 0.001));
  // a capture that ran before the window was opened is told with no ways, and its device's platform beside it
  if ([m[@"platform"] isKindOfClass:NSString.class]) _android = [m[@"platform"] isEqual:@"android"];
  // the app the requests are of, where the parent names it
  if ([m[@"app"] isKindOfClass:NSString.class]) _app = m[@"app"];
  else if (began) _app = nil;
  _capturing = capturing;
  if (capturing) _unstarted = nil;
  if (began) {
    _listed = NO;
    [self forgetSource];
  }
  // what the filter holds is looked for anew in a capture that begins, in the one a file stood over, and in what was
  // kept of one that ended: the search of it while it ran ended with it
  if (began || (m[@"capturing"] && (hadHar || hadFile != self.ofFile))) {
    _soughtKey = _insideFor = _foundKey = nil;
    [self seek];
  }
  _since = since ? [NSDate dateWithTimeIntervalSince1970:since.doubleValue / 1000] : _since;
  _noteSaid = [m[@"note"] isKindOfClass:NSString.class] ? m[@"note"] : nil;
  _unseen = [m[@"unseen"] isKindOfClass:NSDictionary.class] ? MVNetworkUnseenLine(m[@"unseen"]) : nil;
  // what the parent found past the latest comes with them, and the whole counted
  if ([m[@"entries"] isKindOfClass:NSArray.class]) {
    _told = m[@"entries"];
    _acts = MVNetworkActsWith(_acts, m[@"acts"]);
    // one that ended is told without a search: what the last found stands till what was kept of it is looked in
    if (!ended || m[@"found"]) [self takeFound:m];
    _counts = [m[@"counts"] isKindOfClass:NSDictionary.class] ? m[@"counts"] : nil;
    [self takeSpread:_counts];
    [self takePins:m];
  } else if (!capturing && !m[@"was"]) {
    // a stop that could not read its log tells no list: the one read before stands, never a list of none
    _told = _found = @[];
    _matched = _others = nil;
    _counts = nil;
    [self takePins:m];
  }
  [self searched:m];
  // the list is the latest of what the capture holds, and says so where it holds more
  NSUInteger done = [_told filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *e, __unused NSDictionary *bindings) {
                             return [e isKindOfClass:NSDictionary.class] && ![e[@"inFlight"] boolValue];
                           }]]
                        .count;
  // what is under way, a held request among it, is in the list and counted with it: the parent's total is what ended
  NSUInteger flying = [_told filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *e, __unused NSDictionary *bindings) {
                               return [e isKindOfClass:NSDictionary.class] && [e[@"inFlight"] boolValue];
                             }]]
                          .count;
  // an end told by itself leaves the list, and with it how many it is the latest of
  if (m[@"entries"] || !_told.count) {
    _total = ([m[@"total"] isKindOfClass:NSNumber.class] ? [m[@"total"] unsignedIntegerValue] : done) + flying;
    _latest = _total > done + flying && done > 0 ? done + flying : 0;
  }
  if ([m[@"entries"] isKindOfClass:NSArray.class]) [self keepChosen];
  [self hearPhone];
  [self showTold];
  [self keepTime];
}

- (void)focusFilter {
  if (!_filter.enabled) return;
  [self bringFilter];
  if (_filter.window) return [_filter focus];
  // one put back is in the window once the toolbar is laid out, on the next turn
  __weak MVNetworkPane *weak = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    MVNetworkPane *pane = weak;
    [pane.home layoutIfNeeded];
    [pane.filter focus];
  });
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

- (NSString *)said {
  NSString *state = !_capturing && !_allRows.count ? MVWord(@"Network capture is off") : _stands;
  return _card.hidden || _cardWords.hidden ? state : [NSString stringWithFormat:@"%@\n%@\n%@", state, _cardTitle.stringValue, _cardWords.stringValue];
}

- (NSString *)note {
  if (!_none.isHiddenOrHasHiddenAncestor) return _none.words.stringValue.length ? [NSString stringWithFormat:@"%@\n%@", _none.title.stringValue, _none.words.stringValue] : _none.title.stringValue;
  // how many stand in the list, as the scope bar says it, and what else is said of them under it
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  if (_cutSays && !_scope.hidden) [said addObject:_cutSays];
  if (!_note.hidden) [said addObject:_note.stringValue];
  return [said componentsJoinedByString:@"\n"];
}

- (MVFilterField *)filter {
  return _filter;
}

- (NSString *)detail {
  return !_detailView || _detailView.hidden || _split.hidden ? @"" : _detailView.text;
}

@end
