// The Network pane: the app's requests as `capture_network` gives them, by the capture that op keeps for the device, so
// an agent's and this pane's are one. It fills a window of its own, whose toolbar holds what the capture is doing and how
// fast its network is, the requests or the rules, and the words that narrow the list; under it, the requests in columns
// beside the one chosen. What a way does is said where a capture starts, in the card that holds Start; what failed stays
// at the pane's foot until it is read. The parent offers only the ways this device has, a proxy only where one is set
// already: no window sets a proxy.
#import "NetworkPane.h"
#import "Choices.h"
#import "Defaults.h"
#import "Place.h"
#import "Present.h"
#import "Toast.h"
#import "Words.h"

/// What the parts over and under the list have at their sides: the list and what it opens reach the window's edges.
static const double kBand = 28, kInset = 14;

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
    _go = MVPlacePrimary(@"Start", @"networkGo", self, @selector(go:));
    _shut = MVPlaceButton(@"Close HAR", @"networkHarClose", self, @selector(closeHar));
    _shut.hidden = YES;
    _again = MVPlaceButton(@"Refresh", @"networkRead", self, @selector(readAgain:));
    _dot = [[MVInk alloc] initWithSymbol:@"circle.fill" color:MVGreen() size:8];
    _state = MVText(@"", MVStyleCallout);
    _state.font = [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightRegular];
    _state.textColor = MVQuietColor();
    MVHoldContent(_state);
    [_state setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_state setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _tortoise = [[MVInk alloc] initWithSymbol:@"tortoise.fill" color:MVOrange() size:12];
    _tortoise.toolTip = MVWord(@"The app's network is slowed");
    _throttle = [MVBarPopUp new];
    _throttle.identifier = @"networkThrottle";
    _throttle.accessibilityLabel = MVWord(@"Network speed");
    _throttle.toolTip = MVWord(@"Network speed");
    _throttle.target = self;
    _throttle.action = @selector(throttleChosen:);
    [self fillSpeeds];
    _way = [NSPopUpButton new];
    _way.identifier = @"networkWay";
    _way.accessibilityLabel = MVWord(@"Way to capture");
    _way.target = self;
    _way.action = @selector(wayChosen:);
    for (NSView *sized in @[_dot, _tortoise, _throttle, _again, _go, _shut]) [sized setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_throttle setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_dot.widthAnchor constraintEqualToConstant:10].active = YES;
    [_tortoise.widthAnchor constraintEqualToConstant:18].active = YES;
    _captureRow = [NSStackView stackViewWithViews:@[_go, _shut, _again, _dot, _state, _tortoise]];
    _captureRow.spacing = 6;
    [_captureRow.heightAnchor constraintEqualToConstant:kBand].active = YES;
    _sections = [[MVSegments alloc] initWithNames:@[@"networkShowRequests", @"networkShowRules"] titles:@[@"Requests", @"Rules"] small:NO];
    _sections.onChoose = ^(NSInteger at) {
      [weak sectionChosen:at];
    };
    _group = [[MVSegments alloc] initWithNames:@[@"networkByTime", @"networkByHost"] titles:@[@"Time", @"Host"] small:NO];
    _group.toolTip = MVWord(@"Lists the requests as each began, or under a row for each host");
    _group.accessibilityLabel = MVWord(@"Group");
    _group.onChoose = ^(NSInteger at) {
      [weak choose:at ? @"networkByHost" : @"networkByTime"];
    };
    _filter = [MVFilterField new];
    _filter.onChange = ^{
      [weak sifted];
    };
    _note = MVPaneNote(@"");
    _note.maximumNumberOfLines = 0;
    MVHoldContent(_note);
    // over the list, beside what is said of it: the toolbar keeps its room for the filter at the window's least size
    _grouping = [NSStackView stackViewWithViews:@[MVText(@"Group", MVStyleCallout), _group]];
    // as wide in either language, the note's lines taking the rest
    [_group.widthAnchor constraintEqualToConstant:120].active = YES;
    _compare = [NSButton buttonWithTitle:MVWord(@"Compare") target:self action:@selector(compareChosen:)];
    _compare.identifier = @"networkCompareChosen";
    _listHead = MVInsetIn([NSView new], MVPlaceRow(_note, @[_compare, _grouping]), NSEdgeInsetsMake(10, kInset, 0, kInset));
    // the row takes the column's width as a view's own priority, which outlasts its leaving the column and coming back
    [_note setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [self makeCard];
    _answer = [MVAnswerView new];
    _answer.edgeInsets = NSEdgeInsetsMake(0, kInset, kInset, kInset);
    _list = [MVNetworkTable new];
    _list.onSelect = ^(MVRow *row) {
      [weak showDetail:row.key];
      [weak sayCompare];
    };
    _list.onKey = ^(NSString *key) {
      if ([key isEqual:@"escape"]) [weak leave];
      if ([key isEqual:@"open"]) [weak detailAct:@"networkRequestWindow"];
      if ([key isEqual:@"copy"]) [weak copyChosen];
    };
    _list.rowActions = ^(MVRow *row) {
      return [weak actionsOn:row];
    };
    _list.rowMenu = [NSMenu new];
    _list.rowMenu.delegate = self;
    // the list beside what is open of the request chosen, the line between them a person's to move
    _split = [MVPaneSplit new];
    _split.vertical = YES;
    _split.dividerStyle = NSSplitViewDividerStyleThin;
    _split.delegate = self;
    // in a view of its own, which the split moves more than once as a request opens: the list, its columns and their cells
    // take the last of those widths alone
    [_split addSubview:MVInsetIn([NSView new], _list, NSEdgeInsetsZero)];
    [_split setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    // with no list, what is left goes under it all, and the answer stands at the pane's foot
    _slack = [self makeNone];
    _rulesSaid = @[];
    [self makeMenu];
    // what the capture is doing, the sections and the filter stand in the window's toolbar; the card that starts one,
    // and the iPhone's under it, over how the list is grouped, which stands right over the list
    _column = MVPaneFill(self, @[_cardPlace, _listHead, _split, _slack, _answer], 10);
    [self makeRoot];
    [self layOut];
  }
  return self;
}

/// Where a capture starts, and what there is to say while none lists a request: what the way does, with Start in it.
- (void)makeCard {
  _cardTitle = MVText(@"", MVStyleStrong);
  MVHoldContent(_cardTitle);
  _cardWords = MVWrappedText(@"", MVStyleCallout);
  _cardWords.textColor = MVQuietColor();
  _cardWords.maximumNumberOfLines = 0;
  _cardWords.preferredMaxLayoutWidth = kCardWide - 2 * kInset;
  MVHoldContent(_cardWords);
  _bodies = MVCheckbox(MVWord(@"Keep headers and bodies"), self, @selector(bodiesChosen:));
  _bodies.identifier = @"networkBodies";
  // the least a pointer is sure to land on, its row as tall
  [_bodies.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
  _bodies.toolTip = MVWord(@"Keeps each request's headers and text bodies until a new capture or a clear");
  // on unless a person turned it off: a request's detail is what one opens it for
  _bodies.state = [MVDefaults() objectForKey:kBodiesKept] && ![MVDefaults() boolForKey:kBodiesKept] ? NSControlStateValueOff : NSControlStateValueOn;
  _cardRows = MVPaneStack(@[_cardTitle, _cardWords], 8);
  _card = MVGroupBox(_cardRows, kInset);
  // at a width to read, in the middle of what the window gives it
  NSStackView *place = MVPaneStack(@[_card], 0);
  place.alignment = NSLayoutAttributeCenterX;
  place.edgeInsets = NSEdgeInsetsMake(38, kInset, 0, kInset);
  [_card.widthAnchor constraintEqualToConstant:kCardWide].active = YES;
  _cardPlace = place;
}

/// What is done to the whole capture, behind the pane's own button, and in the Network menu as well: each by the name the
/// parent takes it by. A HAR file is opened and saved from File, while the window is key.
- (void)makeMenu {
  _menu = [NSMenu new];
  _menu.autoenablesItems = YES;
  for (NSMenuItem *item in MVNetworkMoreItems(self)) [_menu addItem:item];
  _more = [MVSymbolButton buttonNamed:@"networkMore" symbol:@"ellipsis.circle" size:15 label:@"More" target:self action:@selector(openMenu:)];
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

/// What the capture's row has room for is known once it is laid out, and how wide the note's lines are, never a hidden one's few points.
- (void)layout {
  [super layout];
  CGFloat wide = _note.hidden ? 0 : NSWidth(_note.frame);
  if (wide > 0 && fabs(_note.preferredMaxLayoutWidth - wide) > 0.5) {
    _note.preferredMaxLayoutWidth = wide;
    [super layout];
  }
  [self sayState];
}

- (void)choose:(NSString *)name {
  // the order is this window's, kept while it is open: as each began, or each host's under its row, as the list is sorted
  if ([name isEqual:@"networkByHost"] || [name isEqual:@"networkByTime"]) {
    BOOL byHost = [name isEqual:@"networkByHost"];
    _group.chosen = byHost;
    _list.byHost = byHost;
    if (!byHost) [_list sortBy:@"at"];
    return;
  }
  if ([name isEqual:@"networkRules"]) return [self turnRules];
  // what is done to the request chosen, or to the two chosen, as its Actions do it
  if ([MVNetworkDeedNames() containsObject:name]) return [self detailAct:name];
  if (![self acts:name]) return;
  if ([name isEqual:@"networkSave"]) return [self saveHar];
  if (![name isEqual:@"networkReal"]) return [self send:name];
  self.real = !_real;
  [self showDetail:_list.selected.key];
  // each request open in a window of its own is asked for again, as it was sent or hidden
  [self askRequests];
  [self followRequests];
}

- (BOOL)real {
  return _real;
}

/// The parent's `network`, and the answer of a start or a stop.
- (void)show:(NSDictionary *)m {
  if ([m[@"op"] isEqual:@"answer"]) {
    [self foot:m];
    // an editor waiting on what it sent hears its own request's answer, by that request's id, and no other
    if (m[@"ok"]) [self heldAnswered:[m[@"ok"] boolValue] of:m[@"id"]];
    _go.enabled = !_answer.waiting;
    // a stop asked for as the window closed: it closes once the stop is answered, whichever way
    if (_closing && m[@"ok"]) [_side.hostWindow close];
    return;
  }
  // what is told of one request goes to the cards that show it, beside the list and in windows of their own: nothing
  // else of the pane changes
  if ([m[@"detail"] isKindOfClass:NSDictionary.class] || [m[@"messages"] isKindOfClass:NSDictionary.class] || [m[@"held"] isKindOfClass:NSDictionary.class] || [m[@"repeat"] isKindOfClass:NSDictionary.class]) return [self tellRequests:m];
  if (m[@"phone"]) return [self showPhone:m[@"phone"]];
  if ([m[@"compare"] isKindOfClass:NSDictionary.class]) return [self showCompare:m[@"compare"]];
  if ([m[@"copy"] isKindOfClass:NSString.class]) {
    MVCopyText(m[@"copy"], MVPlaceBoard());
    MVToast(_copyIn ?: _home, MVWord(_keeps ? @"Copied" : @"Copied without headers or body. They were not saved."), nil, nil);
    return;
  }
  // a rule made of a request's answer stands in the rules' field, for a person to set
  if ([m[@"rule"] isKindOfClass:NSString.class]) {
    _onRules = YES;
    [self.rules fill:m[@"rule"] fields:[m[@"fields"] isKindOfClass:NSDictionary.class] ? m[@"fields"] : nil];
    [self layOut];
    return [self showDetail:_list.selected.key];
  }
  // a HAR's requests hold the list in place of the capture's, which the next whole state takes back
  if ([m[@"har"] isKindOfClass:NSString.class]) return [self showHarList:m];
  // told by itself of a file; what was found in a capture that runs comes with its list
  if ([m[@"inside"] isKindOfClass:NSArray.class] && !m[@"capturing"]) return [self showInside:m];
  if (m[@"capturing"]) [self showHar:nil];
  NSString *capturing = [m[@"capturing"] isKindOfClass:NSString.class] ? m[@"capturing"] : nil;
  if (m[@"capturing"]) _kept = !capturing && [m[@"kept"] boolValue];
  _keeps = (capturing || _kept) && [m[@"bodies"] boolValue];
  if ([m[@"rules"] isKindOfClass:NSArray.class] || !capturing) [_rules show:_rulesSaid = [m[@"rules"] isKindOfClass:NSArray.class] ? m[@"rules"] : @[]];
  if ([m[@"rules"] isKindOfClass:NSArray.class] || !capturing) _othersRules = [[_rulesSaid valueForKey:@"by"] indexOfObjectPassingTest:^BOOL(id by, __unused NSUInteger at, __unused BOOL *stop) {
                                                                                return [by isKindOfClass:NSString.class];
                                                                              }] != NSNotFound;
  if ([m[@"throttle"] isKindOfClass:NSString.class]) [self showThrottle:m[@"throttle"]];
  else if (!capturing) [self showThrottle:@"full"];
  if (m[@"throttle"] || !capturing) _throttleBy = [m[@"throttleBy"] isKindOfClass:NSString.class] ? m[@"throttleBy"] : nil;
  if (m[@"capturing"]) _capturedBy = capturing && [m[@"by"] isKindOfClass:NSString.class] ? m[@"by"] : nil;
  // who started it, and who slowed it, where that was not this window
  _state.toolTip = _capturedBy ? MVFormat(@"Started by %@", @[_capturedBy]) : nil;
  _tortoise.toolTip = _throttleBy ? MVFormat(@"Slowed by %@", @[_throttleBy]) : MVWord(@"The app's network is slowed");
  // set by an agent, or in another window, since this one was last told: said once, and to a screen reader
  if ([m[@"elsewhere"] boolValue]) [self foot:@{@"ok": @YES, @"text": @"The rules or the speed were changed elsewhere"}];
  if (m[@"strict"] || m[@"unmatched"]) [_rules showStrict:_strictSaid = [m[@"strict"] boolValue] unmatched:_unmatchedSaid = [m[@"unmatched"] isEqual:@"fail"]];
  // the project's scenarios come with each list, and the one whose rules hold
  if (m[@"entries"]) [_rules showScenarios:_scenariosSaid = namesOf(m[@"scenarios"]) chosen:_scenarioSaid = [m[@"scenario"] isKindOfClass:NSString.class] ? m[@"scenario"] : nil];
  if (m[@"ways"]) {
    _ways = [m[@"ways"] isKindOfClass:NSArray.class] ? m[@"ways"] : @[];
    _proxy = [m[@"proxy"] isKindOfClass:NSString.class] ? m[@"proxy"] : nil;
    _needs = [m[@"needs"] isKindOfClass:NSString.class] ? m[@"needs"] : nil;
    _android = [m[@"platform"] isEqual:@"android"];
    [_way removeAllItems];
    for (NSString *via in _ways) {
      NSString *title = MVNetworkWayTitle(via);
      [_way addItemWithTitle:[via isEqual:@"proxy"] && _proxy ? [NSString stringWithFormat:@"%@ %@", title, _proxy] : title];
    }
  }
  if (m[@"capturing"]) _own = capturing && [m[@"own"] boolValue];
  if (capturing) _wasProbe = NO;
  else if (m[@"was"]) _wasProbe = [m[@"was"] isEqual:@"probe"] || [m[@"own"] boolValue];
  if (_capturing && !capturing) _stopped = NSDate.date;
  if (!capturing && _real) self.real = NO;
  BOOL began = capturing && !_capturing;
  _capturing = capturing;
  // a capture that begins is looked in anew for what the filter holds; it numbers its requests anew, so what a window
  // of its own showed is no request of it
  if (began) {
    _soughtKey = _insideFor = nil;
    _inside = nil;
    [self seek];
    [self closeRequests];
  }
  _since = [m[@"since"] isKindOfClass:NSNumber.class] ? [NSDate dateWithTimeIntervalSince1970:[m[@"since"] doubleValue] / 1000] : _since;
  _noteSaid = [m[@"note"] isKindOfClass:NSString.class] ? m[@"note"] : nil;
  _unseen = [m[@"unseen"] isKindOfClass:NSDictionary.class] ? MVNetworkUnseenLine(m[@"unseen"]) : nil;
  // what the parent found past the latest comes with them, and the whole counted
  if ([m[@"entries"] isKindOfClass:NSArray.class]) {
    _told = m[@"entries"];
    _found = [m[@"found"] isKindOfClass:NSArray.class] ? m[@"found"] : @[];
    _matched = [m[@"matched"] isKindOfClass:NSNumber.class] ? m[@"matched"] : nil;
    _counts = [m[@"counts"] isKindOfClass:NSDictionary.class] ? m[@"counts"] : nil;
  } else if (!capturing && !m[@"was"]) {
    // a stop that could not read its log tells no list: the one read before stands, never a list of none
    _told = _found = @[];
    _matched = nil;
    _counts = nil;
  }
  [self searched:m];
  // the list is the latest of what the capture holds, and says so where it holds more
  NSUInteger ended = [_told filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *e, __unused NSDictionary *bindings) {
                              return [e isKindOfClass:NSDictionary.class] && ![e[@"inFlight"] boolValue];
                            }]]
                         .count;
  // what is under way, a held request among it, is in the list and counted with it: the parent's total is what ended
  NSUInteger flying = [_told filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *e, __unused NSDictionary *bindings) {
                               return [e isKindOfClass:NSDictionary.class] && [e[@"inFlight"] boolValue];
                             }]]
                          .count;
  _total = ([m[@"total"] isKindOfClass:NSNumber.class] ? [m[@"total"] unsignedIntegerValue] : ended) + flying;
  _latest = _total > ended + flying && ended > 0 ? ended + flying : 0;
  if ([m[@"entries"] isKindOfClass:NSArray.class]) [self keepChosen];
  [self showTold];
  [self keepTime];
}

- (void)focusFilter {
  if (_filter.enabled) [_filter focus];
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

- (NSString *)said {
  NSString *state = _captureRow.hidden ? MVWord(@"Network capture is off") : _state.accessibilityLabel;
  return _card.hidden || _cardWords.hidden ? state : [NSString stringWithFormat:@"%@\n%@\n%@", state, _cardTitle.stringValue, _cardWords.stringValue];
}

- (NSString *)note {
  return _none.isHiddenOrHasHiddenAncestor ? _note.hidden ? @"" : _note.stringValue : _noneWords.stringValue;
}

- (MVFilterField *)filter {
  return _filter;
}

- (NSString *)detail {
  return !_detailView || _detailView.hidden || _split.hidden ? @"" : _detailView.text;
}

@end
