// One request of the Network pane, on a card under the list: how it ended and what there is to do with it, its
// address, how its time was spent, and its headers, what was sent and what came back, one of the three at a time in a
// well of its own; a socket's or a stream's headers and messages. It is drawn at once from what the list has of the
// request, and filled when the parent gives its parts.
#import "Network.h"
#import "NetworkCard.h"
#import "NetworkHeld.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kWellRound = 9, kWellInset = 10;

/// The calmest ground of the pane, for what is read closely: lighter than its card in the light look, darker in the dark.
@interface MVWellView : NSView
@end

@implementation MVWellView
- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  BOOL dark = MVIsDark(self.effectiveAppearance);
  self.layer.backgroundColor = (dark ? [NSColor colorWithSRGBRed:0x0A / 255.0 green:0x0E / 255.0 blue:0x2E / 255.0 alpha:0.45] : [NSColor colorWithWhite:1 alpha:0.55]).CGColor;
  self.layer.borderColor = MVRule(0.16).CGColor;
}
@end

/// Its messages are sought as a person types, once they pause.
@interface MVNetworkDetailView () <NSSearchFieldDelegate>
@end

@implementation MVNetworkDetailView {
  MVInk *_mark;
  NSTextField *_code, *_reason, *_address, *_kind, *_none;
  MVSymbolButton *_curl, *_mock, *_repeat, *_editRepeat, *_wide;
  /// The request the editor was opened on to send it again, by its id, and the form the parent gave for it.
  NSString *_repeating;
  MVWaterfall *_fall;
  /// A JSON body as a tree, and a picture, each made as the first shows.
  MVJsonTree *_tree;
  MVBodyPicture *_picture;
  MVSegments *_sections;
  NSSearchField *_find;
  /// How many messages there are and match, beside the words they are sought by: over the well, it would hide one.
  NSTextField *_count;
  NSStackView *_findRow, *_rows;
  /// A request a rule holds is edited here in place of its well, made as the first is shown.
  MVNetworkHeldView *_held;
  NSTextView *_text;
  NSView *_well;
  NSDictionary *_entry, *_parts, *_said;
  BOOL _reading;
}

/// The address and the count wrap at the width the card has, which the window gives it.
- (void)layout {
  [super layout];
  CGFloat wide = NSWidth(_address.frame);
  if (wide <= 0 || fabs(_address.preferredMaxLayoutWidth - wide) < 0.5) return;
  _address.preferredMaxLayoutWidth = _count.preferredMaxLayoutWidth = wide;
  [super layout];
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _mark = [[MVInk alloc] initWithSymbol:@"circle" color:MVQuietColor() size:13];
    _code = MVContentText(@"", MVStyleStrong);
    _code.font = [NSFont monospacedDigitSystemFontOfSize:13 weight:NSFontWeightSemibold];
    _reason = MVContentText(@"", MVStyleCallout);
    _reason.textColor = MVQuietColor();
    _reason.lineBreakMode = NSLineBreakByTruncatingTail;
    [_reason setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    [_reason setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _curl = [MVSymbolButton buttonNamed:@"networkCurl" symbol:@"doc.on.doc" size:13 label:@"Copy as cURL" target:self action:@selector(pressed:)];
    _mock = [MVSymbolButton buttonNamed:@"networkMockFrom" symbol:@"arrow.triangle.turn.up.right.diamond" size:13 label:@"Mock This Answer" target:self action:@selector(pressed:)];
    _repeat = [MVSymbolButton buttonNamed:@"networkRepeat" symbol:@"arrow.clockwise" size:13 label:@"Repeat" target:self action:@selector(pressed:)];
    _editRepeat = [MVSymbolButton buttonNamed:@"networkEditRepeat" symbol:@"square.and.pencil" size:13 label:@"Edit and Repeat" target:self action:@selector(pressed:)];
    _wide = [MVSymbolButton buttonNamed:@"networkFull" symbol:@"arrow.up.left.and.arrow.down.right" size:12 label:@"Open Full" target:self action:@selector(pressed:)];
    [_mark.widthAnchor constraintEqualToConstant:16].active = YES;
    [_code setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSStackView *head = [NSStackView stackViewWithViews:@[_mark, _code, _reason, _curl, _mock, _repeat, _editRepeat, _wide]];
    head.spacing = 6;
    _address = MVContentText(@"", MVStyleSub);
    _address.maximumNumberOfLines = 2;
    _address.lineBreakMode = NSLineBreakByTruncatingMiddle;
    _address.cell.wraps = YES;
    _address.cell.truncatesLastVisibleLine = YES;
    _address.selectable = YES;
    _address.preferredMaxLayoutWidth = MVInspectorWidth - 2 * 16 - 2 * 14;
    _fall = [MVWaterfall new];
    _sections = [[MVSegments alloc] initWithNames:@[@"networkHeaders", @"networkRequest", @"networkResponse", @"networkMessages"] titles:@[@"Headers", @"Request", @"Response", @"Messages"] small:YES];
    __weak MVNetworkDetailView *weak = self;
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
    _count.preferredMaxLayoutWidth = _address.preferredMaxLayoutWidth;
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
    _text.textContainerInset = NSMakeSize(kWellInset - 5, kWellInset);
    scroll.drawsBackground = NO;
    scroll.autohidesScrollers = YES;
    _kind = MVContentText(@"", MVStyleSub);
    _kind.font = [NSFont monospacedDigitSystemFontOfSize:10 weight:NSFontWeightRegular];
    _none = MVWrappedText(@"", MVStyleCallout);
    _none.textColor = MVQuietColor();
    _none.alignment = NSTextAlignmentCenter;
    _none.maximumNumberOfLines = 0;
    MVHoldContent(_none);
    _well = [MVWellView new];
    _well.wantsLayer = YES;
    _well.layer.cornerRadius = kWellRound;
    _well.layer.cornerCurve = kCACornerCurveContinuous;
    _well.layer.borderWidth = 1;
    _well.layer.masksToBounds = YES;
    for (NSView *part in @[scroll, _kind, _none]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [_well addSubview:part];
    }
    [NSLayoutConstraint activateConstraints:@[
      [scroll.topAnchor constraintEqualToAnchor:_well.topAnchor],
      [scroll.bottomAnchor constraintEqualToAnchor:_well.bottomAnchor],
      [scroll.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor],
      [scroll.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor],
      [_kind.topAnchor constraintEqualToAnchor:_well.topAnchor
                                      constant:6],
      [_kind.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor
                                           constant:-kWellInset],
      [_none.centerYAnchor constraintEqualToAnchor:_well.centerYAnchor],
      [_none.leadingAnchor constraintEqualToAnchor:_well.leadingAnchor
                                          constant:kWellInset],
      [_none.trailingAnchor constraintEqualToAnchor:_well.trailingAnchor
                                           constant:-kWellInset],
      [_well.heightAnchor constraintGreaterThanOrEqualToConstant:44],
    ]];
    [_well setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    NSStackView *rows = _rows = MVPaneStack(@[head, _address, _fall, _sections, _findRow, _well], 8);
    // as wide as the card, whatever it holds: a text view asks for no width of its own
    [_well.widthAnchor constraintEqualToAnchor:rows.widthAnchor].active = YES;
    NSView *card = MVCard(rows, 12);
    card.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:card];
    [NSLayoutConstraint activateConstraints:@[
      [card.topAnchor constraintEqualToAnchor:self.topAnchor],
      [card.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [card.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [card.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    ]];
    _live = YES;
  }
  return self;
}

- (void)pressed:(NSButton *)sender {
  if (self.onAct) self.onAct(sender.identifier);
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
  _curl.enabled = _mock.enabled = _repeat.enabled = _editRepeat.enabled = live;
  NSString *ended = _offWhy ?: MVWord(@"The capture has ended. Its requests can still be searched; copying, mocking and saving need a capture that runs.");
  _curl.toolTip = live ? MVWord(_real ? @"Copy as cURL with Real Values" : @"Copy as cURL") : ended;
  _mock.toolTip = live ? MVWord(@"Mock This Answer") : ended;
  _repeat.toolTip = live ? MVWord(@"Repeat: send it again from this Mac") : ended;
  _editRepeat.toolTip = live ? MVWord(@"Edit and Repeat") : ended;
  _curl.accessibilityLabel = _curl.toolTip;
}

- (void)setReal:(BOOL)real {
  _real = real;
  _held.real = real;
  self.live = _live;
}

- (void)setFull:(BOOL)full {
  _full = full;
  [_wide paint:full ? @"arrow.down.right.and.arrow.up.left" : @"arrow.up.left.and.arrow.down.right" color:MVInkColor()];
  _wide.toolTip = MVWord(full ? @"Back to the List" : @"Open Full");
  _wide.accessibilityLabel = _wide.toolTip;
  _address.maximumNumberOfLines = full ? 6 : 2;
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
    _entry = entry;
  }
  [self fill];
}

/// The head of the card: the mark and the status of the row it belongs to, in a word what that status means, and how much came.
- (void)fillHead {
  MVRow *row = MVNetworkRow(_entry, 0);
  NSInteger status = [_entry[@"status"] integerValue];
  [_mark paint:row.symbol ?: @"checkmark.circle" color:row.tint ?: MVQuietColor()];
  _code.stringValue = row.code ?: @"";
  _code.hidden = !row.code;
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  NSString *how = MVNetworkFigures(@{@"how": _entry[@"how"] ?: @"", @"to": _entry[@"to"] ?: @"", @"unset": _entry[@"unset"] ?: @""});
  if (how.length) [says addObject:how];
  else if ([_entry[@"inFlight"] boolValue]) [says addObject:MVNetworkFigures(_entry)];
  else if ([_entry[@"error"] length]) [says addObject:[_entry[@"error"] description]];
  // the system calls 200 "no error", which reads as if one had been looked for
  else if (status > 0) [says addObject:status == 200 ? @"OK" : [NSHTTPURLResponse localizedStringForStatusCode:status].capitalizedString];
  if (_entry[@"ms"] && ![_entry[@"inFlight"] boolValue] && [_entry[@"ms"] doubleValue] > 0) [says addObject:MVNetworkTook([_entry[@"ms"] doubleValue])];
  if ([_entry[@"bytes"] doubleValue] > 0) [says addObject:MVNetworkSize([_entry[@"bytes"] doubleValue])];
  _reason.stringValue = [says componentsJoinedByString:@" · "];
  // an answer to make a rule of, or a request to make again, is not what a socket or a host passed unread has
  _mock.hidden = [_entry[@"kind"] isKindOfClass:NSString.class] || [_entry[@"how"] isEqual:@"passed"];
  _curl.hidden = [_entry[@"how"] isEqual:@"passed"];
  _repeat.hidden = _editRepeat.hidden = _mock.hidden || [_entry[@"inFlight"] boolValue];
  _reason.toolTip = _reason.stringValue;
  NSMutableAttributedString *address = [[NSMutableAttributedString alloc] initWithString:[[(_entry[@"method"] ?: @"GET") description].uppercaseString stringByAppendingString:@"  "] attributes:@{NSFontAttributeName: [NSFont systemFontOfSize:10 weight:NSFontWeightSemibold], NSForegroundColorAttributeName: MVQuietColor()}];
  [address appendAttributedString:[[NSAttributedString alloc] initWithString:[_entry[@"url"] description] ?: @"" attributes:@{NSFontAttributeName: [NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular], NSForegroundColorAttributeName: MVInkColor()}]];
  _address.attributedStringValue = address;
  _address.toolTip = [NSString stringWithFormat:@"#%@ %@", _entry[@"id"] ?: @"", _entry[@"url"] ?: @""];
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
    _held.onSend = ^(NSDictionary *control) {
      [weak closeRepeat:control];
      if (weak.onHeld && control.count) weak.onHeld(control);
    };
  }
  _held.hidden = !holding;
  _sections.hidden = _well.hidden = holding;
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
  NSString *none = nil, *kind = @"", *json = nil;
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
    if ([body isKindOfClass:NSString.class] && body.length) {
      text = MVNetworkBodyText(body);
      kind = [NSString stringWithFormat:@"%@ · %@", MVNetworkBodyKind(body), MVNetworkSize(size > 0 ? size : body.length)];
      if ([MVNetworkBodyKind(body) isEqual:@"JSON"]) json = body;
    } else if ([image isKindOfClass:NSString.class] && [(_picture ?: (_picture = [MVBodyPicture pictureIn:_well])) showBase64:image]) {
      kind = [NSString stringWithFormat:@"%@ · %@", _picture.said, MVNetworkSize(size)];
      pictured = YES;
    } else if (size > 0) none = MVNetworkPictureNotKept(_parts[at == 1 ? @"requestHeaders" : @"responseHeaders"], size) ?: MVFormat(@"%@, not text or not kept", @[MVNetworkSize(size)]);
    else if (at == 2 && [_entry[@"error"] length] && ![_entry[@"how"] isKindOfClass:NSString.class]) none = MVWord(@"It never reached a server.");
    else if (at == 2 && [@[@"failed", @"unmatched", @"lost"] containsObject:_entry[@"how"] ?: @""]) none = MVWord(@"A rule ended it, and nothing came back.");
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
  if (json && !_tree) _tree = [MVJsonTree treeIn:_well beside:_kind onSwitch:^{ [weak fill]; }];
  [_tree showJson:none ? nil : json];
  _picture.hidden = !pictured;
  scroll.hidden = none != nil || _tree.showing || pictured;
  // what the well's corner says of it stands over the text, not on its first line
  _text.textContainerInset = NSMakeSize(kWellInset - 5, kind.length ? kWellInset + 14 : kWellInset);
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

- (NSString *)shown {
  return _none.hidden ? [_text.string copy] : _none.stringValue;
}

- (NSString *)head {
  return [@[_code.stringValue, _reason.stringValue, _address.stringValue, _fall.said] componentsJoinedByString:@" | "];
}

@end
