// One request of the Network pane, on a card beside the list or in a window of its own: how it ended, what it is called
// by and what there is to do with it; and under a row of tabs one page at a time in a well of its own, a socket's or a stream's
// messages first. It is drawn at once from what the list has of it, and filled when the parent gives its parts.
#import "Choices.h"
#import "Network.h"
#import "NetworkCard.h"
#import "NetworkDetail.h"
#import "NetworkEditor.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kInset = MVCardInsetWide, kTop = 12;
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

@implementation MVNetworkDetailView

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
    _none = [[MVEmptyState alloc] initWithName:@"networkCardNone" symbol:@"tray" acts:@[] inPane:YES];
    _well = [MVWellView new];
    MVInsetIn(_well, _none.room, NSEdgeInsetsZero);
    [_well.heightAnchor constraintGreaterThanOrEqualToConstant:44].active = YES;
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
  [_none takeTextSize];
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

/// What makes something of a field it shows.
- (void (^)(NSString *, NSDictionary<NSString *, NSString *> *))field {
  __weak MVNetworkDetailView *weak = self;
  return ^(NSString *name, NSDictionary<NSString *, NSString *> *field) {
    if (weak.onField) weak.onField(name, field);
  };
}

/// The page of a tab, in the well.
- (NSView<MVCardPage> *)page:(NSString *)name {
  NSView<MVCardPage> *page = _pages[name];
  if (page) return page;
  MVBodyView *body = nil;
  __weak MVNetworkDetailView *weak = self;
  if ([name isEqual:kSent]) {
    MVRequestPage *sent = [MVRequestPage new];
    page = sent;
    body = sent.body;
  } else if ([name isEqual:kMessages]) {
    MVMessagesPage *messages = [MVMessagesPage new];
    messages.onSeek = ^{
      [weak seek];
    };
    page = messages;
  } else if ([name isEqual:kTiming]) page = [MVTimingPage new];
  else if ([name isEqual:kChanges]) {
    MVChangesPage *differs = [MVChangesPage new];
    differs.changes = _changes;
    differs.onChoose = ^(NSString *key) {
      [weak compareWith:key];
    };
    differs.onAnswer = ^(NSString *key) {
      if (weak.onValue) weak.onValue(@"networkAnswerLike", key);
    };
    differs.whyNoRule = ^NSString *_Nullable {
      return weak.whyOff ? weak.whyOff(@"networkMockFrom") : nil;
    };
    page = differs;
  } else if ([name isEqual:kHeaders]) {
    MVHeadersPage *headers = [MVHeadersPage new];
    headers.onOnly = [self only];
    headers.onField = [self field];
    page = headers;
  } else page = body = [MVBodyView new];
  body.onOnly = [self only];
  body.onField = [self field];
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
  _opens = NO;
  [self fill];
  if ([name isEqual:kMessages]) [self seek];
}

- (void)stepTab:(NSInteger)places {
  if (self.tabs) [_tabs step:places];
}

- (BOOL)tabs {
  return _entry && !_tabs.hidden && !_writes;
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
  [self leaveNew];
  if (self.tabs) [self tabChosen:_tabs.chosen = kChanges];
}

- (void)peekChanges {
  if (!self.tabs) return;
  _opens = NO;
  _tabs.chosen = kChanges;
  [self fill];
}

- (void)setReal:(BOOL)real {
  if (real != _real) [_changes askAgain];
  _real = real;
  _top.real = _held.real = real;
}

- (NSString *)tab {
  return _tabs.chosen;
}

- (NSString *)lastTab {
  return _tab;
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
  NSArray<NSString *> *tabs = socket ? @[kMessages, kHeaders, kTiming, kChanges] : @[kSent, kAnswer, kHeaders, kTiming, kChanges];
  [_tabs offer:tabs];
  if (!same) {
    _parts = nil;
    [self.messages forget];
    // where the list was searched, the tab that has what was found, till a person chooses one
    NSString *found = self.foundTab;
    _opens = !found || ![tabs containsObject:found];
    if (!_opens) _tabs.chosen = found;
  }
  _reading = reading && !_parts;
  [self openTab];
  [self fill];
}

- (void)forget {
  _entry = _parts = nil;
  [_changes forget];
  [self.messages forget];
  // a request opened to send again is no request of another source that has its id, nor is what was typed into it
  _repeating = nil;
  [_held removeFromSuperview];
  _held = nil;
}

- (void)forgetParts {
  _parts = nil;
  [_changes untell];
}

- (void)showParts:(NSDictionary *)parts {
  _parts = parts;
  _reading = NO;
  if ([parts[@"request"] isKindOfClass:NSDictionary.class]) {
    NSMutableDictionary *entry = [parts[@"request"] mutableCopy];
    entry[@"id"] = parts[@"id"];
    // what its answer held, whether it is kept and what it came after, which the list alone heard
    BOOL same = [[_entry[@"id"] description] isEqual:[parts[@"id"] description]];
    for (NSString *own in same ? @[@"graphqlErrors", @"pinned", @"mark", @"came", @"act"] : @[]) entry[own] = _entry[own];
    // its parts are read once, and one under way goes on: the list has heard more of it since
    BOOL later = same && [entry[@"inFlight"] boolValue] && [_entry[@"ms"] doubleValue] > [entry[@"ms"] doubleValue];
    for (NSString *own in later ? @[@"ms", @"messages", @"bytes"] : @[]) entry[own] = _entry[own] ?: entry[own];
    if (same && !entry[@"at"]) entry[@"at"] = _entry[@"at"];
    _entry = entry;
  }
  [self openTab];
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
  if ([self fillEditor] || !_entry) return;
  [self fillHead];
  NSString *tab = _tabs.chosen, *none = [self noneIn:tab];
  _noneSaid = none ?: @"";
  if (none) {
    [_none sayWhole:none];
    [_none mark:[tab isEqual:kChanges] ? @"arrow.left.arrow.right" : @"tray" color:MVQuietColor()];
    _none.waits = [none isEqual:MVWord(@"Reading")];
  }
  _none.hidden = !none;
  for (NSString *name in _pages) _pages[name].hidden = none || ![name isEqual:tab];
  // a text size chosen as another tab showed
  MVTakeTextSizesNow(_well);
  // what differs is asked for as its tab opens, and as a request's parts are here, so that the tab says how many
  if ((_parts || [tab isEqual:kChanges]) && ![self noneIn:kChanges]) [_changes ask];
  if (!none) {
    NSView<MVCardPage> *page = [self page:tab];
    // a file, or a capture that was kept past its stop, holds them too, and has why nothing acts on its requests
    self.messages.live = _live || _offWhy;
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
  if (!_none.hidden) [lines addObject:_noneSaid];
  return [lines componentsJoinedByString:@"\n"];
}

- (BOOL)finds:(NSTextFinderAction)action {
  return _entry && [self.shownPage finds:action];
}

- (void)find:(NSTextFinderAction)action {
  if ([self finds:action]) [self.shownPage find:action];
}

- (NSString *)shown {
  return _none.hidden ? self.shownPage.shown ?: @"" : _noneSaid;
}

- (NSString *)head {
  return _top.said;
}

@end
