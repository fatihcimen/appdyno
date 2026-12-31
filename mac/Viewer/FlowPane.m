// The Flow pane: what a person's clicks have written so far, each step in their words with when it was written, a
// replay of the flow saved with each step's outcome and time, and what is under the pointer. The parent reads the device,
// keeps the recording and runs the replay: this draws what it is told, and says what a click is to do.
#import "FlowPane.h"
#import "List.h"
#import "Place.h"
#import "Words.h"

static const double kBetween = 12;
// the Inspector's width, less what its pane leaves at the sides
static const double kWordsWide = 288, kMarkGap = 4;

NSString *MVRecordingSaid(NSArray *steps, NSDate *since) {
  NSUInteger look = [steps indexesOfObjectsPassingTest:^BOOL(id step, __unused NSUInteger i, __unused BOOL *stop) {
                      return [step isKindOfClass:NSDictionary.class] && [step[@"note"] isKindOfClass:NSString.class];
                    }].count;
  NSString *count = @(steps.count).stringValue;
  NSString *said = look ? MVFormat(@"Recording this device: %@ steps, %@ to look at", @[count, @(look).stringValue]) : steps.count == 1 ? MVWord(@"Recording this device: one step")
                                                                                                                                        : MVFormat(@"Recording this device: %@ steps", @[count]);
  if (!since) return said;
  // as a step's time is said, from the recording's start
  long s = MAX(0, (long)[MVNow() timeIntervalSinceDate:since]);
  return [NSString stringWithFormat:@"%@ · %ld:%02ld", said, s / 60, s % 60];
}

NSTimer *MVEverySecond(NSTimer *tick, BOOL on, dispatch_block_t each) {
  if (on == (tick != nil)) return tick;
  [tick invalidate];
  if (!on) return nil;
  NSTimer *every = [NSTimer scheduledTimerWithTimeInterval:1
                                                   repeats:YES
                                                     block:^(__unused NSTimer *timer) {
                                                       each();
                                                     }];
  every.tolerance = 0.1;
  return every;
}

NSString *MVStepWords(NSArray *says) {
  if (!says.count) return @"";
  return MVFormat([says.firstObject description], [says subarrayWithRange:NSMakeRange(1, says.count - 1)]);
}

@implementation MVFlowPane {
  MVAccentButton *_record, *_replay;
  MVSymbolButton *_reveal, *_export;
  NSTextField *_state, *_end;
  /// A failed replay's cross, as its step has in the list, beside its line: the one state a person must see at a glance.
  NSImageView *_failed;
  NSStackView *_stateRow;
  /// All a failed replay said, as an agent reads it, and going on from the step it failed at.
  MVFlowFailure *_failure;
  /// While it records, where Stop saves it, in the parent's words.
  NSString *_saves;
  MVFlowPointer *_pointer;
  MVList *_steps;
  NSLayoutConstraint *_stepsLeast;
  NSTextField *_naming, *_name;
  NSView *_nameRow, *_filler;
  /// The file the steps are of, once saved: a name is written there, and a replay runs it.
  NSString *_file;
  /// The step whose name the field holds.
  NSString *_nameOf;
  BOOL _on, _starting, _replaying, _followed;
  /// While it records, when it began and its steps, which its line counts each second it is in a window.
  NSDate *_since;
  NSArray *_recorded;
  NSTimer *_tick;
}

- (instancetype)initWithFrame:(NSRect)frame target:(id)target {
  if ((self = [super initWithFrame:frame])) {
    _record = MVPlacePrimary(@"Record", @"recordFlow", target, @selector(control:));
    _record.accessibilityLabel = MVControlTitle(@"recordFlow");
    _replay = (MVAccentButton *)MVPlaceButton(@"Replay", @"replayFlow", self, @selector(replay:));
    _replay.toolTip = MVWord(@"Runs the saved flow from the app's start, with each step's outcome and time");
    _reveal = [MVSymbolButton buttonNamed:@"flowReveal" symbol:@"folder" size:14 label:@"Show in Finder" target:self action:@selector(reveal:)];
    NSView *gap = [NSView new];
    [gap setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _export = MVFlowExportMenu(self);
    NSStackView *acts = [NSStackView stackViewWithViews:@[_record, _replay, gap, _export, _reveal]];
    acts.spacing = 8;
    // the gap holds Replay off the symbols, which stand together as a toolbar's do: Turkish words fit at 272 points
    [acts setCustomSpacing:0 afterView:_replay];
    [acts setCustomSpacing:4 afterView:_export];
    _state = MVPaneNote(@"");
    // its time ticks in place
    _state.font = [NSFont monospacedDigitSystemFontOfSize:_state.font.pointSize weight:NSFontWeightRegular];
    _state.maximumNumberOfLines = 0;
    _state.preferredMaxLayoutWidth = kWordsWide;
    _failed = [NSImageView imageViewWithImage:[NSImage imageWithSystemSymbolName:@"xmark.circle.fill" accessibilityDescription:nil]];
    _failed.symbolConfiguration = [NSImageSymbolConfiguration configurationWithPointSize:_state.font.pointSize weight:NSFontWeightSemibold];
    _failed.contentTintColor = MVRed();
    // its line says "failed" to VoiceOver: the cross would say it twice
    _failed.accessibilityElement = NO;
    _stateRow = [NSStackView stackViewWithViews:@[_failed, _state]];
    _stateRow.spacing = kMarkGap;
    _stateRow.alignment = NSLayoutAttributeFirstBaseline;
    // the words take the whole width beside the cross, the width they wrap at: at their own they wrapped once more
    _stateRow.distribution = NSStackViewDistributionFill;
    [_state setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _end = MVPaneNote(@"");
    _end.maximumNumberOfLines = 0;
    _end.preferredMaxLayoutWidth = kWordsWide;
    _end.textColor = MVOrange();
    _failure = [[MVFlowFailure alloc] initWithTarget:self again:@selector(goOn:) folded:@selector(detailsTurned:)];
    _steps = [MVList new];
    _steps.inColumn = YES;
    _steps.accessibilityLabel = MVWord(@"Steps");
    __weak MVFlowPane *weak = self;
    _steps.onSelect = ^(MVRow *row) {
      [weak chose:row];
    };
    _naming = MVPaneNote(@"");
    _naming.maximumNumberOfLines = 0;
    _naming.preferredMaxLayoutWidth = kWordsWide;
    _name = MVSendField(@"stepName", @"checkout.submit", @"The step's name", self, @selector(nameStep:));
    NSStackView *nameRow = [NSStackView stackViewWithViews:@[_name, MVPlaceButton(@"Name Step", @"nameStep", self, @selector(nameStep:))]];
    nameRow.spacing = 6;
    _nameRow = nameRow;
    // what stands under the steps while there are none, so that the column keeps to the top
    _filler = [NSView new];
    [_filler setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _pointer = [MVFlowPointer new];
    _pointer.onChoose = ^{
      if (weak.onClick) weak.onClick();
    };
    // what a recording came to, its end's note with it: a hidden view's own spacing goes with it
    NSStackView *said = MVPaneStack(@[_stateRow, _end, _failure], 6);
    NSStackView *stack = MVPaneFill(self, @[acts, said, _pointer, MVPaneHeading(@"Recorded steps"), _naming, _steps, nameRow, _filler], 6);
    [stack setCustomSpacing:kBetween afterView:said];
    [stack setCustomSpacing:kBetween afterView:_pointer];
    [_steps setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    (_stepsLeast = [_steps.heightAnchor constraintGreaterThanOrEqualToConstant:0]).active = YES;
    [self show:@{}];
  }
  return self;
}

- (nullable NSString *)clickDoes {
  return _pointer.does;
}

- (void)chooseClick:(NSString *)does {
  [_pointer choose:does];
}

- (void)showElement:(NSDictionary *)m {
  [_pointer show:m];
}

- (NSString *)elementShown {
  return _pointer.shown;
}

- (NSString *)recordTitle {
  return _record.title;
}

- (NSArray<MVRow *> *)rows {
  return _steps.rows;
}

- (NSString *)stateShown {
  return _state.hidden ? @"" : _state.stringValue;
}

- (NSString *)replayTitle {
  return _replay.title;
}

- (BOOL)replayEnabled {
  return _replay.enabled && !_replay.hidden;
}

/// The line under the buttons: a replay's place and outcome, a recording's count, or where the flow was saved.
- (NSString *)stateOf:(NSDictionary *)m steps:(NSArray *)steps {
  NSDictionary *run = [m[@"run"] isKindOfClass:NSDictionary.class] ? m[@"run"] : nil;
  NSString *state = [run[@"state"] description];
  NSUInteger at = [[steps valueForKey:@"ran"] indexOfObject:[state isEqual:@"running"] ? @"running" : @"failed"];
  NSString *total = @(steps.count).stringValue, *place = @(at == NSNotFound ? 1 : at + 1).stringValue;
  if ([state isEqual:@"running"]) return MVFormat(@"Replaying step %@ of %@", @[place, total]);
  if ([state isEqual:@"passed"]) {
    // the steps it ran: one that went on from a later step left those before it
    NSUInteger ran = [[steps valueForKey:@"ran"] indexesOfObjectsPassingTest:^BOOL(id each, __unused NSUInteger i, __unused BOOL *stop) {
                       return [each isKindOfClass:NSString.class];
                     }].count;
    NSString *took = MVFlowSeconds(run[@"ms"]);
    return ran == 1 ? MVFormat(@"Replay passed: one step in %@ s", @[took]) : MVFormat(@"Replay passed: %@ steps in %@ s", @[@(ran).stringValue, took]);
  }
  if ([state isEqual:@"stopped"]) return MVWord(@"Replay stopped");
  if ([state isEqual:@"failed"]) {
    NSString *failed = MVFormat(@"Replay failed at step %@", @[place]);
    NSArray *why = [run[@"why"] isKindOfClass:NSArray.class] ? run[@"why"] : nil;
    return why.count ? [NSString stringWithFormat:@"%@\n%@", failed, MVCapitalized(MVStepWords(why))] : failed;
  }
  if (_starting) return MVWord(@"Reading the screen. The first time, this starts the device agent.");
  if (_on) return [self recordingLine:steps];
  // what it wrote and where, a person's own folder said short
  return _file ? MVFormat(@"Saved as %@ in %@", @[_file.lastPathComponent, _file.stringByDeletingLastPathComponent.stringByAbbreviatingWithTildeInPath]) : @"";
}

/// A recording's line, and where Stop saves it, before it does.
- (NSString *)recordingLine:(NSArray *)steps {
  NSString *said = MVRecordingSaid(steps, _since);
  return _saves.length ? [NSString stringWithFormat:@"%@\n%@", said, MVFormat(@"Stop saves it %@ as a flow file", @[MVWord(_saves)])] : said;
}

- (void)show:(NSDictionary *)m {
  _on = [m[@"on"] boolValue];
  _starting = [m[@"starting"] boolValue];
  NSDictionary *run = [m[@"run"] isKindOfClass:NSDictionary.class] ? m[@"run"] : nil;
  _replaying = [run[@"state"] isEqual:@"running"];
  BOOL ran = run != nil;
  _record.title = MVWord(_on ? @"Stop" : _starting ? @"Starting"
                                                   : @"Record");
  _record.enabled = !_starting && !_replaying;
  _record.hasDestructiveAction = _on;
  _record.needsDisplay = YES;
  if (m[@"file"] || !_on) _file = m[@"file"];
  _replay.title = MVWord(_replaying ? @"Stop" : @"Replay");
  _replay.enabled = _file && !_on && !_starting;
  _replay.hidden = !_file && !_replaying;
  _reveal.hidden = _export.hidden = !_file || _on;
  NSArray *steps = [m[@"steps"] isKindOfClass:NSArray.class] ? m[@"steps"] : @[];
  _since = _on && [m[@"since"] isKindOfClass:NSNumber.class] ? [NSDate dateWithTimeIntervalSince1970:[m[@"since"] doubleValue] / 1000] : nil;
  _recorded = _on ? steps : nil;
  _saves = _on && [m[@"saves"] isKindOfClass:NSString.class] ? m[@"saves"] : nil;
  [self keepTime];
  NSString *state = [self stateOf:m steps:steps];
  _state.stringValue = state;
  _state.hidden = _stateRow.hidden = !state.length;
  // a failure in ink, which meets 4.5:1 on the pane in each look as red did not, its cross in red beside it
  BOOL fell = [run[@"state"] isEqual:@"failed"];
  _state.textColor = fell ? MVInkColor() : MVQuietColor();
  // the line's width is laid anew where the cross comes or goes
  if (_failed.hidden == fell) self.needsLayout = YES;
  _failed.hidden = !fell;
  _end.stringValue = [m[@"end"] length] && !ran ? MVSentence([m[@"end"] description]) : @"";
  _end.hidden = !_end.stringValue.length;
  NSString *detail = [run[@"state"] isEqual:@"failed"] && [run[@"detail"] isKindOfClass:NSString.class] ? run[@"detail"] : @"";
  [_failure say:detail from:[run[@"at"] integerValue]];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  [steps enumerateObjectsUsingBlock:^(NSDictionary *step, NSUInteger i, __unused BOOL *stop) {
    if ([step isKindOfClass:NSDictionary.class]) [rows addObject:MVFlowRow(step, i, ran)];
  }];
  NSUInteger failed = ran ? [[steps valueForKey:@"ran"] indexOfObject:@"failed"] : NSNotFound;
  NSString *chosen = _steps.selected.key;
  BOOL followed = _followed;
  _followed = _replaying;
  // the step a replay failed at stands in sight
  if (failed != NSNotFound) [_steps setRows:rows showing:failed];
  else _steps.rows = rows;
  // the step being named stays chosen as its line comes back with its name
  if (chosen.integerValue <= (NSInteger)rows.count) [_steps selectKey:chosen];
  if (_replaying) {
    NSUInteger at = [[steps valueForKey:@"ran"] indexOfObject:@"running"];
    if (at != NSNotFound) [_steps selectKey:@(at + 1).stringValue];
  } else if (followed) {
    // the step a replay ran last was chosen by it, not by a person: none stays chosen once it ends
    [_steps selectKey:nil];
  } else if (!_steps.selected && failed == NSNotFound) [_steps scrollToEnd];
  if (failed != NSNotFound) [_steps showRow:failed];
  [self chose:_steps.selected];
  [self holdSteps];
}

/// A row of the steps whole, the least the list keeps in a short window, the rest a scroll away: unheld, a replay's
/// details squeezed it to less than a row in a window 520 points tall, and no scroll brought one clear. Two held a window
/// 554 points tall with a step chosen, and grew one 452 points tall as a recording showed.
- (void)holdSteps {
  CGFloat least = _steps.rows.count ? ceil(NSMaxY([(NSTableView *)_steps.documentView rectOfRow:0])) : 0;
  if (_stepsLeast.constant != least) _stepsLeast.constant = least;
}

/// A step chosen is one to name: its field holds the name it has as it is chosen, and what a person types stays while
/// the recording's lines come.
- (void)chose:(nullable MVRow *)row {
  // with no step yet, what makes one; with steps, how to name one
  _naming.stringValue = MVWord(_steps.rows.count ? @"Click a step to name it: a measure keeps its numbers by the name." : @"No steps yet. Press Record, then click the device: each click is a step here.");
  // one instruction a state: while it records, its line says what Stop does; a failure's details open take its room
  _naming.hidden = _steps.rows.count && (row != nil || _replaying || _on || _failure.open);
  // an empty list takes no room: what makes a step stands under the heading
  _steps.hidden = !_steps.rows.count;
  _filler.hidden = !_steps.hidden;
  _nameRow.hidden = row == nil || _replaying || _failure.open;
  BOOL same = [row.key isEqual:_nameOf];
  _nameOf = row.key;
  if (!row || same) return;
  _name.stringValue = [row.entry[@"as"] description] ?: @"";
}

- (void)detailsTurned:(id)sender {
  [self chose:_steps.selected];
}

- (void)nameStep:(id)sender {
  if (!_steps.selected) return;
  NSMutableDictionary *named = [@{@"op": @"control", @"name": @"nameStep", @"step": @(_steps.selected.key.integerValue), @"as": _name.stringValue} mutableCopy];
  if (_file) named[@"file"] = _file;
  MVEmitFrom(self, named);
}

/// The flow saved, run again; or the replay under way, stopped.
- (void)replay:(id)sender {
  if (_replaying) return MVEmitFrom(self, @{@"op": @"control", @"name": @"replayStop"});
  if (_file) MVEmitFrom(self, @{@"op": @"control", @"name": @"replayFlow", @"file": _file});
}

/// The step a replay failed at run again, and those after it, with the app as it stands.
- (void)goOn:(id)sender {
  if (_file) MVEmitFrom(self, @{@"op": @"control", @"name": @"replayFlow", @"file": _file, @"from": @(_failure.step)});
}

- (void)openExport:(id)sender {
  MVFlowOpenMenu(_export);
}

/// A window kept behind opens no panel: its test names the file.
- (void)exportYaml:(id)sender {
  if (!_file || !self.window) return;
  if (MVPlaceIsBehind()) return MVOpenOutside(@"save panel");
  __weak MVFlowPane *weak = self;
  MVFlowPickYaml(self.window, _file, ^(NSString *file) {
    [weak exportTo:file];
  });
}

- (void)exportTo:(NSString *)file {
  if (_file) MVEmitFrom(self, @{@"op": @"control", @"name": @"exportFlow", @"file": _file, @"to": file});
}

- (void)copyCI:(id)sender {
  if (_file) MVEmitFrom(self, @{@"op": @"control", @"name": @"copyFlowCI", @"file": _file});
}

- (void)reveal:(id)sender {
  // Finder comes to the front, which a window kept behind for a test never brings
  if (MVPlaceIsBehind()) return MVOpenOutside(@"Finder");
  if (_file) [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:_file]]];
}

/// A recording's time is counted only while the pane is in a window: one let go of, or another pane shown, counts none.
- (void)keepTime {
  __weak MVFlowPane *weak = self;
  _tick = MVEverySecond(_tick, _on && _since && self.window, ^{
    MVFlowPane *pane = weak;
    if (pane) pane->_state.stringValue = [pane recordingLine:pane->_recorded];
  });
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  [self keepTime];
}

/// Its words wrap at the width the pane has: an Inspector beside scroll bars that always show, as a mouse's Mac has
/// them, is narrower than 288 points, and words wrapped at 288 there were cut.
- (void)layout {
  CGFloat wide = NSWidth(self.bounds);
  for (NSTextField *said in @[_state, _end, _naming]) {
    // the failed line keeps room for its cross
    CGFloat at = said == _state && !_failed.hidden ? wide - _failed.intrinsicContentSize.width - kMarkGap : wide;
    if (wide > 24 && said.preferredMaxLayoutWidth != at) said.preferredMaxLayoutWidth = at;
  }
  if (wide > 24) [_pointer wrapAt:wide];
  [self holdSteps];
  [super layout];
}

@end

/// The element's rectangle, as fractions of the picture from its top left, in a view of `size`.
NSRect MVMarkFrame(NSDictionary *rect, CGSize size) {
  double x = [rect[@"x"] doubleValue], y = [rect[@"y"] doubleValue], w = [rect[@"w"] doubleValue], h = [rect[@"h"] doubleValue];
  return NSMakeRect(x * size.width, (1 - y - h) * size.height, w * size.width, h * size.height);
}
