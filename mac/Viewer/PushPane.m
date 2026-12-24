// The Push pane: a push to an app by `push`, the op an agent calls. Which types the device takes, how each goes, the
// fields each takes and the payload to start from are the op's: the pane shows them, and sends what a person fills in.
// Where a route goes by a token a person may type, a token typed here goes to the parent alone, never to an op.
#import "PushPane.h"
#import "Choices.h"
#import "Words.h"

/// How long a person's typing of an app's id pauses before the pane asks what that app takes.
static const double kTypingSeconds = 0.4, kPayloadHigh = 150;
/// The Inspector's width less its insets, as a pane's words are measured.
static const double kFormWide = MVInspectorWidth - 32;
/// The fields a type may take, in the order they stand, by the op's names.
static NSString *const kFields[] = {@"title", @"body", @"image", @"data"};
enum { kFieldCount = sizeof kFields / sizeof kFields[0] };
/// The form's rows: what the app is, what goes, then what it carries and Send.
enum { kRowApp,
       kRowType,
       kRowHow,
       kRowCannot,
       kRowToken,
       kRowMode,
       kRowFields,
       kRowPayload = kRowFields + kFieldCount,
       kRowSend };

/// A type as a person reads it: `live_activity` is Live Activity.
static NSString *typeTitle(NSString *type, BOOL android) {
  // VoIP as it is written, not as a word is capitalized
  if ([type isEqual:@"voip"]) return @"VoIP";
  // Android has no Live Activity: the same push is a data message the app makes its Live Update from
  if (android && [type isEqual:@"live_activity"]) return MVWord(@"Live Update");
  return MVWord([type stringByReplacingOccurrencesOfString:@"_" withString:@" "].capitalizedString);
}

/// What a type does, as a person reads it: the op says how it goes on this device, in its own words, under the pointer.
static NSString *typeWords(NSString *type, BOOL android) {
  if (android && [type isEqual:@"live_activity"]) return @"A data message the app makes its own Live Update from";
  NSDictionary<NSString *, NSString *> *words = @{
    @"alert": @"A notification a person sees, with a title and a body",
    @"background": @"No notification: the data goes to the app's own code",
    @"rich": @"A notification with an image",
    @"live_activity": @"Starts, updates or ends a Live Activity",
    @"tapped": @"As if a notification was tapped: the app opens with its data",
    @"voip": @"A call coming in, for an app that rings",
    @"widgets": @"Asks the app's widgets to load again",
  };
  return words[type] ?: @"";
}

/// `key=value` a line, as the op takes them: keys to strings.
static NSDictionary<NSString *, NSString *> *dataOf(NSString *text) {
  NSMutableDictionary *data = [NSMutableDictionary dictionary];
  for (NSString *line in [text componentsSeparatedByCharactersInSet:NSCharacterSet.newlineCharacterSet]) {
    NSRange equals = [line rangeOfString:@"="];
    NSString *key = [(equals.location == NSNotFound ? line : [line substringToIndex:equals.location]) stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
    if (key.length) data[key] = equals.location == NSNotFound ? @"" : [line substringFromIndex:NSMaxRange(equals)];
  }
  return data;
}

/// The op's template as a person edits it: one key a line.
static NSString *readable(NSString *json) {
  id parsed = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding] ?: NSData.data options:0 error:NULL];
  NSData *pretty = parsed ? [NSJSONSerialization dataWithJSONObject:parsed options:NSJSONWritingPrettyPrinted | NSJSONWritingSortedKeys | NSJSONWritingWithoutEscapingSlashes error:NULL] : nil;
  return pretty ? [[NSString alloc] initWithData:pretty encoding:NSUTF8StringEncoding] : json;
}

/// A note under the type, its lines whole, however many a reason takes in Turkish.
static NSTextField *formNote(void) {
  NSTextField *note = MVPaneNote(@"");
  note.maximumNumberOfLines = 0;
  return note;
}

@implementation MVPushPane

@synthesize onSend = _onSend, answer = _answer;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _asked = _shownFor = @"";
    _appPlate = [self appPlate];
    _type = [NSPopUpButton new];
    _type.identifier = @"pushType";
    _type.autoenablesItems = NO;
    _type.target = self;
    _type.action = @selector(typeChosen:);
    _type.accessibilityLabel = MVWord(@"Type of push");
    _how = formNote();
    // why a type cannot go for this app, and what to do, in sight: a disabled item's tooltip is found by nobody
    _cannot = formNote();
    _cannot.identifier = @"pushCannot";
    NSMutableArray<MVAccentButton *> *modes = [NSMutableArray array];
    [@[@"Fields", @"Payload"] enumerateObjectsUsingBlock:^(NSString *word, NSUInteger at, __unused BOOL *stop) {
      MVAccentButton *mode = (MVAccentButton *)MVPlaceButton(word, [NSString stringWithFormat:@"pushMode:%lu", (unsigned long)at], self, @selector(modeChosen:));
      mode.tag = (NSInteger)at;
      [modes addObject:mode];
    }];
    _modes = modes;
    NSStackView *mode = [NSStackView stackViewWithViews:modes];
    mode.spacing = 6;
    mode.accessibilityLabel = MVWord(@"What is sent");
    _inputs = @{
      @"title": MVSendField(@"push:title", @"Order 42", @"Title", self, @selector(sendPush:)),
      // a body may run to lines, and data takes a key a line: Return begins one there, and ⌘Return sends
      @"body": MVLinesFieldNamed(@"push:body", @"It has shipped", @"Body", self),
      @"image": MVSendField(@"push:image", @"A link, or a file on this Mac", @"Image", self, @selector(sendPush:)),
      @"data": MVLinesFieldNamed(@"push:data", @"key=value, a line each", @"Data", self),
    };
    NSScrollView *scroll = [NSTextView scrollableTextView];
    scroll.drawsBackground = NO;
    _payload = scroll.documentView;
    [self sizeChosen:nil];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(sizeChosen:) name:MVPaneFontsChanged object:nil];
    _payload.textColor = MVInkColor();
    _payload.drawsBackground = NO;
    _payload.richText = NO;
    // JSON's own quotes: a curly one is no JSON
    _payload.automaticQuoteSubstitutionEnabled = _payload.automaticDashSubstitutionEnabled = _payload.automaticTextReplacementEnabled = NO;
    _payload.accessibilityLabel = MVWord(@"Payload, as JSON");
    [scroll.heightAnchor constraintEqualToConstant:kPayloadHigh].active = YES;
    NSView *payloadCard = MVCard(scroll, 6);
    _send = MVPlacePrimary(@"Send", @"pushGo", self, @selector(sendPush:));
    _send.accessibilityLabel = MVControlTitle(@"push");
    // from any field, Body's and Data's too, where Return begins a line
    _send.keyEquivalent = @"\r";
    _send.keyEquivalentModifierMask = NSEventModifierFlagCommand;
    _send.toolTip = MVWord(@"Sends the push: ⌘Return in any field, Return in a one-line one");
    _send.enabled = NO;
    _answer = [MVAnswerView new];
    _tokenCard = [self tokenCard];
    // a form as the system's are: each name at the end of its column, on the line of what it names
    NSView *none = NSGridCell.emptyContentView;
    NSMutableArray *rows = [@[
      @[MVText(@"App", MVStyleStrong), _appPlate],
      @[MVText(@"Type", MVStyleStrong), _type],
      @[none, _how],
      @[none, _cannot],
      @[none, _tokenCard],
      @[none, mode],
    ] mutableCopy];
    for (int i = 0; i < kFieldCount; i++) {
      NSTextField *field = _inputs[kFields[i]];
      [rows addObject:@[MVText(field.accessibilityLabel, MVStyleStrong), [field isKindOfClass:MVLinesField.class] ? MVLinesPlate((MVLinesField *)field) : MVFieldPlate(field, nil)]];
    }
    [rows addObject:@[payloadCard, none]];
    [rows addObject:@[none, _send]];
    _form = [NSGridView gridViewWithViews:rows];
    _form.rowSpacing = 8;
    _form.columnSpacing = 10;
    // the names' column as wide as its widest, in the Mac's language, and the rest the controls': a note's lines are
    // measured at the width it gets
    double names = 0;
    for (NSInteger i = 0; i < _form.numberOfRows; i++) names = MAX(names, ceil([_form cellAtColumnIndex:0 rowIndex:i].contentView.intrinsicContentSize.width));
    [_form columnAtIndex:0].width = names;
    _how.preferredMaxLayoutWidth = _cannot.preferredMaxLayoutWidth = kFormWide - names - _form.columnSpacing;
    _form.yPlacement = NSGridCellPlacementCenter;
    [_form columnAtIndex:0].xPlacement = NSGridCellPlacementTrailing;
    [_form columnAtIndex:1].xPlacement = NSGridCellPlacementFill;
    [_form cellForView:mode].xPlacement = NSGridCellPlacementLeading;
    [_form cellForView:_send].xPlacement = NSGridCellPlacementTrailing;
    // a field of lines has its name on the line of its first, however many it grows to
    for (int i = 0; i < kFieldCount; i++) {
      if (![_inputs[kFields[i]] isKindOfClass:MVLinesField.class]) continue;
      NSGridCell *name = [_form cellAtColumnIndex:0 rowIndex:kRowFields + i];
      name.yPlacement = NSGridCellPlacementNone;
      name.customPlacementConstraints = @[[name.contentView.firstBaselineAnchor constraintEqualToAnchor:_inputs[kFields[i]].firstBaselineAnchor]];
    }
    // a payload is edited the width of the pane
    [_form mergeCellsInHorizontalRange:NSMakeRange(0, 2) verticalRange:NSMakeRange(kRowPayload, 1)];
    [_form cellAtColumnIndex:0 rowIndex:kRowPayload].xPlacement = NSGridCellPlacementFill;
    // notes stand close under the type they speak of; what goes and Send a step apart from the rest
    [_form rowAtIndex:kRowHow].topPadding = [_form rowAtIndex:kRowCannot].topPadding = -3;
    [_form rowAtIndex:kRowMode].topPadding = [_form rowAtIndex:kRowSend].topPadding = 6;
    _form.translatesAutoresizingMaskIntoConstraints = NO;
    _answer.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:_form];
    [self addSubview:_answer];
    // the panel is never too short for the form, whose Send stands at its end, and grows for an answer, which a person may
    // cover again as they make the panel smaller
    NSLayoutConstraint *answered = [_answer.bottomAnchor constraintLessThanOrEqualToAnchor:self.bottomAnchor];
    answered.priority = NSLayoutPriorityWindowSizeStayPut + 1;
    [NSLayoutConstraint activateConstraints:@[
      answered,
      [_form.bottomAnchor constraintLessThanOrEqualToAnchor:self.bottomAnchor],
      [_form.topAnchor constraintEqualToAnchor:self.topAnchor],
      [_form.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [_form.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
      [_answer.topAnchor constraintEqualToAnchor:_form.bottomAnchor
                                        constant:12],
      [_answer.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [_answer.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    ]];
    [self list:@[]];
    _how.stringValue = MVWord(@"Asking the device what it takes");
    [self showRows];
  }
  return self;
}

/// The pane in sight: the device's apps, as the Apps pane lists them, for the chevron, and what the app in the field
/// takes, asked again each time: the app in front may have changed, and an app's build may take other routes.
/// The payload's JSON at the size a person chose for the panes' text; Body and Data follow it themselves, and Title and
/// Image, a line each, keep the system's size, as a form's fields do.
- (void)sizeChosen:(nullable NSNotification *)note {
  _payload.font = MVPaneMono(11, NSFontWeightRegular);
}

- (void)ask {
  MVPaneSend(self, @{@"op": @"app", @"action": @"list"});
  [self askTypes];
}

/// What the app in the field takes; none named, the device's for the app in front where it is the person's own.
- (void)askTypes {
  [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(appChanged) object:nil];
  _asked = self.appNamed;
  [self enableSend];
  MVPaneSend(self, _asked.length ? @{@"op": @"control", @"name": @"pushes", @"app": _asked} : @{@"op": @"control", @"name": @"pushes"});
}

/// Another app in the field: what it takes, unless that is what the pane shows or has asked for already.
- (void)appChanged {
  [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(appChanged) object:nil];
  if (!self.current && ![_asked isEqual:self.appNamed]) [self askTypes];
}

/// The types shown are the app in the field's.
- (BOOL)current {
  return [_shownFor isEqual:self.appNamed];
}

- (void)enableSend {
  _send.enabled = self.current && self.appNamed.length && self.chosen[@"route"] && !_answer.waiting;
}

/// Once a person is done with the field, or has stopped typing a moment: what the app they named takes, before they send.
- (void)controlTextDidEndEditing:(NSNotification *)note {
  if (note.object == _app) [self appChanged];
}

- (void)controlTextDidChange:(NSNotification *)note {
  if (note.object != _app) return;
  _appPicked = YES;
  // the token typed is for the app named
  [self sayToken];
  [self enableSend];
  [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(appChanged) object:nil];
  [self performSelector:@selector(appChanged) withObject:nil afterDelay:kTypingSeconds];
}

- (void)focus {
  [self.window makeFirstResponder:_app.stringValue.length ? _inputs[@"title"] : _app];
}

- (nullable NSDictionary *)chosen {
  return _type.selectedItem.representedObject;
}

- (void)show:(NSDictionary *)m {
  if (![m[@"asked"] isKindOfClass:NSString.class]) {
    // what a send did, or a line of it as it goes
    [_answer show:m];
    return [self enableSend];
  }
  // what the device takes, and the apps to choose from: the app in front first, else the person's first
  if ([m[@"apps"] isKindOfClass:NSArray.class]) _own = MVOfferedApps(m[@"apps"]);
  _front = [m[@"app"] isKindOfClass:NSString.class] ? m[@"app"] : nil;
  NSString *suggest = _front ?: _own.firstObject[@"id"];
  if (suggest && !_appPicked && ![suggest isEqual:self.appNamed]) {
    [self showApp:suggest];
    [self sayToken];
  }
  // the parent asked for the app in front where none was named
  NSString *answered = [m[@"asked"] length] ? m[@"asked"] : (_front ?: @"");
  if (![answered isEqual:self.appNamed]) {
    // an answer for an app no longer in the field
    if (![_asked isEqual:self.appNamed]) [self askTypes];
    return [self enableSend];
  }
  _shownFor = answered;
  _android = [m[@"platform"] isEqual:@"android"];
  [self list:[m[@"types"] isKindOfClass:NSArray.class] ? m[@"types"] : @[]];
  // nothing could be read for it, as an id that is none: why, where the types stand
  if (![m[@"types"] isKindOfClass:NSArray.class] && [m[@"text"] isKindOfClass:NSString.class]) {
    _how.stringValue = @"";
    _cannot.stringValue = MVSentence(m[@"text"]);
    [self showRows];
  }
}

/// All the device lists, as the Apps pane shows them: under the person's own in the chevron's menu.
- (void)showApps:(NSDictionary *)message {
  _listed = MVOfferedApps(message[@"apps"]);
  // the app suggested, named by them where the person's own did not
  if (!_appPicked) [self showApp:self.appNamed];
}

- (void)list:(NSArray<NSDictionary *> *)types {
  NSString *was = self.chosen[@"type"];
  [_type removeAllItems];
  NSMutableOrderedSet<NSString *> *kinds = [NSMutableOrderedSet orderedSet];
  // the types that cannot go, by why: all of an app with no Firebase Messaging share one line
  NSMutableArray<NSString *> *whys = [NSMutableArray array];
  NSMutableDictionary<NSString *, NSMutableArray<NSString *> *> *refused = [NSMutableDictionary dictionary];
  for (NSDictionary *entry in types) {
    if (![entry isKindOfClass:NSDictionary.class] || ![entry[@"type"] isKindOfClass:NSString.class]) continue;
    [_type addItemWithTitle:typeTitle(entry[@"type"], _android)];
    NSMenuItem *item = _type.lastItem;
    item.representedObject = entry;
    item.enabled = entry[@"route"] != nil;
    // in a person's words already, the parent's, which the table has; an app's id in one stays as it came
    NSString *why = [entry[@"why"] isKindOfClass:NSString.class] ? entry[@"why"] : nil;
    item.toolTip = why ? MVSentence(why) : nil;
    if (!item.enabled && why) {
      if (!refused[why]) [whys addObject:why];
      refused[why] = refused[why] ?: [NSMutableArray array];
      [refused[why] addObject:typeTitle(entry[@"type"], _android)];
    }
    for (id kind in [entry[@"tokens"] isKindOfClass:NSArray.class] ? entry[@"tokens"] : @[])
      if ([kind isKindOfClass:NSString.class]) [kinds addObject:kind];
  }
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (NSString *why in whys) [lines addObject:[NSString stringWithFormat:@"%@: %@", [refused[why] componentsJoinedByString:@", "], MVSentence(why)]];
  _cannot.stringValue = [lines componentsJoinedByString:@"\n"];
  [self listKinds:kinds.array];
  // the type a person chose if this app takes it too, else the first it takes: one the pane chose for the app before
  // would hold another app's first to a type with fewer fields
  NSInteger first = -1, same = -1;
  for (NSInteger i = 0; i < _type.numberOfItems; i++) {
    NSMenuItem *item = [_type itemAtIndex:i];
    if (!item.enabled) continue;
    if (first < 0) first = i;
    if (_typePicked && [item.representedObject[@"type"] isEqual:was]) same = i;
  }
  NSInteger keep = same >= 0 ? same : first;
  if (keep >= 0) [_type selectItemAtIndex:keep];
  [self typeChosen:nil];
}

/// The fields the type takes, what it does, and its payload to start from where a person has not changed it.
- (void)typeChosen:(nullable id)sender {
  if (sender == _type) _typePicked = YES;
  NSDictionary *entry = self.chosen;
  _how.stringValue = entry[@"route"] ? MVWord(typeWords(entry[@"type"], _android)) : @"";
  _how.toolTip = entry[@"route"];
  if ([entry[@"template"] isKindOfClass:NSString.class] && (!_payload.string.length || [_payload.string isEqual:_template])) _payload.string = _template = readable(entry[@"template"]);
  [self showRows];
  [self enableSend];
  // the token this type goes by first
  if ([entry[@"tokens"] isKindOfClass:NSArray.class]) [self chooseKind:[entry[@"tokens"] firstObject]];
  [self sayToken];
}

/// Each row of the form that has something to say or take for the type chosen, in the mode chosen.
- (void)showRows {
  NSDictionary *entry = self.chosen;
  NSArray *takes = entry[@"route"] && [entry[@"fields"] isKindOfClass:NSArray.class] ? entry[@"fields"] : @[];
  // a menu with nothing in it, while the device is asked, has nothing to choose
  [_form rowAtIndex:kRowType].hidden = _type.numberOfItems == 0;
  [_form rowAtIndex:kRowHow].hidden = !_how.stringValue.length;
  [_form rowAtIndex:kRowCannot].hidden = !_cannot.stringValue.length;
  [_form rowAtIndex:kRowToken].hidden = _kind.numberOfItems == 0;
  [_form rowAtIndex:kRowMode].hidden = !entry[@"route"];
  for (int i = 0; i < kFieldCount; i++) [_form rowAtIndex:kRowFields + i].hidden = _raw || ![takes containsObject:kFields[i]];
  [_form rowAtIndex:kRowPayload].hidden = !_raw || !entry[@"route"];
  for (MVAccentButton *mode in _modes) {
    mode.hue = (mode.tag == 1) == _raw ? MVAccent() : nil;
    mode.accessibilityValue = (mode.tag == 1) == _raw ? MVWord(@"selected") : nil;
  }
}

- (NSDictionary *)state {
  NSMutableArray *types = [NSMutableArray array];
  for (NSMenuItem *item in _type.itemArray) [types addObject:@{@"type": [item.representedObject[@"type"] description] ?: @"", @"enabled": @(item.enabled)}];
  NSMutableArray *rows = [NSMutableArray array];
  for (int i = 0; i < kFieldCount; i++)
    if (![_form rowAtIndex:kRowFields + i].hidden) [rows addObject:kFields[i]];
  NSMutableArray *apps = [NSMutableArray array];
  for (NSMenuItem *item in self.appMenu.itemArray)
    if (item.representedObject) [apps addObject:item.representedObject];
  // where each row stands in the pane, and how wide the pane is, for a look at what is cut or out of line
  NSMutableArray *frames = [NSMutableArray array];
  for (NSInteger i = 0; i < _form.numberOfRows; i++)
    for (NSInteger c = 0; c < 2; c++) {
      NSView *view = [_form cellAtColumnIndex:c rowIndex:i].contentView;
      if (!view || view == NSGridCell.emptyContentView || [_form rowAtIndex:i].hidden) continue;
      NSRect at = [view convertRect:view.bounds toView:self];
      [frames addObject:@[@(i), @(c), @(round(NSMinX(at))), @(round(NSMinY(at))), @(round(NSWidth(at))), @(round(NSHeight(at))), @(view.isHiddenOrHasHiddenAncestor)]];
    }
  return @{@"op": @"pushState",
           @"wide": @(NSWidth(self.bounds)),
           @"frames": frames,
           @"app": _app.stringValue,
           @"apps": apps,
           @"types": types,
           @"chosen": self.chosen[@"type"] ?: @"",
           @"how": _how.stringValue,
           @"cannot": [_form rowAtIndex:kRowCannot].hidden ? @"" : _cannot.stringValue,
           @"fields": rows,
           @"send": @(_send.enabled),
           @"said": _answer.said};
}

- (void)modeChosen:(NSButton *)sender {
  _raw = sender.tag == 1;
  [self showRows];
}

/// Return in Body or Data begins a line, as Option-Return did. ⌘Return is Send's, which takes it first where it can send:
/// where it cannot, it begins no line either.
- (BOOL)control:(NSControl *)control textView:(NSTextView *)text doCommandBySelector:(SEL)command {
  if (![control isKindOfClass:MVLinesField.class] || command != @selector(insertNewline:)) return NO;
  if (!(NSApp.currentEvent.modifierFlags & NSEventModifierFlagCommand)) [text insertNewlineIgnoringFieldEditor:self];
  return YES;
}

/// What the type takes, filled: a payload replaces the fields, as the op has it. Return in the app's field before its
/// types have come asks for them, and sends nothing for another app's.
- (void)sendPush:(id)sender {
  NSDictionary *entry = self.chosen;
  if (!self.current) return [self appChanged];
  if (!entry[@"route"] || !self.appNamed.length || _answer.waiting) return;
  NSMutableDictionary *args = [NSMutableDictionary dictionaryWithObjectsAndKeys:entry[@"type"], @"type", self.appNamed, @"app", nil];
  if (_raw) args[@"payload"] = _payload.string;
  for (NSString *name in _raw ? @[] : entry[@"fields"]) {
    NSString *value = _inputs[name].stringValue;
    if (!value.length) continue;
    args[name] = [name isEqual:@"data"] ? dataOf(value) : value;
  }
  [_answer sending:MVFormat(@"Sending %@", @[_type.titleOfSelectedItem ?: @""])];
  [self enableSend];
  MVPaneSend(self, @{@"op": @"control", @"name": @"push", @"args": args});
}

@end
