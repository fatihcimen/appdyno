// The Network pane's place in the Inspector, which has no room to read a request in: how the capture stands, how many
// requests it has and how many failed, the latest few, and the way to the window of its own where they are read whole.
// The pane stands in that window, so that what it captured stays as either closes; a row clicked here opens the window
// on it, and Start or Stop is here too, so that a capture needs no window to begin.
#import "List.h"
#import "NetworkPane.h"
#import "PaneHead.h"
#import "Place.h"
#import "Words.h"

static const NSUInteger kLatest = 6;

@implementation MVNetworkPane (Side)

- (NSString *)stateSaid {
  return _stands.length ? _stands : MVWord(@"Network capture is off");
}

- (nullable NSString *)goTitle {
  if (_har) return _shut.title;
  if (!_capturing && !_ways.count) return nil;
  return _unstarted ? _begin.title : _go.title;
}

- (BOOL)begins {
  return !_capturing && _begin.begins;
}

- (NSString *)cardTitle {
  return _cardTitle.stringValue;
}

- (NSString *)cardWords {
  return _cardWords.hidden ? @"" : _cardWords.stringValue;
}

- (void)sayIn:(MVEmptyState *)room {
  [room say:self.cardTitle words:self.cardWords];
  [self markRoom:room];
  room.waits = _card.waits;
}

- (NSUInteger)total {
  return MAX(_total, _allRows.count);
}

- (BOOL)capturing {
  return _capturing != nil;
}

/// The newest few by their place in the capture, found in one pass: a HAR of thousands was sorted whole at each layout.
- (NSArray<MVRow *> *)latest:(NSUInteger)count {
  NSMutableArray<MVRow *> *newest = [NSMutableArray arrayWithCapacity:count + 1];
  for (MVRow *row in _allRows) {
    NSInteger at = row.key.integerValue;
    NSUInteger i = newest.count;
    while (i > 0 && newest[i - 1].key.integerValue < at) i--;
    if (i >= count) continue;
    [newest insertObject:row atIndex:i];
    if (newest.count > count) [newest removeLastObject];
  }
  return newest;
}

@end

@implementation MVNetworkSide {
  MVNetworkPane *_pane;
  NSStackView *_stateRow, *_foot;
  NSTextField *_state, *_heading;
  MVEmptyState *_none;
  NSView *_room;
  MVInk *_dot;
  MVList *_latest;
  NSLayoutConstraint *_latestTall;
  MVAccentButton *_go, *_open;
  MVAnswerView *_said;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _pane = [MVNetworkPane new];
    _pane.side = self;
    __weak MVNetworkSide *weak = self;
    _dot = [[MVInk alloc] initWithSymbol:@"circle.fill" color:MVGreen() size:8];
    [_dot.widthAnchor constraintEqualToConstant:10].active = YES;
    // the dot on the first line of what the capture says, which wraps: a probe's, with its count, stood cut at this width
    [_dot.heightAnchor constraintEqualToConstant:16].active = YES;
    _state = MVWrappedText(@"", MVStyleCallout);
    _state.font = [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightRegular];
    _state.textColor = MVQuietColor();
    _state.preferredMaxLayoutWidth = MVInspectorWidth - 48;
    _stateRow = [NSStackView stackViewWithViews:@[_dot, _state]];
    _stateRow.spacing = 6;
    _stateRow.alignment = NSLayoutAttributeTop;
    _heading = MVPaneHeading(@"Latest Requests");
    _latest = [MVList new];
    _latest.inColumn = YES;
    _latest.accessibilityLabel = MVWord(@"Latest Requests");
    [_latest useLines];
    // a row is a way into the window, on that request: none stays chosen here
    _latest.onClick = ^(MVRow *row) {
      [weak openOn:row.key];
    };
    _latestTall = [_latest.heightAnchor constraintEqualToConstant:0];
    // under the window's own hold, so that a short window keeps its size and the list scrolls in it: at Large its rows
    // made a window taller, and one narrower than the Inspector's least shut it
    _latestTall.priority = NSLayoutPriorityDefaultLow;
    _latestTall.active = YES;
    // as tall as its rows, which grow with the text size chosen in Settings: nothing else of them changes with it
    _latest.onHeights = ^{
      [weak fitLatest];
    };
    _open = MVPlacePrimary(@"Open Network Window", @"networkOpenWindow", self, @selector(openWindow:));
    _open.toolTip = MVWord(@"Opens the requests and their details in a window of their own");
    // by the name of the window's own: it does what that one does
    _go = MVPlacePrimary(@"Start", @"networkGo", self, @selector(go:));
    // what Start pressed here came to, as the window's foot says it: with the window shut, a refusal showed nowhere
    _said = [MVAnswerView new];
    // while nothing is listed, what its window says in its room, with the same two buttons under it
    _none = [[MVEmptyState alloc] initWithName:@"networkSide" symbol:@"network" acts:@[_go, _open] inPane:YES];
    _room = _none.room;
    _foot = MVPaneFoot(@[], @[]);
    // the room takes the height there is while nothing is listed, and the gap once something is: with a claim as strong as
    // the room's, either had it, and what is said there stood by the tabs in one window and in the middle of another
    MVPaneFill(self, @[_stateRow, _room, _heading, _latest, _foot, _said, MVPaneGap()], 10);
    [self showPane];
  }
  return self;
}

- (MVNetworkPane *)pane {
  return _pane;
}

- (MVAnswerView *)answer {
  return _said;
}

- (void)dealloc {
  [_pane leaveHome];
}

- (void)setWatching:(BOOL)watching {
  _watching = watching;
  _pane.summaryShown = watching;
}

/// The Inspector it stands in, or will: what made it is what it answers to until it is placed.
- (nullable MVInspector *)inspector {
  id up = self.superview ?: self.nextResponder;
  return [up isKindOfClass:MVInspector.class] ? up : nil;
}

- (nullable NSWindow *)hostWindow {
  return self.window ?: self.inspector.window;
}

- (nullable NSString *)deviceName {
  return self.inspector.deviceName;
}

- (void)openWindow:(id)sender {
  [_pane openWindowThen:nil];
}

- (void)openOn:(NSString *)key {
  MVNetworkPane *pane = _pane;
  [pane openWindowThen:^{
    [pane chooseRequest:key];
  }];
}

- (void)go:(id)sender {
  [_pane go:sender];
}

- (void)showState {
  _state.stringValue = _pane.stateSaid;
  _dot.hidden = !_pane.capturing;
}

/// The latest requests as tall as their rows.
- (void)fitLatest {
  _latestTall.constant = _latest.rows.count * ((NSTableView *)_latest.documentView).rowHeight;
}

/// Its two buttons under the latest requests, or under what is said in their place: one that has the keyboard keeps it,
/// as Start does while the first request comes.
- (void)offerUnder:(BOOL)none {
  NSStackView *place = none ? _none : _foot;
  if (_go.superview == place) return;
  NSResponder *keyed = self.window.firstResponder;
  if (none) {
    [_none offer:@[_go, _open]];
  } else {
    [_foot addView:_go inGravity:NSStackViewGravityLeading];
    [_foot addView:_open inGravity:NSStackViewGravityTrailing];
  }
  if (keyed == _go || keyed == _open) [self.window makeFirstResponder:keyed];
}

- (void)showPane {
  [self showState];
  NSString *go = _pane.goTitle;
  _go.hidden = !go;
  if (go) _go.title = go;
  // while nothing is listed, what the window says in its room; then the latest requests in their place
  BOOL none = _pane.total == 0;
  // the one filled button is what a person came for: a capture's start, and once there are requests, their window
  _go.quiet = !none || _pane.capturing;
  _go.begins = _pane.begins;
  _open.quiet = none;
  [self offerUnder:none];
  _room.hidden = _none.hidden = !none;
  if (none) [_pane sayIn:_none];
  // that the capture is off is what the words under it say, with Start
  _stateRow.hidden = none && !_pane.capturing;
  NSArray<MVRow *> *latest = none ? @[] : [_pane latest:kLatest];
  _heading.hidden = _latest.hidden = !latest.count;
  _latest.rows = latest;
  [self fitLatest];
  _open.accessibilityValue = _pane.total ? MVFormat(_pane.total == 1 ? @"%@ request" : @"%@ requests", @[MVCount(_pane.total)]) : nil;
}

@end
