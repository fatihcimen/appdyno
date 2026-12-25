// One request of the Network pane, on a card beside the list or in a window of its own: how it ended, whole on a line
// of its own; its address, with what there is to do with it; and under a row of tabs what came back, what was sent, its
// headers and how its time was spent, one page at a time in a well of its own; a socket's or a stream's messages first.
// It is drawn at once from what the list has of the request, and filled when the parent gives its parts.
#import "Choices.h"
#import "Network.h"
#import "NetworkCard.h"
#import "NetworkHeld.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kInset = 14, kTop = 12;
static NSString *const kAnswer = @"networkResponse", *const kSent = @"networkRequest", *const kHeaders = @"networkHeaders", *const kTiming = @"networkTiming", *const kMessages = @"networkMessages", *const kChanges = @"networkChanges";

/// Where what was sent and what came back is read: the window's own ground, from edge to edge, under one line.
@interface MVWellView : NSView
@end

@implementation MVWellView
- (void)drawRect:(NSRect)dirty {
  [MVRule(0.12) setFill];
  NSRectFillUsingOperation(NSMakeRect(0, NSMaxY(self.bounds) - 1, NSWidth(self.bounds), 1), NSCompositingOperationSourceOver);
}
@end

@interface MVNetworkDetailView () <MVTakesTextSize>
@end

@implementation MVNetworkDetailView {
  MVNetworkHead *_top;
  NSLayoutConstraint *_topHigh;
  NSTextField *_none;
  /// The request the editor was opened on to send it again, by its id, and the form the parent gave for it.
  NSString *_repeating;
  MVCardTabs *_tabs;
  /// The tab a person chose last, which the next request opens on; a socket or a stream has its own.
  NSString *_tab, *_socketTab;
  /// Each tab's page, by its name, made as it first shows: one keeps its place while another is read.
  NSMutableDictionary<NSString *, NSView<MVCardPage> *> *_pages;
  NSStackView *_rows, *_all;
  /// A request a rule holds is edited here in place of its well, made as the first is shown.
  MVNetworkHeldView *_held;
  NSView *_well;
  NSDictionary *_entry, *_parts;
  BOOL _reading;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _top = [MVNetworkHead new];
    _topHigh = [_top.heightAnchor constraintEqualToConstant:0];
    _topHigh.active = YES;
    __weak MVNetworkDetailView *weak = self;
    _top.onDeed = ^(NSString *name) {
      if (weak.onAct) weak.onAct(name);
    };
    _pages = [NSMutableDictionary dictionary];
    _tab = kAnswer;
    _socketTab = kMessages;
    _tabs = [MVCardTabs new];
    _tabs.onChoose = ^(NSString *name) {
      [weak tabChosen:name];
    };
    _changes = [MVCardChanges new];
    _none = MVWrappedText(@"", MVStyleCallout);
    _none.textColor = MVQuietColor();
    _none.alignment = NSTextAlignmentCenter;
    _none.maximumNumberOfLines = 0;
    MVHoldContent(_none);
    _well = [MVWellView new];
    _none.translatesAutoresizingMaskIntoConstraints = NO;
    [_well addSubview:_none];
    [NSLayoutConstraint activateConstraints:@[
      [_none.centerYAnchor constraintEqualToAnchor:_well.centerYAnchor],
      [_none.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor
                                          constant:kInset],
      [_none.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor
                                           constant:-kInset],
      [_well.heightAnchor constraintGreaterThanOrEqualToConstant:44],
    ]];
    [_well setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _rows = MVPaneStack(@[_top, _tabs], 8);
    NSView *head = MVInsetIn([NSView new], _rows, NSEdgeInsetsMake(kTop, kInset, 0, kInset));
    _all = MVPaneFill(self, @[head, _well], 0);
    // each as wide as the card, whatever it holds: a text view asks for no width of its own, nor a holder of what it holds
    for (NSView *part in @[head, _well]) [part.widthAnchor constraintEqualToAnchor:_all.widthAnchor].active = YES;
    _live = YES;
    [self takeTextSize];
    MVTakeTextSizes(self);
  }
  return self;
}

- (void)takeTextSize {
  _none.font = MVPaneFont(12, NSFontWeightRegular);
}

/// The head as high as its words are at the width the card has now.
- (void)layout {
  [self fitHead];
  [super layout];
}

- (void)fitHead {
  CGFloat wide = NSWidth(self.bounds) - 2 * kInset;
  // till the card is laid out, at the least the window gives it
  CGFloat high = [_top highIn:NSMakeSize(wide > 0 ? wide : 392, NSHeight(self.bounds))];
  if (_topHigh.constant != high) _topHigh.constant = high;
}

/// A page in the well, as large as it is under its line.
- (void)fillWell:(NSView *)page {
  page.translatesAutoresizingMaskIntoConstraints = NO;
  [_well addSubview:page];
  [NSLayoutConstraint activateConstraints:@[
    [page.topAnchor constraintEqualToAnchor:_well.topAnchor
                                   constant:1],
    [page.bottomAnchor constraintEqualToAnchor:_well.bottomAnchor],
    [page.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor],
    [page.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor],
  ]];
}

/// What asks for the requests that hold a value alone.
- (void (^)(NSString *))only {
  __weak MVNetworkDetailView *weak = self;
  return ^(NSString *value) {
    if (weak.onValue) weak.onValue(@"networkOnlyValue", value);
  };
}

/// The page of a tab, in the well.
- (NSView<MVCardPage> *)page:(NSString *)name {
  NSView<MVCardPage> *page = _pages[name];
  if (page) return page;
  MVBodyView *body = nil;
  if ([name isEqual:kSent]) {
    MVRequestPage *sent = [MVRequestPage new];
    page = sent;
    body = sent.body;
  } else if ([name isEqual:kMessages]) {
    MVMessagesPage *messages = [MVMessagesPage new];
    __weak MVNetworkDetailView *asks = self;
    messages.onSeek = ^{
      [asks seek];
    };
    page = messages;
  } else if ([name isEqual:kTiming]) page = [MVTimingPage new];
  else if ([name isEqual:kChanges]) {
    MVChangesPage *differs = [MVChangesPage new];
    differs.changes = _changes;
    __weak MVNetworkDetailView *chooses = self;
    differs.onChoose = ^(NSString *key) {
      [chooses compareWith:key];
    };
    page = differs;
  } else if ([name isEqual:kHeaders]) {
    MVHeadersPage *headers = [MVHeadersPage new];
    headers.onOnly = [self only];
    page = headers;
  } else page = body = [MVBodyView new];
  body.onOnly = [self only];
  __weak MVNetworkDetailView *weak = self;
  body.onAnswer = ^(NSString *path) {
    if (weak.onValue) weak.onValue(@"networkMockFrom", path);
  };
  body.whyNoRule = ^NSString *_Nullable {
    return weak.whyOff ? weak.whyOff(@"networkMockFrom") : nil;
  };
  _pages[name] = page;
  [self fillWell:page];
  return page;
}

/// The page the card shows now; nil where it says why there is nothing to read.
- (nullable NSView<MVCardPage> *)shownPage {
  NSView<MVCardPage> *page = _pages[_tabs.chosen];
  return page.hidden || _well.hidden || !_none.hidden ? nil : page;
}

- (void)tabChosen:(NSString *)name {
  if ([_entry[@"kind"] isKindOfClass:NSString.class]) _socketTab = name;
  else _tab = name;
  [self fill];
  if ([name isEqual:kMessages]) [self seek];
}

- (void)stepTab:(NSInteger)places {
  if (self.tabs) [_tabs step:places];
}

- (BOOL)tabs {
  return _entry && !_tabs.hidden;
}

- (void)setWhyOff:(NSString *_Nullable (^_Nullable)(NSString *))whyOff {
  _whyOff = [whyOff copy];
  _top.whyOff = whyOff;
}

/// Its messages are asked for: their tab chosen, or the words they are sought by changed.
- (void)seek {
  if (self.onAct) self.onAct(@"networkMessages");
}

- (nullable MVMessagesPage *)messages {
  return (MVMessagesPage *)_pages[kMessages];
}

- (NSString *)messageWords {
  return self.messages.words ?: @"";
}

/// A socket's messages, where they are the request's shown: one asked for before another was chosen is not.
- (void)showMessages:(NSDictionary *)said {
  if (![[said[@"id"] description] isEqual:[_entry[@"id"] description]]) return;
  [self page:kMessages];
  self.messages.said = said;
  [self fill];
}

- (void)setLive:(BOOL)live {
  _live = live;
  [_top showLive:live why:_offWhy];
}

- (void)setOffWhy:(nullable NSString *)offWhy {
  _offWhy = [offWhy copy];
  [_top showLive:_live why:offWhy];
}

- (void)showCompare:(NSDictionary *)compared {
  if ([_changes tell:compared]) [self fill];
}

- (void)compareWith:(NSString *)key {
  [_changes choose:key];
  [self fill];
}

- (void)openChanges {
  if (self.tabs) [self tabChosen:_tabs.chosen = kChanges];
}

- (void)peekChanges {
  if (!self.tabs) return;
  _tabs.chosen = kChanges;
  [self fill];
}

- (void)setReal:(BOOL)real {
  if (real != _real) [_changes askAgain];
  _real = real;
  _top.real = real;
  _held.real = real;
}

- (NSString *)tab {
  return _tabs.chosen;
}

- (void)setTab:(NSString *)tab {
  if ([tab isEqual:kMessages]) _socketTab = tab;
  else _tab = [tab copy];
}

/// The tab that holds what the list's words were found in, by the part the parent names; nil where it names none.
- (nullable NSString *)foundTab {
  return _foundIn ? @{@"sentHeaders": kHeaders, @"gotHeaders": kHeaders, @"sent": kSent, @"got": kAnswer, @"messages": kMessages}[_foundIn] : nil;
}

/// The request the list has, at once: its head from what its row says, and its well waiting where its parts are asked for.
- (void)showEntry:(NSDictionary *)entry reading:(BOOL)reading {
  // by its name as words: the list names a request by a string, and its parts by a number
  BOOL same = _entry[@"id"] && [[_entry[@"id"] description] isEqual:[entry[@"id"] description]];
  _entry = entry;
  // a socket or a stream has what it said, its headers and its time, and no body of its own to read
  BOOL socket = [entry[@"kind"] isKindOfClass:NSString.class];
  NSArray<NSString *> *tabs = socket ? @[kMessages, kHeaders, kTiming, kChanges] : @[kAnswer, kSent, kHeaders, kTiming, kChanges];
  [_tabs offer:tabs];
  if (!same) {
    _parts = nil;
    [self.messages forget];
    // the tab a person was at; or, where the list was searched, the one that has what was found, till they choose one
    NSString *found = self.foundTab, *stays = socket ? _socketTab : _tab;
    _tabs.chosen = found && [tabs containsObject:found] ? found : stays;
  }
  _reading = reading && !_parts;
  [self fill];
}

- (void)forget {
  _entry = _parts = nil;
  [_changes forget];
  [self.messages forget];
  // a request opened to send again is no request of another source that has its id
  _repeating = nil;
}

- (void)showParts:(NSDictionary *)parts {
  _parts = parts;
  _reading = NO;
  if ([parts[@"request"] isKindOfClass:NSDictionary.class]) {
    NSMutableDictionary *entry = [parts[@"request"] mutableCopy];
    entry[@"id"] = parts[@"id"];
    // what its answer held, which the list alone heard
    if ([[_entry[@"id"] description] isEqual:[parts[@"id"] description]]) entry[@"graphqlErrors"] = _entry[@"graphqlErrors"];
    _entry = entry;
  }
  [self fill];
}

/// The head of the card, and how many of what each tab holds.
- (void)fillHead {
  [_top showEntry:_entry];
  [self fitHead];
  self.needsLayout = YES;
  NSUInteger headers = 0;
  for (NSString *part in @[@"requestHeaders", @"responseHeaders"]) {
    NSArray *these = _parts[part];
    if ([these isKindOfClass:NSArray.class]) headers += these.count;
  }
  [_tabs setCount:headers ? MVCount(headers) : nil of:kHeaders];
  NSDictionary *counted = [_entry[@"messages"] isKindOfClass:NSDictionary.class] ? _entry[@"messages"] : @{};
  NSUInteger messages = [counted[@"in"] unsignedIntegerValue] + [counted[@"out"] unsignedIntegerValue];
  [_tabs setCount:messages ? MVCount(messages) : nil of:kMessages];
  [_tabs setCount:_changes.count of:kChanges];
}

/// A held request's parts, where they are the request's shown, to edit.
- (void)showHeld:(NSDictionary *)held {
  [_held showHeld:held];
}

/// A request's parts to edit and send again, where they are the request's shown: the editor opens on them.
- (void)showRepeat:(NSDictionary *)form {
  if (![[form[@"id"] description] isEqual:[_entry[@"id"] description]]) return;
  _repeating = [form[@"id"] description];
  [self fill];
  [_held showRepeat:form];
}

- (void)heldAnswered:(BOOL)ok of:(id)key {
  if ([_held answered:ok of:key] && ok) [self closeRepeat:@{}];
}

/// The editor sent what it held, or was cancelled: a request opened to send again goes back to its card.
- (void)closeRepeat:(NSDictionary *)control {
  if (!_repeating) return;
  _repeating = nil;
  [self fill];
}

/// A request a rule holds has its editor in place of its tabs and its well, and none other has it.
- (BOOL)fillHeld {
  // the editor opened to send it again stays while that request is shown, and closes as another is
  if (![_repeating isEqual:[_entry[@"id"] description]]) _repeating = nil;
  BOOL holding = [_entry[@"holding"] isKindOfClass:NSDictionary.class] || _repeating;
  if (holding && !_held) {
    _held = [MVNetworkHeldView new];
    // it takes the room the well had, and gives it up as the card shrinks
    [_held setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    [_held setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    [_rows addArrangedSubview:_held];
    [_held.widthAnchor constraintEqualToAnchor:_rows.widthAnchor].active = YES;
    __weak MVNetworkDetailView *weak = self;
    _held.real = _real;
    _held.onReal = ^{
      if (weak.onAct) weak.onAct(@"networkReal");
    };
    // Cancel closes it at once; what is sent, as the parent says it went, and a refusal leaves what was typed
    _held.onSend = ^(NSDictionary *control) {
      if (!control.count) [weak closeRepeat:control];
      else if (weak.onHeld) weak.onHeld(control);
    };
  }
  _held.hidden = !holding;
  _tabs.hidden = _well.hidden = holding;
  _all.edgeInsets = NSEdgeInsetsMake(0, 0, holding ? kInset : 0, 0);
  if (holding) [_held showEntry:_entry];
  return holding;
}

/// Why a tab has nothing to read; nil where it has.
- (nullable NSString *)noneIn:(NSString *)tab {
  // a socket's messages say so themselves, under the words they are sought by
  if ([tab isEqual:kMessages]) return nil;
  if ([_entry[@"how"] isEqual:@"passed"]) return MVWord(@"Only its host is seen: the app took no certificate of this capture. Trust the capture's CA in the Device pane to read it whole.");
  // when it was made and how long it took the list says of any
  if ([tab isEqual:kTiming]) return nil;
  if ([tab isEqual:kChanges]) {
    if (!_changes.against) return MVWord(@"No earlier request like it. Choose two in the list to compare them.");
    if ([_entry[@"inFlight"] boolValue]) return MVWord(@"No response yet");
    // both are read for it, whether or not this one's own parts came
    if (_reading) return nil;
  }
  if (_reading) return MVWord(@"Reading");
  if (_parts) return MVNetworkNotKept(_parts);
  return _why ?: MVWord(@"This way of capturing keeps no headers or bodies.");
}

/// The well: the page of the tab chosen, or in its place why there is nothing to read in it.
- (void)fill {
  if (!_entry) return;
  [self fillHead];
  if ([self fillHeld]) return;
  NSString *tab = _tabs.chosen, *none = [self noneIn:tab];
  _none.stringValue = none ?: @"";
  _none.hidden = !none;
  for (NSString *name in _pages) _pages[name].hidden = none || ![name isEqual:tab];
  // what differs is asked for as its tab opens, and as a request's parts are here, so that the tab says how many
  if ((_parts || [tab isEqual:kChanges]) && ![self noneIn:kChanges]) [_changes ask];
  if (!none) {
    NSView<MVCardPage> *page = [self page:tab];
    self.messages.live = _live;
    page.listWords = _listWords ?: @"";
    [page showParts:_parts ?: @{} of:_entry];
  }
}

- (NSString *)text {
  if (!_entry) return @"";
  if (_parts) return MVNetworkDetailText(_parts);
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  [lines addObject:[_entry[@"url"] length] ? [NSString stringWithFormat:@"%@ %@", _entry[@"method"] ?: @"GET", _entry[@"url"]] : MVNetworkRow(_entry, 0).title];
  [lines addObject:MVNetworkFigures(_entry)];
  if ([_entry[@"at"] length]) [lines addObject:MVFormat(@"At %@", @[_entry[@"at"]])];
  if (!_none.hidden) [lines addObject:_none.stringValue];
  return [lines componentsJoinedByString:@"\n"];
}

- (BOOL)finds:(NSTextFinderAction)action {
  return _entry && [self.shownPage finds:action];
}

- (void)find:(NSTextFinderAction)action {
  if ([self finds:action]) [self.shownPage find:action];
}

- (NSString *)shown {
  return _none.hidden ? self.shownPage.shown ?: @"" : _none.stringValue;
}

- (NSString *)head {
  return _top.said;
}

@end
