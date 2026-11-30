// The Flow pane: what a person's clicks have written so far, and what is under the pointer. The parent reads the device
// and keeps the recording: this draws what it is told, and says what a click is to do.
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBetween = 10;
// the Inspector's width, less what its pane leaves at the sides
static const double kWordsWide = 288;

/// What a click does, by the segment chosen; nil: it touches the device.
static NSString *clickNamed(NSInteger segment) {
  return segment == 1 ? @"copy" : segment == 2 ? @"assert"
                                               : nil;
}

@implementation MVFlowPane {
  MVAccentButton *_record;
  NSTextField *_state, *_what, *_ids, *_writes, *_contrast;
  NSArray<MVAccentButton *> *_clicks;
  NSInteger _clickChosen;
  MVList *_steps;
  NSArray<NSString *> *_look;
  NSTextField *_naming, *_name;
  NSView *_nameRow;
  /// The file the steps are of, once saved: a name is written there, else in the recording.
  NSString *_file;
  /// The step whose name the field holds.
  NSString *_nameOf;
}

- (instancetype)initWithFrame:(NSRect)frame target:(id)target {
  if ((self = [super initWithFrame:frame])) {
    _record = MVPlacePrimary(@"Record", @"recordFlow", target, @selector(control:));
    _record.accessibilityLabel = MVControlTitle(@"recordFlow");
    _state = MVPaneNote(@"Each click is written by the element it touched.");
    _what = MVText(@"Nothing yet", MVStyleStrong);
    _what.lineBreakMode = NSLineBreakByTruncatingTail;
    _ids = MVPaneNote(@"Move the pointer over the device.");
    _writes = MVPaneNote(@"");
    _writes.font = [NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular];
    _writes.textColor = MVInkColor();
    _writes.selectable = YES;
    _contrast = MVPaneNote(@"");
    _contrast.lineBreakMode = NSLineBreakByWordWrapping;
    _contrast.preferredMaxLayoutWidth = kWordsWide;
    // what is under the pointer is the app's, and a saved flow's name a person's: each is said by what sets it
    for (NSTextField *said in @[_state, _what, _ids, _writes, _contrast]) MVHoldContent(said);
    NSMutableArray<MVAccentButton *> *clicks = [NSMutableArray array];
    [@[@"Touches", @"Copies", @"Asserts"] enumerateObjectsUsingBlock:^(NSString *word, NSUInteger at, __unused BOOL *stop) {
      MVAccentButton *click = (MVAccentButton *)MVPlaceButton(word, [NSString stringWithFormat:@"clickDoes:%lu", (unsigned long)at], self, @selector(clickChosen:));
      click.tag = (NSInteger)at;
      [clicks addObject:click];
    }];
    _clicks = clicks;
    NSStackView *click = [NSStackView stackViewWithViews:clicks];
    click.spacing = 6;
    click.accessibilityLabel = MVWord(@"What a click on the device does");
    _steps = [MVList new];
    __weak MVFlowPane *weak = self;
    _steps.onSelect = ^(MVRow *row) {
      [weak chose:row];
    };
    _look = @[];
    _naming = MVPaneNote(@"Click a step to name it: a measure keeps its numbers by the name.");
    _name = MVSendField(@"stepName", @"checkout.submit", @"The step's name", self, @selector(nameStep:));
    NSStackView *nameRow = [NSStackView stackViewWithViews:@[_name, MVPlaceButton(@"Name Step", @"nameStep", self, @selector(nameStep:))]];
    nameRow.spacing = 6;
    _nameRow = nameRow;
    NSStackView *stack = [NSStackView stackViewWithViews:@[_record, _state, MVPaneHeading(@"Under the pointer"), _what, _ids, _writes, _contrast, MVPaneHeading(@"A click on the device"), click, MVPaneHeading(@"Steps"), _steps, _naming, nameRow]];
    stack.orientation = NSUserInterfaceLayoutOrientationVertical;
    stack.alignment = NSLayoutAttributeLeading;
    stack.spacing = 4;
    [stack setCustomSpacing:kBetween afterView:_state];
    [stack setCustomSpacing:kBetween afterView:_contrast];
    [stack setCustomSpacing:kBetween afterView:click];
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:stack];
    [NSLayoutConstraint activateConstraints:@[
      // at the pane's own edges, under its title as every other pane's column
      [stack.topAnchor constraintEqualToAnchor:self.topAnchor],
      [stack.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [stack.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
      [stack.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [_steps.widthAnchor constraintEqualToAnchor:stack.widthAnchor],
      [_what.widthAnchor constraintEqualToAnchor:stack.widthAnchor],
      [_writes.widthAnchor constraintEqualToAnchor:stack.widthAnchor],
      [_contrast.widthAnchor constraintEqualToAnchor:stack.widthAnchor],
      [_state.widthAnchor constraintEqualToAnchor:stack.widthAnchor],
      [_naming.widthAnchor constraintEqualToAnchor:stack.widthAnchor],
      [nameRow.widthAnchor constraintEqualToAnchor:stack.widthAnchor],
    ]];
    [_steps setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    [self showClick];
    [self chose:nil];
  }
  return self;
}

- (void)showClick {
  for (MVAccentButton *click in _clicks) {
    click.hue = click.tag == _clickChosen ? MVAccent() : nil;
    click.accessibilityValue = click.tag == _clickChosen ? MVWord(@"selected") : nil;
  }
}

- (nullable NSString *)clickDoes {
  return clickNamed(_clickChosen);
}

- (void)chooseClick:(NSString *)does {
  _clickChosen = [does isEqual:@"copy"] ? 1 : [does isEqual:@"assert"] ? 2
                                                                       : 0;
  [self showClick];
  if (self.onClick) self.onClick();
}

- (void)clickChosen:(NSButton *)sender {
  [self chooseClick:clickNamed(sender.tag) ?: @""];
}

- (NSString *)recordTitle {
  return _record.title;
}

- (NSString *)elementShown {
  return [NSString stringWithFormat:@"%@ | %@ | %@ | %@", _what.stringValue, _ids.stringValue, _writes.stringValue, _contrast.stringValue];
}

- (NSArray<MVRow *> *)rows {
  return _steps.rows;
}

/// Why a person should look at a step: `step 3: coordinates`, as the parent's `look` says it.
- (nullable NSString *)lookAt:(NSUInteger)step {
  NSString *start = [NSString stringWithFormat:@"step %lu: ", (unsigned long)step];
  for (NSString *line in _look)
    if ([line hasPrefix:start]) return [line substringFromIndex:start.length];
  return nil;
}

- (void)show:(NSDictionary *)m {
  BOOL on = [m[@"on"] boolValue], starting = [m[@"starting"] boolValue];
  _record.title = MVWord(on ? @"Stop" : starting ? @"Starting"
                                                 : @"Record");
  _record.enabled = !starting;
  _record.hasDestructiveAction = on;
  _record.needsDisplay = YES;
  NSArray<NSString *> *lines = [m[@"lines"] isKindOfClass:NSArray.class] ? m[@"lines"] : @[];
  _look = [m[@"look"] isKindOfClass:NSArray.class] ? m[@"look"] : @[];
  NSString *state = MVWord(@"Each click is written by the element it touched.");
  if (m[@"file"]) state = MVFormat(@"Saved %@", @[[m[@"file"] lastPathComponent]]);
  if (on) state = MVWord([NSString stringWithFormat:@"Recording: %lu steps, %lu to look at", (unsigned long)lines.count, (unsigned long)_look.count]);
  if (starting) state = MVWord(@"Reading the screen. The first time, this starts the device agent.");
  _state.stringValue = state;
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  [lines enumerateObjectsUsingBlock:^(NSString *line, NSUInteger i, __unused BOOL *stop) {
    NSString *why = [self lookAt:i + 1];
    MVRow *row = [MVRow new];
    row.title = line;
    row.detail = why ? MVSentence(why) : MVWord([NSString stringWithFormat:@"Step %lu", (unsigned long)i + 1]);
    row.help = line;
    row.key = [NSString stringWithFormat:@"%lu", (unsigned long)i + 1];
    row.symbol = why ? @"exclamationmark.triangle.fill" : @"checkmark.circle.fill";
    row.tint = why ? MVOrange() : MVGreen();
    [rows addObject:row];
  }];
  NSString *chosen = _steps.selected.key;
  _file = m[@"file"];
  _steps.rows = rows;
  // the step being named stays chosen as its line comes back with its name
  if (chosen.integerValue <= (NSInteger)rows.count) [_steps selectKey:chosen];
  if (!_steps.selected) [_steps scrollToEnd];
  [self chose:_steps.selected];
}

/// A step chosen is one to name: its field holds the name it has as it is chosen, and what a person types stays while
/// the recording's lines come.
- (void)chose:(nullable MVRow *)row {
  // with no step yet, what makes one; with steps, how to name one
  _naming.stringValue = MVWord(_steps.rows.count ? @"Click a step to name it: a measure keeps its numbers by the name." : @"No steps yet. Press Record, then click the device: each click is a step here.");
  _naming.hidden = row != nil;
  // an empty list takes no room: what makes a step stands under the heading
  _steps.hidden = !_steps.rows.count;
  _nameRow.hidden = row == nil;
  BOOL same = [row.key isEqual:_nameOf];
  _nameOf = row.key;
  if (!row || same) return;
  NSRange named = [row.title rangeOfString:@"(?<=\\sas=)\\S+" options:NSRegularExpressionSearch];
  _name.stringValue = named.location == NSNotFound ? @"" : [row.title substringWithRange:named];
}

- (void)nameStep:(id)sender {
  if (!_steps.selected) return;
  NSMutableDictionary *named = [@{@"op": @"control", @"name": @"nameStep", @"step": @(_steps.selected.key.integerValue), @"as": _name.stringValue} mutableCopy];
  if (_file) named[@"file"] = _file;
  MVEmitFrom(self, named);
}

- (void)showElement:(NSDictionary *)m {
  BOOL named = m[@"role"] != nil;
  // its role, label, ref and id are the app's, as a tool reads them: only the words around them are said
  NSString *label = [m[@"label"] length] ? m[@"label"] : MVWord(@"with no words");
  _what.stringValue = named ? [NSString stringWithFormat:@"%@ %@", m[@"role"], label] : MVWord(@"Nothing named here");
  NSString *ids = m[@"id"] ? [NSString stringWithFormat:@"%@  ·  id %@", m[@"ref"], m[@"id"]] : m[@"ref"];
  _ids.stringValue = named ? ids : MVWord(@"A click here is written as coordinates.");
  _writes.stringValue = m[@"tap"] ?: @"";
  NSArray *issues = [m[@"contrast"] isKindOfClass:NSArray.class] ? m[@"contrast"] : @[];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSString *issue in issues) [said addObject:MVFindingWords(issue)];
  NSString *contrast = m[@"contrastNote"] ? MVSentence(m[@"contrastNote"]) : MVWord(@"No contrast issue");
  if (said.count) contrast = [said componentsJoinedByString:@"\n"];
  _contrast.stringValue = named ? contrast : @"";
  _contrast.textColor = issues.count ? MVOrange() : MVQuietColor();
}

@end

/// The element's rectangle, as fractions of the picture from its top left, in a view of `size`.
NSRect MVMarkFrame(NSDictionary *rect, CGSize size) {
  double x = [rect[@"x"] doubleValue], y = [rect[@"y"] doubleValue], w = [rect[@"w"] doubleValue], h = [rect[@"h"] doubleValue];
  return NSMakeRect(x * size.width, (1 - y - h) * size.height, w * size.width, h * size.height);
}

void MVCopyText(NSString *text, NSPasteboard *board) {
  [board clearContents];
  [board setString:text forType:NSPasteboardTypeString];
}
