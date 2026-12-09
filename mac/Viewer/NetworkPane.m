// The Network pane: the app's requests as `capture_network` gives them, by the capture that op keeps for the device, so
// an agent's and this pane's are one. It fills a window of its own, whose toolbar holds what the capture is doing and how
// fast its network is, the requests or the rules, and the words that narrow the list; under it, the requests in columns
// beside the one chosen. What a way does is said where a capture starts, in the card that holds Start; what failed stays
// at the pane's foot until it is read. The parent offers only the ways this device has, a proxy only where one is set
// already: no window sets a proxy.
#import "NetworkPane.h"
#import "Defaults.h"
#import "Place.h"
#import "Words.h"

static const double kBand = 28, kCardWide = 560, kRulesWide = 760;

static NSString *const kBodiesKept = @"networkBodies";

/// A split whose line is room and no rule: the two cards it parts are apart by what parts every band of the pane.
@interface MVPaneSplit : NSSplitView
@end

@implementation MVPaneSplit
- (CGFloat)dividerThickness {
  return 8;
}

- (void)drawDividerInRect:(NSRect)rect {
}
@end

@implementation MVNetworkPane

@synthesize onSend = _onSend, watching = _watching, answer = _answer;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _ways = @[];
    _entries = _told = _found = @[];
    __weak MVNetworkPane *weak = self;
    _go = MVPlacePrimary(@"Start", @"networkGo", self, @selector(go:));
    _again = MVPlaceButton(@"Read Again", @"networkRead", self, @selector(readAgain:));
    _dot = [[MVInk alloc] initWithSymbol:@"circle.fill" color:MVGreen() size:8];
    _state = MVText(@"", MVStyleCallout);
    _state.font = [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightRegular];
    _state.textColor = MVQuietColor();
    MVHoldContent(_state);
    [_state setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_state setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _tortoise = [[MVInk alloc] initWithSymbol:@"tortoise.fill" color:MVOrange() size:12];
    _tortoise.toolTip = MVWord(@"The app's network is slowed");
    _throttle = [NSPopUpButton new];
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
    for (NSView *sized in @[_dot, _tortoise, _throttle, _again, _go]) [sized setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_throttle setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_dot.widthAnchor constraintEqualToConstant:10].active = YES;
    [_tortoise.widthAnchor constraintEqualToConstant:18].active = YES;
    _captureRow = [NSStackView stackViewWithViews:@[_go, _again, _dot, _state, _tortoise]];
    _captureRow.spacing = 6;
    [_captureRow.heightAnchor constraintEqualToConstant:kBand].active = YES;
    _sections = [[MVSegments alloc] initWithNames:@[@"networkShowRequests", @"networkShowRules"] titles:@[@"Requests", @"Rules"] small:NO];
    _sections.onChoose = ^(NSInteger at) {
      [weak sectionChosen:at];
    };
    _filter = [MVFilterField new];
    _filter.onChange = ^{
      [weak sifted];
    };
    _note = MVPaneNote(@"");
    _note.maximumNumberOfLines = 0;
    MVHoldContent(_note);
    [self makeCard];
    _answer = [MVAnswerView new];
    _list = [MVNetworkTable new];
    _list.onSelect = ^(MVRow *row) {
      [weak showDetail:row.key];
    };
    _list.onKey = ^(NSString *key) {
      if ([key isEqual:@"escape"]) [weak leave];
      if ([key isEqual:@"open"]) [weak openFull:YES];
    };
    _list.rowActions = ^(MVRow *row) {
      return [weak actionsOn:row.key];
    };
    _list.rowMenu = [NSMenu new];
    _list.rowMenu.delegate = self;
    _listCard = MVCardInset(_list, 4, 0);
    [_listCard setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    // the list beside what is open of the request chosen, the line between them a person's to move
    _split = [MVPaneSplit new];
    _split.vertical = YES;
    _split.dividerStyle = NSSplitViewDividerStyleThin;
    _split.delegate = self;
    [_split addSubview:_listCard];
    [_split setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    // with no list, what is left goes under it all, and the answer stands at the pane's foot
    _slack = [NSView new];
    [_slack setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _rulesSaid = @[];
    [self makeMenu];
    // what the capture is doing, the sections and the filter stand in the window's toolbar
    _column = MVPaneFill(self, @[_note, _cardPlace, _split, _slack, _answer], 10);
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
  _cardWords.preferredMaxLayoutWidth = kCardWide - 2 * 14;
  MVHoldContent(_cardWords);
  _bodies = MVCheckbox(MVWord(@"Keep headers and bodies"), self, @selector(bodiesChosen:));
  _bodies.identifier = @"networkBodies";
  _bodies.toolTip = MVWord(@"Keeps each request's headers and text bodies for its detail. A capture by the probe, appdyno's proxy or a Flutter app's own profile that this window stops keeps them until another starts or the list is cleared.");
  // on unless a person turned it off: a request's detail is what one opens it for
  _bodies.state = [MVDefaults() objectForKey:kBodiesKept] && ![MVDefaults() boolForKey:kBodiesKept] ? NSControlStateValueOff : NSControlStateValueOn;
  _cardRows = MVPaneStack(@[_cardTitle, _cardWords], 8);
  _card = MVCard(_cardRows, 14);
  // at a width to read, in the middle of what the window gives it
  NSStackView *place = MVPaneStack(@[_card], 0);
  place.alignment = NSLayoutAttributeCenterX;
  place.edgeInsets = NSEdgeInsetsMake(24, 0, 0, 0);
  [_card.widthAnchor constraintEqualToConstant:kCardWide].active = YES;
  _cardPlace = place;
}

/// What is done to the whole capture, behind the pane's own button: each by the name the parent takes it by.
- (void)makeMenu {
  _menu = [NSMenu new];
  _menu.autoenablesItems = YES;
  for (NSArray<NSString *> *one in @[@[@"networkSave", @"Save HAR", @"square.and.arrow.down"], @[@"networkClear", @"Clear List", @"trash"], @[@"networkReal", @"Show Real Values", @"eye"], @[@"networkByHost", @"By Host", @"server.rack"], @[@"networkByTime", @"By Time", @"clock"], @[@"networkHarOpen", @"Open HAR…", @"doc"]]) {
    // how the list is ordered stands apart from what is done to the capture, and a file read apart from both
    if ([one[0] isEqual:@"networkByHost"] || [one[0] isEqual:@"networkHarOpen"]) [_menu addItem:NSMenuItem.separatorItem];
    NSMenuItem *item = [_menu addItemWithTitle:MVWord(one[1]) action:@selector(menuChosen:) keyEquivalent:@""];
    item.target = self;
    item.identifier = one[0];
    item.image = [NSImage imageWithSystemSymbolName:one[2] accessibilityDescription:nil];
  }
  [_menu itemAtIndex:1].toolTip = MVWord(@"Empties this window's list. The capture keeps its requests, and an AI client still reads them all.");
  [_menu itemAtIndex:2].toolTip = MVWord(@"Shows headers, cookies and bodies as they were sent, here only. An AI client still gets them hidden.");
  _more = [MVSymbolButton buttonNamed:@"networkMore" symbol:@"ellipsis.circle" size:15 label:@"More" target:self action:@selector(openMenu:)];
}

- (void)setWatching:(BOOL)watching {
  if (watching == _watching) return;
  _watching = watching;
  MVPaneWatch(self, @"network", watching, nil);
  [self keepTime];
}

/// The time gone ticks only while it is looked at, in its window or through its summary: a pane let go of stands nowhere.
- (void)keepTime {
  BOOL ticks = _watching && _capturing && self.superview;
  if (ticks == (_tick != nil)) return;
  [_tick invalidate];
  __weak MVNetworkPane *weak = self;
  _tick = ticks ? [NSTimer scheduledTimerWithTimeInterval:1
                                                  repeats:YES
                                                    block:^(__unused NSTimer *timer) {
                                                      [weak sayState];
                                                    }]
                : nil;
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
  // the order is this window's, kept while it is open
  if ([name isEqual:@"networkByHost"] || [name isEqual:@"networkByTime"]) return [_list sortBy:[name isEqual:@"networkByTime"] ? @"at" : @"host"];
  if ([name isEqual:@"networkHarOpen"]) return [self pickHar];
  if (![self acts:name]) return;
  if (![name isEqual:@"networkReal"]) return [self send:name];
  self.real = !_real;
  [self showDetail:_list.selected.key];
}

- (BOOL)real {
  return _real;
}

/// The parent's `network`, and the answer of a start or a stop.
- (void)show:(NSDictionary *)m {
  if ([m[@"op"] isEqual:@"answer"]) {
    [self foot:m];
    _go.enabled = !_answer.waiting;
    // a stop asked for as the window closed: it closes once the stop is answered, whichever way
    if (_closing && m[@"ok"]) [_side.hostWindow close];
    return;
  }
  // one request whole, asked for as it was chosen: nothing else of the pane changes
  if ([m[@"detail"] isKindOfClass:NSDictionary.class]) {
    _wholeKey = [m[@"detail"][@"id"] description];
    _parts = [m[@"detail"][@"request"] isKindOfClass:NSDictionary.class] ? m[@"detail"] : nil;
    [self showDetail:_list.selected.key];
    return;
  }
  if (m[@"phone"]) return [self showPhone:m[@"phone"]];
  if ([m[@"messages"] isKindOfClass:NSDictionary.class]) return [_detailView showMessages:m[@"messages"]];
  if ([m[@"held"] isKindOfClass:NSDictionary.class]) return [_detailView showHeld:m[@"held"]];
  if ([m[@"repeat"] isKindOfClass:NSDictionary.class]) return [_detailView showRepeat:m[@"repeat"]];
  if ([m[@"curl"] isKindOfClass:NSString.class]) {
    MVCopyText(m[@"curl"], MVPlaceBoard());
    NSButton *copied = MVFindControl(_detailView, @"networkCurl");
    if (copied) MVSayCopied(copied);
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
  if (m[@"capturing"]) [self showHar:nil];
  NSString *capturing = [m[@"capturing"] isKindOfClass:NSString.class] ? m[@"capturing"] : nil;
  if (m[@"capturing"]) _kept = !capturing && [m[@"kept"] boolValue];
  _keeps = (capturing || _kept) && [m[@"bodies"] boolValue];
  if ([m[@"rules"] isKindOfClass:NSArray.class] || !capturing) [_rules show:_rulesSaid = [m[@"rules"] isKindOfClass:NSArray.class] ? m[@"rules"] : @[]];
  if ([m[@"rules"] isKindOfClass:NSArray.class] || !capturing) _othersRules = [[m[@"rules"] valueForKey:@"by"] indexOfObjectPassingTest:^BOOL(id by, __unused NSUInteger at, __unused BOOL *stop) {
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
  // a capture that begins is looked in anew for what the filter holds
  if (began) {
    _soughtKey = nil;
    [self seek];
  }
  _since = [m[@"since"] isKindOfClass:NSNumber.class] ? [NSDate dateWithTimeIntervalSince1970:[m[@"since"] doubleValue] / 1000] : _since;
  _noteSaid = [m[@"note"] isKindOfClass:NSString.class] ? m[@"note"] : nil;
  _unseen = [m[@"unseen"] isKindOfClass:NSDictionary.class] ? MVNetworkUnseenLine(m[@"unseen"]) : nil;
  // what the op found past the latest comes with them, and the whole counted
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
  [self showTold];
  [self keepTime];
}

/// A control stands in the card that starts a capture, or in the row of one that runs or has ended.
static void stand(NSView *view, NSStackView *stack, NSUInteger at, BOOL wide) {
  if (view.superview == stack) return;
  [view removeFromSuperview];
  // as wide as the card, or as wide as its own words in a row
  [view setContentHuggingPriority:wide ? 1 : NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  [stack insertArrangedSubview:view atIndex:MIN(at, stack.arrangedSubviews.count)];
}

/// What the pane says and offers, from what it was last told.
- (void)layOut {
  NSString *via = _capturing;
  if (!via && _ways.count) via = _ways[MAX(0, _way.indexOfSelectedItem)];
  BOOL probe = self.probing, any = _allRows.count > 0;
  // a capture that ended leaves its list, and the words that narrow it
  BOOL left = !_capturing && any, starts = !_capturing && !any;
  if (!probe) _onRules = NO;
  _sections.chosen = _onRules;
  [_sections setCount:any || probe ? MVCount(_total) : nil at:0];
  [_sections setCount:_rulesSaid.count ? MVCount(_rulesSaid.count) : nil at:1];
  // Start stands in the card while nothing has been captured, with the way where the device has more than one; then in
  // the capture's row, as Stop, and as Start again beside the list a capture left; as Close beside a HAR's, on any device
  stand(_go, starts ? _cardRows : _captureRow, starts ? NSUIntegerMax : 0, starts);
  _go.title = MVWord(_har ? @"Close" : _capturing ? @"Stop"
                                                  : @"Start");
  _go.hidden = !_capturing && !_ways.count && !_har;
  // a pop-up or a box stands in the pane once it first shows: hidden, its first layout, SwiftUI's, held the pane's first show
  _way.hidden = _capturing || _har || _ways.count < 2;
  if (!_way.hidden) stand(_way, starts ? _cardRows : _captureRow, starts ? 2 : NSUIntegerMax, starts);
  _bodies.hidden = _capturing || !([via isEqual:@"probe"] || [via isEqual:@"dart"] || ([via isEqual:@"proxy"] && !_proxy));
  if (!_bodies.hidden) stand(_bodies, _cardRows, [_cardRows.arrangedSubviews indexOfObject:_go], YES);
  _captureRow.hidden = starts;
  _again.hidden = !_capturing || probe || _har;
  _dot.hidden = !_capturing || _har;
  _throttle.hidden = !probe;
  if (probe) stand(_throttle, _captureRow, [_captureRow.arrangedSubviews indexOfObject:_tortoise] + 1, NO);
  if (!probe) _tortoise.hidden = YES;
  else _tortoise.hidden = _throttle.indexOfSelectedItem == 0;
  [self sayState];
  _sections.hidden = !probe;
  // it stands in the toolbar whatever there is, taking words where there is a list to narrow
  _filter.enabled = !_onRules && (any || _filter.words.length || _filter.failedOnly);
  (_onRules ? self.rules : _rules).hidden = !_onRules;
  _rulesPlace.hidden = !_onRules;
  _split.hidden = _onRules || !_list.rows.count;
  _card.hidden = _onRules || any;
  _cardPlace.hidden = _card.hidden;
  _phone.compact = _capturing != nil;
  if (!_card.hidden) [self sayCard:via];
  // the list is the latest of more; and what a capture that ended can no longer do, with why
  NSMutableArray<NSString *> *notes = [NSMutableArray array];
  if (_cutSays) [notes addObject:_cutSays];
  if (left && _wasProbe) [notes addObject:MVWord(@"The capture has ended. Its requests can still be searched; copying, mocking and saving need a capture that runs.")];
  if (any && !_list.rows.count) [notes addObject:MVWord(@"No request here matches the filter.")];
  _note.stringValue = [notes componentsJoinedByString:@"\n"];
  _note.hidden = _onRules || !notes.count;
  _slack.hidden = !_split.hidden || _onRules;
  // a request opened full has the pane: the bands and the list give it their room, and take it back as it closes
  if (_full && (!_list.selected || _split.hidden)) _full = NO;
  if (_full) _note.hidden = YES;
  _listCard.hidden = _full;
  _detailView.full = _full;
  [_split adjustSubviews];
  // how the list is ordered is offered wherever there is a list; what acts on the capture, while one with rules runs;
  // and a HAR is opened from it wherever the pane is
  _more.hidden = NO;
  _more.enabled = YES;
  if (!probe) _more.toolTip = left && _wasProbe ? MVWord(@"The capture has ended. Its requests can still be searched; copying, mocking and saving need a capture that runs.") : MVWord(@"More");
  [self showBar];
  [_side showPane];
}

- (void)focusFilter {
  if (_filter.enabled) [_filter focus];
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

- (NSString *)said {
  NSString *state = _captureRow.hidden ? MVWord(@"Not capturing") : _state.accessibilityLabel;
  return _card.hidden || _cardWords.hidden ? state : [NSString stringWithFormat:@"%@\n%@\n%@", state, _cardTitle.stringValue, _cardWords.stringValue];
}

- (NSString *)note {
  return _note.hidden ? @"" : _note.stringValue;
}

- (MVFilterField *)filter {
  return _filter;
}

/// The rules, made as they first show or are asked of, with what the parent said of them: their form's choices and boxes,
/// laid out with the pane while they stood hidden, held its first show for 60 ms.
- (MVNetworkRules *)rules {
  if (_rules) return _rules;
  _rules = [MVNetworkRules new];
  __weak MVNetworkPane *weak = self;
  _rules.onSend = ^(NSDictionary *message) {
    MVPaneSend(weak, message);
  };
  _rules.onDone = ^{
    [weak sectionChosen:0];
  };
  _rules.hidden = YES;
  // as wide as a form reads at, in the middle of what the window gives it
  NSView *place = [NSView new];
  place.hidden = YES;
  _rules.translatesAutoresizingMaskIntoConstraints = NO;
  [place addSubview:_rules];
  NSLayoutConstraint *fill = [_rules.widthAnchor constraintEqualToAnchor:place.widthAnchor];
  // under what keeps the window's size: above it, the window would shrink to the form's widest
  fill.priority = NSLayoutPriorityWindowSizeStayPut - 1;
  [NSLayoutConstraint activateConstraints:@[
    [_rules.topAnchor constraintEqualToAnchor:place.topAnchor],
    [_rules.bottomAnchor constraintEqualToAnchor:place.bottomAnchor],
    [_rules.centerXAnchor constraintEqualToAnchor:place.centerXAnchor],
    [_rules.widthAnchor constraintLessThanOrEqualToConstant:kRulesWide],
    [_rules.widthAnchor constraintLessThanOrEqualToAnchor:place.widthAnchor],
    fill,
  ]];
  _rulesPlace = place;
  [_column insertArrangedSubview:place atIndex:[_column.arrangedSubviews indexOfObject:_slack]];
  // the column's own alignment holds no view put in it later
  [place.widthAnchor constraintEqualToAnchor:_column.widthAnchor].active = YES;
  [_rules show:_rulesSaid];
  [_rules showStrict:_strictSaid unmatched:_unmatchedSaid];
  return _rules;
}

- (NSString *)detail {
  return !_detailView || _detailView.hidden || _split.hidden ? @"" : _detailView.text;
}

@end
