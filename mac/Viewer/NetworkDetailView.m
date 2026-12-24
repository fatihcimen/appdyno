// One request of the Network pane, on a card beside the list or in a window of its own: how it ended, whole on a line
// of its own; its address, with what there is to do with it; how its time was spent; and its headers, what was sent and
// what came back, one of the three at a time in a well of its own, a JSON body as its text, its tree or its shape; a
// socket's or a stream's headers and messages. It is drawn at once from what the list has of the request, and filled
// when the parent gives its parts.
#import "Choices.h"
#import "Network.h"
#import "NetworkCard.h"
#import "NetworkHeld.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kInset = 14, kTop = 12, kWellTop = 10, kKindTop = 12, kWordsWide = 360;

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
  NSTextField *_kind, *_none;
  /// The request the editor was opened on to send it again, by its id, and the form the parent gave for it.
  NSString *_repeating;
  MVWaterfall *_fall;
  /// A JSON body as a tree, and a picture, each made as the first shows.
  MVJsonTree *_tree;
  MVBodyPicture *_picture;
  MVSegments *_sections;
  /// A JSON body as it was sent, or its shape as an agent's `shape` reads it: a person's choice, held from one request
  /// to the next; and the room the switch takes, none where the body has no shape.
  MVSegments *_shape;
  NSLayoutConstraint *_shapeGone;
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
    _kind = MVContentText(@"", MVStyleSub);
    _kind.font = MVPaneDigits(11, NSFontWeightRegular);
    _none = MVWrappedText(@"", MVStyleCallout);
    _none.textColor = MVQuietColor();
    _none.alignment = NSTextAlignmentCenter;
    _none.maximumNumberOfLines = 0;
    MVHoldContent(_none);
    _well = [MVWellView new];
    for (NSView *part in @[scroll, _kind, _none]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [_well addSubview:part];
    }
    [NSLayoutConstraint activateConstraints:@[
      [scroll.topAnchor constraintEqualToAnchor:_well.topAnchor
                                       constant:1],
      [scroll.bottomAnchor constraintEqualToAnchor:_well.bottomAnchor],
      [scroll.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor],
      [scroll.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor],
      [_kind.topAnchor constraintEqualToAnchor:_well.topAnchor
                                      constant:kKindTop],
      [_kind.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor
                                           constant:-kInset],
      [_none.centerYAnchor constraintEqualToAnchor:_well.centerYAnchor],
      [_none.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor
                                          constant:kInset],
      [_none.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor
                                           constant:-kInset],
      [_well.heightAnchor constraintGreaterThanOrEqualToConstant:44],
    ]];
    [self makeShape];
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
  _kind.font = MVPaneDigits(11, NSFontWeightRegular);
  [_text.textStorage setAttributedString:[NSAttributedString new]];
  [self fill];
}

/// Body or Shape, in the well's corner beside what it says of the body: a JSON body's switch, which its tree's stands beside.
- (void)makeShape {
  _shape = [[MVSegments alloc] initWithNames:@[@"networkBody", @"networkShape"] titles:@[MVWordFor(@"Body", @"request"), @"Shape"] small:YES];
  _shape.hidden = YES;
  _shape.accessibilityLabel = MVWord(@"Body or its shape");
  __weak MVNetworkDetailView *weak = self;
  _shape.onChoose = ^(__unused NSInteger at) {
    [weak fill];
  };
  _shape.translatesAutoresizingMaskIntoConstraints = NO;
  [_well addSubview:_shape];
  _shapeGone = [_shape.widthAnchor constraintEqualToConstant:0];
  [NSLayoutConstraint activateConstraints:@[
    [_shape.centerYAnchor constraintEqualToAnchor:_kind.centerYAnchor],
    [_shape.trailingAnchor constraintEqualToAnchor:_kind.leadingAnchor
                                          constant:-8],
  ]];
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
  NSString *none = nil, *kind = @"", *json = nil, *shape = nil;
  BOOL pictured = NO;
  NSAttributedString *text = [NSAttributedString new];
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
  else if (at == 0) text = MVNetworkHeadersText(@[@[MVWord(@"Request"), _parts[@"requestHeaders"] ?: @[]], @[MVWord(@"Response"), _parts[@"responseHeaders"] ?: @[]]]);
  else {
    NSString *body = _parts[at == 1 ? @"requestBody" : @"responseBody"], *image = _parts[at == 1 ? @"requestImage" : @"responseImage"];
    double size = [_parts[at == 1 ? @"requestBodySize" : @"responseBodySize"] doubleValue];
    // what came back, as the card's head says how it ended: never that no server was reached beside a cut answer
    MVNetworkEnd end = at == 2 ? MVNetworkEndOf(_entry) : MVNetworkEndWhole;
    if ([body isKindOfClass:NSString.class] && body.length) {
      text = MVNetworkBodyText(body);
      kind = [NSString stringWithFormat:@"%@ · %@", MVNetworkBodyKind(body), MVNetworkSize(size > 0 ? size : body.length)];
      // what arrived of an answer cut off, said to be no more than that
      if (end == MVNetworkEndCut) kind = [NSString stringWithFormat:@"%@ · %@", MVWord(@"Cut off"), kind];
      if ([MVNetworkBodyKind(body) isEqual:@"JSON"]) json = body;
      shape = json ? _parts[at == 1 ? @"requestShape" : @"responseShape"] : nil;
      // its shape in place of its text, as an agent reads it, where a person chose it
      if ([shape isKindOfClass:NSString.class] && _shape.chosen == 1) text = [[NSAttributedString alloc] initWithString:shape attributes:@{NSFontAttributeName: MVPaneMono(11, NSFontWeightRegular), NSForegroundColorAttributeName: MVInkColor()}];
    } else if ([image isKindOfClass:NSString.class] && [(_picture ?: (_picture = [MVBodyPicture pictureIn:_well])) showBase64:image]) {
      kind = [NSString stringWithFormat:@"%@ · %@", _picture.said, MVNetworkSize(size)];
      pictured = YES;
    } else if (size > 0) none = MVNetworkPictureNotKept(_parts[at == 1 ? @"requestHeaders" : @"responseHeaders"], size) ?: MVFormat(@"%@, not text or not kept", @[MVNetworkSize(size)]);
    else if (end == MVNetworkEndCut) none = MVWord(@"Its answer began and was cut off, and none of its body came.");
    else if (end == MVNetworkEndUnreached) none = MVWord(@"It never reached a server.");
    else if (end == MVNetworkEndNothing) none = MVWord(@"Nothing came back before it ended.");
    else if (end == MVNetworkEndByRule) none = MVWord(@"A rule ended it, and nothing came back.");
    else none = MVWord(at == 1 ? @"It sent no body." : @"Nothing came back in its body.");
  }
  // messages follow their end while a person is at it, as a list does, and start there
  NSScrollView *scroll = _text.enclosingScrollView;
  if (at == 3) [self fitText];
  BOOL atEnd = scroll.hidden || NSMaxY(scroll.contentView.documentVisibleRect) >= NSHeight(_text.frame) - 2;
  _kind.stringValue = kind;
  _none.stringValue = none ?: @"";
  _none.hidden = !none;
  __weak MVNetworkDetailView *weak = self;
  BOOL shaped = !none && [shape isKindOfClass:NSString.class];
  _shape.hidden = !shaped;
  _shapeGone.active = !shaped;
  if (json && !_tree) _tree = [MVJsonTree treeIn:_well beside:_shape onSwitch:^{ [weak fill]; }];
  [_tree showJson:none || (shaped && _shape.chosen == 1) ? nil : json];
  _picture.hidden = !pictured;
  scroll.hidden = none != nil || _tree.showing || pictured;
  // what the well's corner says of it stands over the text, not on its first line
  _text.textContainerInset = NSMakeSize(kInset - 5, shaped ? kKindTop + 28 : kind.length ? kKindTop + 18
                                                                                         : kWellTop);
  // the same words again keep what a person selected in them, and where they had scrolled to
  // by their letters: two colours made apart are never one to the text's own comparison
  if (![_text.string isEqual:text.string]) {
    [_text.textStorage setAttributedString:text];
    if (at == 3 && atEnd) {
      [self fitText];
      // the text view is flipped: its end is its height less what the well shows
      NSClipView *clip = scroll.contentView;
      [clip scrollToPoint:NSMakePoint(0, MAX(0, NSHeight(_text.frame) - NSHeight(clip.bounds)))];
      [scroll reflectScrolledClipView:clip];
    }
  }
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

/// A tree and messages keep the rows that hold the words, so that there is no next one to go to.
- (BOOL)finds:(NSTextFinderAction)action {
  if (!_entry || _well.hidden || !_none.hidden) return NO;
  return action == NSTextFinderActionShowFindInterface ? _tree.showing || !_findRow.hidden || !_text.enclosingScrollView.hidden : !_text.enclosingScrollView.hidden && _findRow.hidden;
}

- (void)find:(NSTextFinderAction)action {
  if (![self finds:action]) return;
  if (_tree.showing) return [_tree seek];
  if (!_findRow.hidden) return (void)[self.window makeFirstResponder:_find];
  NSMenuItem *item = [NSMenuItem new];
  item.tag = action;
  [_text performTextFinderAction:item];
}

- (NSString *)shown {
  return _none.hidden ? [_text.string copy] : _none.stringValue;
}

- (NSString *)head {
  return [NSString stringWithFormat:@"%@ | %@", _top.said, _fall.said];
}

@end
