// One request of the Network pane, on a card beside the list or in a window of its own: how it ended, whole on a line
// of its own; its address, with what there is to do with it; how its time was spent; and its headers, what was sent and
// what came back, one of the three at a time in a well of its own; a socket's or a stream's headers and messages. It is
// drawn at once from what the list has of the request, and filled when the parent gives its parts.
#import "Choices.h"
#import "Network.h"
#import "NetworkCard.h"
#import "NetworkHeld.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kInset = 14, kTop = 12, kWellTop = 10, kWordsWide = 360;

/// Where what was sent and what came back is read: the window's own ground, from edge to edge, under one line.
@interface MVWellView : NSView
@end

@implementation MVWellView
- (void)drawRect:(NSRect)dirty {
  [MVRule(0.12) setFill];
  NSRectFillUsingOperation(NSMakeRect(0, NSMaxY(self.bounds) - 1, NSWidth(self.bounds), 1), NSCompositingOperationSourceOver);
}
@end

/// Its messages are sought as a person types, once they pause.
@interface MVNetworkDetailView () <NSSearchFieldDelegate, MVTakesTextSize>
@end

@implementation MVNetworkDetailView {
  MVNetworkHead *_top;
  NSTextField *_none;
  /// The request the editor was opened on to send it again, by its id, and the form the parent gave for it.
  NSString *_repeating;
  MVWaterfall *_fall;
  /// What was sent and what came back, each made as it first shows: one keeps its place while the other is read.
  MVBodyView *_sent, *_answer;
  MVHeadersPage *_headers;
  MVSegments *_sections;
  NSSearchField *_find;
  /// How many messages there are and match, beside the words they are sought by: over the well, it would hide one.
  NSTextField *_count;
  NSStackView *_findRow, *_rows, *_all;
  /// A request a rule holds is edited here in place of its well, made as the first is shown.
  MVNetworkHeldView *_held;
  NSTextView *_text;
  NSView *_well;
  NSDictionary *_entry, *_parts, *_said;
  BOOL _reading;
}

/// The count wraps at the width the card has, which the window gives it.
- (void)layout {
  [super layout];
  CGFloat wide = NSWidth(_findRow.frame);
  if (wide <= 0 || fabs(_count.preferredMaxLayoutWidth - wide) < 0.5) return;
  _count.preferredMaxLayoutWidth = wide;
  [super layout];
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _top = [MVNetworkHead new];
    __weak MVNetworkDetailView *weak = self;
    _top.onDeed = ^(NSString *name) {
      if (weak.onAct) weak.onAct(name);
    };
    _fall = [MVWaterfall new];
    _sections = [[MVSegments alloc] initWithNames:@[@"networkHeaders", @"networkRequest", @"networkResponse", @"networkMessages"] titles:@[@"Headers", @"Request", @"Response", @"Messages"] small:YES];
    _sections.onChoose = ^(NSInteger at) {
      [weak fill];
      if (at == 3) [weak seek:nil];
    };
    _find = MVNetworkMessagesFind(self, @selector(seek:));
    _find.delegate = self;
    // the search as wide as the card, and how many under it, on a second line where a language needs one
    _count = MVWrappedText(@"", MVStyleSub);
    MVHoldContent(_count);
    _count.maximumNumberOfLines = 0;
    _count.preferredMaxLayoutWidth = kWordsWide;
    _findRow = MVPaneStack(@[_find, _count], 4);
    _findRow.hidden = YES;
    NSScrollView *scroll = [NSTextView scrollableTextView];
    _text = scroll.documentView;
    _text.identifier = @"networkDetail";
    _text.accessibilityLabel = MVWord(@"The request chosen");
    _text.editable = NO;
    _text.selectable = YES;
    _text.drawsBackground = NO;
    _text.usesFindBar = YES;
    _text.textContainerInset = NSMakeSize(kInset - 5, kWellTop);
    scroll.drawsBackground = NO;
    scroll.autohidesScrollers = YES;
    _none = MVWrappedText(@"", MVStyleCallout);
    _none.textColor = MVQuietColor();
    _none.alignment = NSTextAlignmentCenter;
    _none.maximumNumberOfLines = 0;
    MVHoldContent(_none);
    _well = [MVWellView new];
    for (NSView *part in @[scroll, _none]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [_well addSubview:part];
    }
    [NSLayoutConstraint activateConstraints:@[
      [scroll.topAnchor constraintEqualToAnchor:_well.topAnchor
                                       constant:1],
      [scroll.bottomAnchor constraintEqualToAnchor:_well.bottomAnchor],
      [scroll.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor],
      [scroll.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor],
      [_none.centerYAnchor constraintEqualToAnchor:_well.centerYAnchor],
      [_none.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor
                                          constant:kInset],
      [_none.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor
                                           constant:-kInset],
      [_well.heightAnchor constraintGreaterThanOrEqualToConstant:44],
    ]];
    [_well setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _rows = MVPaneStack(@[_top, _fall, _sections, _findRow], 8);
    NSView *head = MVInsetIn([NSView new], _rows, NSEdgeInsetsMake(kTop, kInset, 0, kInset));
    _all = MVPaneFill(self, @[head, _well], 10);
    // each as wide as the card, whatever it holds: a text view asks for no width of its own, nor a holder of what it holds
    for (NSView *part in @[head, _well]) [part.widthAnchor constraintEqualToAnchor:_all.widthAnchor].active = YES;
    _live = YES;
    MVTakeTextSizes(self);
  }
  return self;
}

/// The text size chosen again: the same words set again in it, which keeping them as they were would not.
- (void)takeTextSize {
  [_text.textStorage setAttributedString:[NSAttributedString new]];
  [self fill];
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

- (MVHeadersPage *)headers {
  if (_headers) return _headers;
  _headers = [MVHeadersPage new];
  _headers.onOnly = [self only];
  [self fillWell:_headers];
  return _headers;
}

/// The body that came back, or that was sent, in the well.
- (MVBodyView *)bodyOf:(BOOL)answer {
  MVBodyView *had = answer ? _answer : _sent;
  if (had) return had;
  MVBodyView *body = [MVBodyView new];
  [self fillWell:body];
  __weak MVNetworkDetailView *weak = self;
  body.onOnly = [self only];
  body.onAnswer = ^(NSString *path) {
    if (weak.onValue) weak.onValue(@"networkMockFrom", path);
  };
  body.whyNoRule = ^NSString *_Nullable {
    return weak.whyOff ? weak.whyOff(@"networkMockFrom") : nil;
  };
  if (answer) _answer = body;
  else _sent = body;
  return body;
}

/// The body the card shows now; nil where it shows something else.
- (nullable MVBodyView *)body {
  return _answer && !_answer.hidden ? _answer : _sent && !_sent.hidden ? _sent
                                                                       : nil;
}

- (void)setWhyOff:(NSString *_Nullable (^_Nullable)(NSString *))whyOff {
  _whyOff = [whyOff copy];
  _top.whyOff = whyOff;
}

/// The messages are asked for again: their tab chosen, or the words they are sought by changed.
- (void)controlTextDidChange:(NSNotification *)note {
  [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(seek:) object:nil];
  [self performSelector:@selector(seek:) withObject:nil afterDelay:0.3];
}

- (void)seek:(id)sender {
  if (self.onAct) self.onAct(@"networkMessages");
}

- (NSString *)messageWords {
  return [_find.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
}

/// A socket's messages, where they are the request's shown: one asked for before another was chosen is not.
- (void)showMessages:(NSDictionary *)said {
  if (![[said[@"id"] description] isEqual:[_entry[@"id"] description]]) return;
  _said = said;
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

- (void)setReal:(BOOL)real {
  _real = real;
  _top.real = real;
  _held.real = real;
}

- (NSInteger)section {
  return _sections.chosen;
}

/// The request the list has, at once: its head from what its row says, and its well waiting where its parts are asked for.
- (void)showEntry:(NSDictionary *)entry reading:(BOOL)reading {
  // by its name as words: the list names a request by a string, and its parts by a number
  BOOL same = _entry[@"id"] && [[_entry[@"id"] description] isEqual:[entry[@"id"] description]];
  _entry = entry;
  // a socket or a stream has its headers and its messages, and no body of its own to read
  BOOL socket = [entry[@"kind"] isKindOfClass:NSString.class];
  for (NSInteger at = 1; at < 4; at++) [_sections setShown:(at == 3) == socket at:at];
  if (!same) {
    _parts = _said = nil;
    _find.stringValue = @"";
    // what failed is opened for what came back, and a socket for what it said
    _sections.chosen = socket ? 3 : MVNetworkFailed(entry) || [entry[@"how"] isKindOfClass:NSString.class] ? 2
                                                                                                           : 0;
  }
  _reading = reading && !_parts;
  [self fill];
}

- (void)forget {
  _entry = _parts = _said = nil;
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

/// The head of the card, and how its time was spent.
- (void)fillHead {
  [_top showEntry:_entry];
  NSDictionary *timings = [_parts[@"timings"] isKindOfClass:NSDictionary.class] ? _parts[@"timings"] : nil;
  [_fall showTimings:timings];
  _fall.hidden = !_fall.shown;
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

/// A request a rule holds has its editor in place of its sections and its well, and none other has it.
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
  _sections.hidden = _well.hidden = holding;
  _all.edgeInsets = NSEdgeInsetsMake(0, 0, holding ? kInset : 0, 0);
  if (holding) {
    _findRow.hidden = YES;
    [_held showEntry:_entry];
  }
  return holding;
}

/// The well: the section chosen, or in its place why there is nothing to read in it.
- (void)fill {
  if (!_entry) return;
  [self fillHead];
  if ([self fillHeld]) return;
  NSString *none = nil;
  NSAttributedString *text = nil;
  NSInteger at = _sections.chosen;
  NSString *lost = _parts ? MVNetworkNotKept(_parts) : nil;
  _findRow.hidden = at != 3;
  if (at == 3) {
    text = MVNetworkMessagesText(_said[@"list"] ?: @[]);
    none = MVNetworkMessagesNone(_said, _entry, _live);
    _count.stringValue = _said ? MVNetworkMessagesCount(_said) : @"";
  } else if ([_entry[@"how"] isEqual:@"passed"]) none = MVWord(@"Only its host is seen: the app took no certificate of this capture. Trust the capture's CA in the Device pane to read it whole.");
  else if (_reading) none = MVWord(@"Reading");
  else if (lost) none = lost;
  else if (!_parts) none = _why ?: MVWord(@"This way of capturing keeps no headers or bodies.");
  else if (at == 0) {
    self.headers.listWords = _listWords ?: @"";
    [_headers showParts:_parts of:_entry];
  } else {
    MVBodyView *body = [self bodyOf:at == 2];
    body.listWords = _listWords ?: @"";
    [body showParts:_parts of:_entry answer:at == 2];
  }
  _none.stringValue = none ?: @"";
  _none.hidden = !none;
  _headers.hidden = none || text || at != 0;
  _sent.hidden = none || text || at != 1;
  _answer.hidden = none || text || at != 2;
  [self setText:none ? nil : text follows:at == 3];
}

/// The words of its headers or its messages; the same words again keep what a person selected in them, and where they
/// had scrolled to. Messages follow their end while a person is at it, as a list does, and start there.
- (void)setText:(nullable NSAttributedString *)text follows:(BOOL)follows {
  NSScrollView *scroll = _text.enclosingScrollView;
  if (follows) [self fitText];
  BOOL atEnd = scroll.hidden || NSMaxY(scroll.contentView.documentVisibleRect) >= NSHeight(_text.frame) - 2;
  scroll.hidden = !text;
  // by their letters: two colours made apart are never one to the text's own comparison
  if (!text || [_text.string isEqual:text.string]) return;
  [_text.textStorage setAttributedString:text];
  if (!follows || !atEnd) return;
  [self fitText];
  // the text view is flipped: its end is its height less what the well shows
  NSClipView *clip = scroll.contentView;
  [clip scrollToPoint:NSMakePoint(0, MAX(0, NSHeight(_text.frame) - NSHeight(clip.bounds)))];
  [scroll reflectScrolledClipView:clip];
}

/// The text view as tall as its text now, not at the next pass: where its end is, is read and scrolled to by that.
- (void)fitText {
  [_text.layoutManager ensureLayoutForTextContainer:_text.textContainer];
  [_text sizeToFit];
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

/// Messages keep those that hold the words, so that there is no next one to go to.
- (BOOL)finds:(NSTextFinderAction)action {
  if (!_entry || _well.hidden || !_none.hidden) return NO;
  if (self.body) return [self.body finds:action];
  if (_headers && !_headers.hidden) return [_headers finds:action];
  return action == NSTextFinderActionShowFindInterface || _findRow.hidden;
}

- (void)find:(NSTextFinderAction)action {
  if (![self finds:action]) return;
  if (self.body) return [self.body find:action];
  if (_headers && !_headers.hidden) return [_headers find:action];
  if (!_findRow.hidden) return (void)[self.window makeFirstResponder:_find];
  NSMenuItem *item = [NSMenuItem new];
  item.tag = action;
  [_text performTextFinderAction:item];
}

- (NSString *)shown {
  if (!_none.hidden) return _none.stringValue;
  return self.body ? self.body.shown : _headers && !_headers.hidden ? _headers.shown
                                                                    : [_text.string copy];
}

- (NSString *)head {
  return [NSString stringWithFormat:@"%@ | %@", _top.said, _fall.said];
}

@end
