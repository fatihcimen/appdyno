// A request a rule holds, on the Network pane's card: what of it is held and the seconds left before it goes on as it
// was, its parts to edit (the request's method and address, or the answer's status; its headers, one a line, and its
// body), and the actions to send or fail it. The parent tells what changed from what it showed.
// Its time stands still while a person types in it, and Add 30 s gives it more time, each by its holder, up to the
// longest a pause is; a refusal leaves what was typed, to send again.
#import "NetworkHeld.h"
#import "Network.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// The op's word for each way to fail a held request, and its name here.
static NSString *const kHeldFails[][2] = {
    {@"offline", @"Offline"},
    {@"timeout", @"Timeout"},
    {@"reset", @"Connection Lost"},
    {@"dns", @"No Such Host"},
    {@"tls", @"TLS Failure"},
    {@"stall", @"Stall After Headers"},
    {@"cut", @"Cut Off Half Way"},
};
enum { kHeldFailCount = sizeof kHeldFails / sizeof kHeldFails[0] };
/// How much time to add, in ms; and how often its time is asked for while a person types, in seconds,
/// each second where little of it is left.
static const double kLonger = 30000, kPauseStep = 5, kPauseShort = 6;

@interface MVNetworkHeldView () <NSTextFieldDelegate, NSTextViewDelegate>
@end

@implementation MVNetworkHeldView {
  NSTextField *_say, *_method, *_url, *_status, *_issue, *_bodyTitle;
  MVInk *_clock;
  NSView *_warning;
  NSTextView *_headers, *_body;
  NSView *_requestRow, *_statusRow;
  NSPopUpButton *_fail;
  MVAccentButton *_go, *_again;
  NSButton *_cancel, *_longer;
  /// What it sent is not answered yet: nothing is sent again till it is, and a refusal leaves what was typed; and the
  /// request it was sent for, whose answer alone is its own.
  BOOL _waiting;
  NSString *_waitingFor;
  /// A field had the keyboard from then, with that many seconds left, and so many were asked for since.
  NSDate *_pausedAt;
  double _pausedLeft, _given;
  /// It edits a request to send again, not one a rule holds.
  BOOL _repeating;
  NSDictionary *_entry, *_held;
  NSTimer *_tick;
  NSButton *_shows;
}

/// A field under its name.
static NSView *named(NSString *label, NSView *control) {
  NSTextField *name = MVText(label, MVStyleSub);
  control.accessibilityLabel = MVWord(label);
  return MVPaneStack(@[name, control], 3);
}

- (NSTextField *)field:(NSString *)name holding:(NSString *)placeholder {
  NSTextField *field = MVSendField(name, placeholder, placeholder, self, @selector(letGo:));
  field.delegate = self;
  field.usesSingleLineMode = YES;
  field.lineBreakMode = NSLineBreakByTruncatingMiddle;
  field.font = [NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular];
  return field;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _say = MVWrappedText(@"", MVStyleCallout);
    MVHoldContent(_say);
    _clock = [[MVInk alloc] initWithSymbol:@"timer" color:MVQuietColor() size:13];
    _issue = MVWrappedText(@"", MVStyleCallout);
    _issue.identifier = @"networkHeldIssue";
    MVHoldContent(_issue);
    _warning = [NSStackView stackViewWithViews:@[[[MVInk alloc] initWithSymbol:@"exclamationmark.triangle.fill" color:MVOrange() size:13], _issue]];
    _warning.hidden = YES;
    _method = [self field:@"networkHeldMethod" holding:@"GET"];
    [_method.widthAnchor constraintEqualToConstant:72].active = YES;
    _url = [self field:@"networkHeldUrl" holding:@"https://"];
    _status = [self field:@"networkHeldStatus" holding:@"200"];
    [_status.widthAnchor constraintEqualToConstant:72].active = YES;
    _method.accessibilityLabel = MVWord(@"Method");
    _url.accessibilityLabel = MVWord(@"Address");
    _status.accessibilityLabel = MVWord(@"Status");
    _requestRow = [NSStackView stackViewWithViews:@[named(@"Method", MVFieldPlate(_method, nil)), named(@"Address", MVFieldPlate(_url, nil))]];
    _statusRow = named(@"Status", MVFieldPlate(_status, nil));
    NSView *headers, *body;
    _headers = MVNetworkEditor(@"Headers (one per line)", @"networkHeldHeaders", &headers);
    _body = MVNetworkEditor(@"Request Body", @"networkHeldBody", &body);
    _headers.delegate = _body.delegate = self;
    _go = MVPlacePrimary(@"Send Request", @"networkRelease", self, @selector(letGo:));
    _fail = [NSPopUpButton new];
    _fail.pullsDown = YES;
    _fail.identifier = @"networkHeldFail";
    _fail.accessibilityLabel = MVWord(@"Fail");
    [_fail addItemWithTitle:MVWord(@"Fail")];
    for (NSInteger i = 0; i < kHeldFailCount; i++) [_fail addItemWithTitle:MVWord(kHeldFails[i][1])];
    _fail.target = self;
    _fail.action = @selector(failChosen:);
    _fail.toolTip = MVWord(@"Fail it as a rule would, before the app has it");
    // what lets it go stands first, in sight however short the card is; the parts under it scroll
    _again = MVPlacePrimary(@"Send Again", @"networkRepeatSend", self, @selector(letGo:));
    _cancel = MVPlaceButton(@"Cancel", @"networkRepeatCancel", self, @selector(cancel:));
    _longer = MVPlaceButton(@"Add 30 s", @"networkHoldLonger", self, @selector(longer:));
    _longer.toolTip = MVWord(@"Holds it 30 seconds longer, up to 10 minutes from when it was paused");
    // a hidden value is edited as it was sent: the switch stands where the refusal of one sends a person
    _shows = [NSButton checkboxWithTitle:MVWord(@"Show Real Values") target:self action:@selector(realChosen:)];
    _shows.identifier = @"networkHeldReal";
    // the least a pointer is sure to land on, its row as tall
    [_shows.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
    // its time and more of it; what lets it go; and over the fields it changes the switch, a row of its own: beside the
    // buttons it put the last of them past a narrow card's edge
    NSStackView *timing = [NSStackView stackViewWithViews:@[_clock, _say]], *acting = [NSStackView stackViewWithViews:@[_go, _fail, _again, _cancel]];
    NSView *saying = MVPlaceRow(timing, @[_longer]);
    NSStackView *top = MVPaneStack(@[saying, acting, _warning, _shows], 8);
    // each row the editor's width, its words from its leading edge
    for (NSView *row in @[saying, _warning]) [row.widthAnchor constraintEqualToAnchor:top.widthAnchor].active = YES;
    NSView *headerTitle = MVPlaceRow(MVText(@"Headers", MVStyleHeading), @[MVText(@"One per line", MVStyleSub)]);
    _bodyTitle = MVText(@"Request Body", MVStyleHeading);
    MVHoldContent(_bodyTitle);
    NSStackView *fields = MVPaneStack(@[_requestRow, _statusRow, MVPaneStack(@[headerTitle, headers], 5), MVPaneStack(@[_bodyTitle, body], 5)], 12);
    for (NSView *wide in @[headerTitle, headers, body]) [wide.widthAnchor constraintEqualToAnchor:fields.widthAnchor].active = YES;
    NSScrollView *scroll = [NSScrollView new];
    scroll.drawsBackground = NO;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    // the parts scroll under what lets it go, in a card however short
    MVPageView *page = [MVPageView new];
    page.translatesAutoresizingMaskIntoConstraints = fields.translatesAutoresizingMaskIntoConstraints = NO;
    [page addSubview:fields];
    scroll.documentView = page;
    NSClipView *clip = scroll.contentView;
    // Share spare room between editors. In a short card the page scrolls
    // below the actions, leaving both text areas large enough to edit.
    NSLayoutConstraint *fill = [page.heightAnchor constraintEqualToAnchor:clip.heightAnchor];
    fill.priority = NSLayoutPriorityDefaultLow - 1;
    NSLayoutConstraint *share = [body.heightAnchor constraintEqualToAnchor:headers.heightAnchor multiplier:2];
    share.priority = fill.priority - 1;
    [NSLayoutConstraint activateConstraints:@[
      fill,
      share,
      [headers.heightAnchor constraintGreaterThanOrEqualToConstant:68],
      [headers.heightAnchor constraintLessThanOrEqualToConstant:144],
      [body.heightAnchor constraintGreaterThanOrEqualToConstant:84],
      [page.topAnchor constraintEqualToAnchor:clip.topAnchor],
      [page.leadingAnchor constraintEqualToAnchor:clip.leadingAnchor],
      [page.widthAnchor constraintEqualToAnchor:clip.widthAnchor],
      [fields.topAnchor constraintEqualToAnchor:page.topAnchor],
      [fields.bottomAnchor constraintEqualToAnchor:page.bottomAnchor],
      [fields.leadingAnchor constraintEqualToAnchor:page.leadingAnchor],
      [fields.trailingAnchor constraintEqualToAnchor:page.trailingAnchor],
      [scroll.heightAnchor constraintGreaterThanOrEqualToConstant:56],
    ]];
    [scroll setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    [scroll setContentCompressionResistancePriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    NSStackView *column = MVPaneStack(@[top, scroll], 8);
    [scroll.widthAnchor constraintEqualToAnchor:column.widthAnchor].active = YES;
    [top.widthAnchor constraintEqualToAnchor:column.widthAnchor].active = YES;
    column.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:column];
    [NSLayoutConstraint activateConstraints:@[
      [column.topAnchor constraintEqualToAnchor:self.topAnchor],
      [column.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [column.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [column.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    ]];
  }
  return self;
}

- (BOOL)answer {
  return !_repeating && [_entry[@"holding"][@"at"] isEqual:@"answer"];
}

- (void)showEntry:(NSDictionary *)entry {
  NSString *hold = MVHoldIdentity(entry), *previous = MVHoldIdentity(_entry);
  BOOL same = (hold || previous) ? [hold isEqual:previous] : [[entry[@"id"] description] isEqual:[_entry[@"id"] description]];
  _entry = entry;
  if (!same) {
    _warning.hidden = YES;
    _held = nil;
    _waiting = NO;
    _waitingFor = nil;
    _pausedAt = nil;
    _method.stringValue = _url.stringValue = _status.stringValue = @"";
  }
  // a held request is one a rule holds, whatever was open on another
  if (hold || !same) _repeating = NO;
  NSString *action = MVWord(self.answer ? @"Send Response" : @"Send Request");
  if (![_go.title isEqual:action]) _go.title = action;
  _go.hidden = _fail.hidden = _longer.hidden = _repeating;
  _again.hidden = _cancel.hidden = !_repeating;
  NSString *section = MVWord(self.answer ? @"Response Body" : @"Request Body");
  if (![_bodyTitle.stringValue isEqual:section]) _bodyTitle.stringValue = section;
  if (![_body.accessibilityLabel isEqual:section]) _body.accessibilityLabel = section;
  _requestRow.hidden = self.answer;
  _statusRow.hidden = !self.answer;
  // nothing to let go until its parts are read: a person's edit is always of what they were shown
  _go.enabled = _fail.enabled = _again.enabled = _held != nil && !_waiting;
  if (!_held) {
    _headers.string = _body.string = @"";
    _headers.editable = _body.editable = NO;
    _method.enabled = _url.enabled = _status.enabled = NO;
  }
  [self tickNow];
  if (!_tick && !_repeating) _tick = [NSTimer scheduledTimerWithTimeInterval:1 target:self selector:@selector(tick:) userInfo:nil repeats:YES];
}

- (void)showHeld:(NSDictionary *)held {
  if (![[held[@"id"] description] isEqual:[_entry[@"id"] description]]) return;
  // A late request form must never populate the response editor.
  if (!_repeating && ![held[@"at"] isEqual:_entry[@"holding"][@"at"]]) return;
  // the same side of the same request again, as Show Real Values asks for it while its time runs: what a person typed
  // stays, with what was hidden in it shown
  BOOL again = _held && [[_held[@"id"] description] isEqual:[held[@"id"] description]] && [_held[@"at"] isEqual:held[@"at"]];
  NSArray<NSString *> *was = again ? MVHeldTexts(_held) : nil, *now = MVHeldTexts(held);
  _held = held;
  _method.enabled = _url.enabled = _status.enabled = YES;
  _headers.editable = YES;
  NSArray<NSTextField *> *fields = @[_method, _url, _status];
  // Reassigning identical text resets the selection and scroll position while a person edits.
  for (NSUInteger i = 0; i < fields.count; i++) {
    NSString *value = was ? MVKeptEdit(fields[i].stringValue, was[i], now[i]) : now[i];
    if (![value isEqual:fields[i].stringValue]) fields[i].stringValue = value;
  }
  for (NSTextView *view in @[_headers, _body]) {
    NSUInteger i = view == _headers ? 3 : 4;
    NSString *value = was ? MVKeptEdit(view.string, was[i], now[i]) : now[i];
    if (![value isEqual:view.string]) view.string = value;
  }
  // a body that is no text, or past what a hold keeps, goes as it was: it is shown so, and not edited
  _body.editable = [held[@"body"] isKindOfClass:NSString.class] || [held[@"size"] integerValue] == 0;
  _go.enabled = _fail.enabled = _again.enabled = !_waiting;
  [self tickNow];
}

- (void)showRepeat:(NSDictionary *)form {
  BOOL opens = !_repeating;
  _repeating = YES;
  [self showEntry:_entry];
  [self showHeld:form];
  // opened by a person to change it: the keyboard starts at its address, and stays where it is as its parts come again
  if (opens) [self.window makeFirstResponder:_url];
}

/// The editor closed with nothing sent: the card is the request's again.
- (void)cancel:(id)sender {
  if (self.onSend) self.onSend(@{});
}

/// Esc is its Cancel, where it has one: a line of it sends Esc on by itself, and a box of it, which would offer to finish
/// a word, by its delegate.
- (void)cancelOperation:(id)sender {
  if (_repeating) [self cancel:sender];
}

- (BOOL)textView:(NSTextView *)text doCommandBySelector:(SEL)command {
  if (command != @selector(cancelOperation:) || !_repeating) return NO;
  [self cancel:text];
  return YES;
}

/// The seconds left, said again each second while it shows; none once it has gone on.
- (void)tick:(NSTimer *)timer {
  if (!self.window || self.hiddenOrHasHiddenAncestor) {
    [_tick invalidate];
    _tick = nil;
    return;
  }
  [self tickNow];
}

/// Whether a person types in one of its fields: the keyboard is in it, or in the window's editor of one of its fields.
- (BOOL)editing {
  id first = self.window.firstResponder;
  if ([first isKindOfClass:NSTextView.class] && [first isFieldEditor]) first = [first delegate];
  return [first isKindOfClass:NSView.class] && [first isDescendantOf:self];
}

- (void)tickNow {
  static NSISO8601DateFormatter *iso, *whole;
  if (!iso) {
    iso = [NSISO8601DateFormatter new];
    iso.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
    whole = [NSISO8601DateFormatter new];
  }
  NSString *at = [_entry[@"holding"][@"until"] isKindOfClass:NSString.class] ? _entry[@"holding"][@"until"] : @"";
  NSDate *until = [iso dateFromString:at] ?: [whole dateFromString:at];
  double left = MAX(0, until.timeIntervalSinceNow), most = [_held[@"most"] doubleValue];
  // held as long as a pause can be: no more is given, and its time runs whatever a person does
  BOOL atMost = !_repeating && most > 0 && until.timeIntervalSince1970 * 1000 >= most - 500;
  _longer.enabled = _held && !atMost && !_waiting;
  BOOL editing = !_waiting && !_repeating && _held && !atMost && left > 0 && self.editing;
  if (editing && !_pausedAt) {
    _pausedAt = [NSDate date];
    _pausedLeft = left;
    _given = 0;
  }
  if (_pausedAt) {
    // its holder is asked for the time a person typed: in steps while they do, each second where little is left, and
    // what is owed as they stop
    double typed = -_pausedAt.timeIntervalSinceNow, owed = floor(typed - _given + 0.1);
    if (owed >= (!editing ? 1 : left < kPauseShort ? 1
                                                   : kPauseStep)) {
      _given += owed;
      [self askLonger:owed * 1000];
    }
    if (editing) left = _pausedLeft;
    else _pausedAt = nil;
  }
  NSString *count = @(MAX(0, (NSInteger)ceil(left))).stringValue;
  NSString *said = _repeating ? MVWord(@"This Mac sends it, so its session and cookies may not be the device's.") : MVFormat(self.answer ? @"The app will receive the original response in %@ s." : @"The original request will be sent in %@ s.", @[count]);
  if (_pausedAt) said = [said stringByAppendingFormat:@" %@", MVWord(@"The timer stops while you edit.")];
  if (atMost) said = [said stringByAppendingFormat:@" %@.", MVWord(@"A request is paused for 10 minutes at most")];
  if (!_held) said = [said stringByAppendingFormat:@" %@", MVWord(@"Loading content…")];
  if (_waiting) said = MVWord(@"Sending…");
  if (![_say.stringValue isEqual:said]) {
    _say.stringValue = said;
    BOOL urgent = !_repeating && !_pausedAt && left < kPauseShort;
    [_clock paint:_waiting ? @"paperplane.fill" : _repeating ? @"desktopcomputer"
                                              : _pausedAt    ? @"pause.circle"
                                                             : @"timer"
            color:urgent ? MVOrange() : MVQuietColor()];
  }
}

/// Its holder holds it `ms` longer: the list says its new time as the holder takes it.
- (void)askLonger:(double)ms {
  if (self.onSend && _held && !_repeating && !_waiting) self.onSend(@{@"op": @"control", @"name": @"networkHoldLonger", @"id": _held[@"id"], @"ms": @(ms)});
}

- (void)longer:(id)sender {
  [self askLonger:kLonger];
}

- (BOOL)answered:(BOOL)ok of:(id)key {
  if (!_waiting || ![[key description] isEqual:_waitingFor]) return NO;
  _waiting = NO;
  // refused: what was typed stands, to be changed and sent again
  if (!ok && _held) {
    _go.enabled = _fail.enabled = _again.enabled = YES;
    [self tickNow];
  }
  return YES;
}

- (void)send:(NSDictionary *)more {
  // Return in a field reaches this action even while its button is disabled.
  if (!self.onSend || !_held || _waiting) return;
  NSMutableDictionary *m = [@{@"op": @"control", @"name": _repeating ? @"networkRepeat" : @"networkRelease", @"id": _held[@"id"]} mutableCopy];
  [m addEntriesFromDictionary:more];
  // what is typed is an edit of what was shown, hidden or real, which the switch may have left since
  if ([_held[@"real"] boolValue]) m[@"real"] = @YES;
  _go.enabled = _fail.enabled = _again.enabled = NO;
  _waiting = YES;
  _waitingFor = [_held[@"id"] description];
  _warning.hidden = YES;
  [self tickNow];
  self.onSend(m);
}

- (void)controlTextDidChange:(NSNotification *)note {
  _warning.hidden = YES;
}

- (void)textDidChange:(NSNotification *)note {
  _warning.hidden = YES;
}

/// Bring the invalid field into view even on a short card. Only the correction, never the field's content, is announced.
- (BOOL)warn:(NSString *)words in:(NSView *)field {
  _issue.stringValue = words;
  _warning.hidden = NO;
  [self layoutSubtreeIfNeeded];
  [self.window makeFirstResponder:field];
  NSView *target = [field isKindOfClass:NSTextView.class] ? field.enclosingScrollView : field;
  [target scrollRectToVisible:target.bounds];
  MVAnnounce(words);
  return NO;
}

- (BOOL)readyToSend {
  if (self.answer) {
    if (!MVHeldStatusValid(_status.stringValue)) return [self warn:MVWord(@"Enter an HTTP status from 100 to 599.") in:_status];
  } else {
    if (!MVHeldMethodValid(_method.stringValue)) return [self warn:MVWord(@"Enter an HTTP method, like GET or POST.") in:_method];
    if (!MVHeldAddressValid(_url.stringValue, _held[@"url"])) return [self warn:MVWord(@"Enter a full URL, including the host.") in:_url];
  }
  NSRange bad;
  NSUInteger line = MVHeldInvalidHeader(_headers.string, &bad);
  if (line) {
    [self warn:MVFormat(@"Use Name: value on header line %@.", @[@(line).stringValue]) in:_headers];
    _headers.selectedRange = bad;
    [_headers scrollRangeToVisible:bad];
    return NO;
  }
  // the parent reads a changed body that starts with @ as a file to send: said here, at the body, as the fields above
  BOOL fileBody = _body.editable && [_body.string hasPrefix:@"@"] && ![_body.string isEqual:MVHeldTexts(_held)[4]];
  if (fileBody) return [self warn:MVWord(@"An edited body cannot start with @. The editor accepts text only.") in:_body];
  return YES;
}

/// Continue with what the editor holds: the parent sends on only what changed.
/// ⌘Return sends what is written here, wherever in the window the keyboard is. While it cannot go the key does nothing,
/// and never goes on to Repeat, which would send the request as it was.
- (BOOL)performKeyEquivalent:(NSEvent *)event {
  NSEventModifierFlags held = event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagShift | NSEventModifierFlagOption | NSEventModifierFlagControl);
  if (held != NSEventModifierFlagCommand || ![event.charactersIgnoringModifiers isEqual:@"\r"] || self.isHiddenOrHasHiddenAncestor) return [super performKeyEquivalent:event];
  [self letGo:nil];
  return YES;
}

- (void)letGo:(id)sender {
  if (!_held || _waiting || !self.readyToSend) return;
  NSMutableDictionary *form = [@{@"headers": _headers.string} mutableCopy];
  if (_body.editable) form[@"body"] = _body.string;
  if (self.answer && !_repeating) form[@"status"] = _status.stringValue;
  else [form addEntriesFromDictionary:@{@"method": _method.stringValue, @"url": _url.stringValue}];
  [self send:form];
}

- (void)setReal:(BOOL)real {
  BOOL turned = real != _real;
  _real = real;
  _shows.state = real ? NSControlStateValueOn : NSControlStateValueOff;
  // a held request's parts are asked for again by the list, once for each pause; one opened to send again, by its editor
  if (turned && _repeating && _held && self.onSend) self.onSend(@{@"op": @"control", @"name": @"networkRepeatForm", @"id": _held[@"id"]});
}

/// The pane turns them on or off, and says so back: the switch wears what it says, not the click.
- (void)realChosen:(NSButton *)sender {
  sender.state = _real ? NSControlStateValueOn : NSControlStateValueOff;
  if (self.onReal) self.onReal();
}

- (void)failChosen:(NSPopUpButton *)sender {
  NSInteger at = sender.indexOfSelectedItem - 1;
  if (at >= 0 && at < kHeldFailCount) [self send:@{@"fail": kHeldFails[at][0]}];
}

- (NSString *)said {
  return _say.stringValue;
}

@end
