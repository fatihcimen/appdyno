// The Flow pane: what a person's clicks have written so far, each step in their words with when it was written, a
// replay of the flow saved with each step's outcome and time, and what is under the pointer. The parent reads the device,
// keeps the recording and runs the replay: this draws what it is told, and says what a click is to do.
#import "FlowPane.h"
#import "List.h"
#import "PaneFrame.h"
#import "PaneHead.h"
#import "Place.h"
#import "Words.h"
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static const double kBetween = 12, kBeside = 8;
// the Inspector's width, less what its pane leaves at the sides
static const double kWordsWide = 288;

NSString *MVRecordingSaid(NSArray *steps, NSDate *since) {
  NSUInteger look = [steps indexesOfObjectsPassingTest:^BOOL(id step, __unused NSUInteger i, __unused BOOL *stop) {
                      return [step isKindOfClass:NSDictionary.class] && [step[@"note"] isKindOfClass:NSString.class];
                    }].count;
  NSString *count = @(steps.count).stringValue;
  NSString *said = look ? MVFormat(@"Recording: %@ steps, %@ to look at", @[count, @(look).stringValue]) : steps.count == 1 ? MVWord(@"Recording: one step")
                                                                                                                            : MVFormat(@"Recording: %@ steps", @[count]);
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
  NSString *row = [says.firstObject description];
  NSMutableArray<NSString *> *values = [[says subarrayWithRange:NSMakeRange(1, says.count - 1)] mutableCopy];
  // how long it waited is a number, and comes with a point: what it looked for stays as the app has it
  NSArray<NSString *> *waited = [[values.lastObject description] componentsSeparatedByString:@"."];
  if ([row hasSuffix:@"%@ s"] && waited.count == 2) values[values.count - 1] = MVFigure([values.lastObject doubleValue], (int)waited[1].length);
  return MVFormat(row, values);
}

/// The line of its file the step that failed is on, as the run's own words begin: "/x/a.flow:9: step 5 failed".
static NSString *_Nullable lineIn(NSString *said) {
  NSRange at = [said rangeOfString:@":[0-9]+: " options:NSRegularExpressionSearch];
  return at.location == NSNotFound ? nil : [said substringWithRange:NSMakeRange(at.location + 1, at.length - 3)];
}

@implementation MVFlowPane {
  MVAccentButton *_record, *_replay;
  MVSymbolButton *_reveal, *_export;
  /// What the line of state has no room for: where Stop saves, where the flow is, or why a replay failed; and how a
  /// recording ended, where that is to look at.
  NSTextField *_more, *_end;
  /// All a failed replay said, as an agent reads it, and going on from the step it failed at.
  MVFlowFailure *_failure;
  /// `_more`, and beside why a replay failed the button that opens the file where the step is mended; or beside where a
  /// test was saved the one that runs it with the others.
  NSStackView *_told;
  NSButton *_opens, *_runs;
  MVFlowPointer *_pointer;
  MVList *_steps;
  NSLayoutConstraint *_stepsLeast;
  NSTextField *_naming, *_name;
  NSView *_nameRow, *_filler;
  /// The file the steps are of, once saved: a name is written there, and a replay runs it.
  NSString *_file;
  /// The folder of a person's tests, where the recording was begun for it.
  NSString *_folder;
  /// The step whose name the field holds.
  NSString *_nameOf;
  BOOL _on, _starting, _replaying, _followed;
  /// While it records, when it began and its steps, which its line counts each second it is in a window.
  NSDate *_since;
  NSArray *_recorded;
  NSTimer *_tick;
}

@synthesize head = _head, column = _column;

- (instancetype)initWithFrame:(NSRect)frame target:(id)target {
  if ((self = [super initWithFrame:frame])) {
    _record = (MVAccentButton *)MVPlaceMain(@"Record", @"recordFlow", target, @selector(control:));
    _record.accessibilityLabel = MVControlTitle(@"recordFlow");
    _replay = (MVAccentButton *)MVPlaceButton(@"Replay", @"replayFlow", self, @selector(replay:));
    _replay.toolTip = MVWord(@"Runs the saved flow from the app's start, with each step's outcome and time");
    _reveal = [MVSymbolButton buttonNamed:@"flowReveal" symbol:@"folder" size:14 label:@"Show in Finder" target:self action:@selector(reveal:)];
    _export = MVFlowExportMenu(self);
    _head = [[MVPaneHead alloc] initSaying:@"" refresh:nil target:nil action:nil];
    _more = MVPaneNote(@"");
    _end = MVPaneNote(@"");
    _end.textColor = MVOrange();
    for (NSTextField *said in @[_more, _end]) {
      said.maximumNumberOfLines = 0;
      said.preferredMaxLayoutWidth = kWordsWide;
    }
    _opens = MVPlaceButton(@"Show in File", @"flowOpen", self, @selector(openFile:));
    _runs = MVPlacePrimary(@"Run It", @"flowRunTests", self, @selector(runTests:));
    _runs.toolTip = MVWord(@"Opens Run My Tests with this folder");
    _told = [NSStackView stackViewWithViews:@[_more, _opens, _runs]];
    _told.spacing = kBeside;
    // the words take the room, and the button ends the line as every row's does
    _told.distribution = NSStackViewDistributionFill;
    [_more setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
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
    nameRow.spacing = 8;
    _nameRow = nameRow;
    // what stands under the steps while there are none, so that the column keeps to the top
    _filler = [NSView new];
    [_filler setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _pointer = [MVFlowPointer new];
    _pointer.onChoose = ^{
      if (weak.onClick) weak.onClick();
    };
    _column = [[MVPaneFrame alloc] initIn:self segments:nil head:_head narrows:@[_pointer.clicks] shows:@[_told, _end, _failure, _pointer, MVPaneHeading(@"Recorded steps"), _naming, _steps, nameRow, _filler] adds:@[_replay, _export, _reveal] acts:@[_record]];
    // its time ticks in place
    _head.line.font = [NSFont monospacedDigitSystemFontOfSize:_head.line.font.pointSize weight:NSFontWeightRegular];
    [_column.shows setCustomSpacing:kBetween afterView:_pointer];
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
  return _more.hidden ? _head.said : [NSString stringWithFormat:@"%@\n%@", _head.said, _more.stringValue];
}

- (NSString *)replayTitle {
  return _replay.title;
}

- (BOOL)replayEnabled {
  return _replay.enabled && !_replay.hidden;
}

/// The line of state: a replay's place and outcome, a recording's count, where the flow was saved, or that none is yet.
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
  if ([state isEqual:@"failed"]) return MVFormat(@"Replay failed at step %@", @[place]);
  if (_starting) return MVWord(@"Starting");
  if (_on) return MVRecordingSaid(steps, _since);
  // with nothing said here a band stood empty between the pane's head and what is under it
  if (!_file) return MVWord(@"Ready to record");
  if (self.isTest) return steps.count == 1 ? MVWord(@"Saved: one step") : MVFormat(@"Saved: %@ steps", @[total]);
  return steps.count == 1 ? MVWord(@"1 step") : MVFormat(@"%@ steps", @[total]);
}

/// What the line of state has no room for: why the replay `run` failed, where Stop saves, or where the flow is saved.
- (NSString *)moreOf:(NSDictionary *)m run:(nullable NSDictionary *)run {
  NSArray *why = [run[@"state"] isEqual:@"failed"] && [run[@"why"] isKindOfClass:NSArray.class] ? run[@"why"] : nil;
  if (run) return why.count ? MVCapitalized(MVStepWords(why)) : @"";
  if (_starting) return MVWord(@"Reading the screen. The first time takes longer.");
  NSString *saves = _on && [m[@"saves"] isKindOfClass:NSString.class] ? m[@"saves"] : @"";
  if (saves.length && _folder) return MVFormat(@"Stop saves it in %@, the folder of your tests", @[_folder.lastPathComponent]);
  if (saves.length) return MVFormat(@"Stop saves it %@ as a flow file", @[MVWord(saves)]);
  if (self.isTest) return _file.stringByAbbreviatingWithTildeInPath;
  // what it wrote and where, a person's own folder said short
  return _file ? MVFormat(@"Saved as %@ in %@", @[_file.lastPathComponent, _file.stringByDeletingLastPathComponent.stringByAbbreviatingWithTildeInPath]) : @"";
}

/// The flow shown is a test in the folder of a person's tests, recorded for it here.
- (BOOL)isTest {
  return _folder && [_file.stringByDeletingLastPathComponent isEqual:_folder];
}

- (void)show:(NSDictionary *)m {
  _on = [m[@"on"] boolValue];
  if (_on || m[@"folder"]) _folder = m[@"folder"];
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
  [self keepTime];
  BOOL fell = [run[@"state"] isEqual:@"failed"];
  NSString *state = [self stateOf:m steps:steps];
  // a failure is what a person must see at a glance: strong, with the cross its step has in the list
  [_head mark:fell ? @"xmark.circle.fill" : nil color:MVRed()];
  if (fell) [_head say:state then:@""];
  else [_head say:state];
  _more.stringValue = [self moreOf:m run:run];
  _more.hidden = !_more.stringValue.length;
  // why it failed in ink, which meets 4.5:1 on the pane in each look as red did not
  _more.textColor = fell ? MVInkColor() : MVQuietColor();
  _end.stringValue = [m[@"end"] length] && !ran ? MVSentence([m[@"end"] description]) : @"";
  _end.hidden = !_end.stringValue.length;
  NSString *detail = [run[@"state"] isEqual:@"failed"] && [run[@"detail"] isKindOfClass:NSString.class] ? run[@"detail"] : @"";
  [_failure say:detail from:[run[@"at"] integerValue]];
  _opens.hidden = !fell || !_file;
  _runs.hidden = _on || _starting || _replaying || fell || !self.isTest;
  _told.hidden = _more.hidden && _opens.hidden && _runs.hidden;
  // what a button beside the words leaves them is counted as the pane lays itself out, which their change alone is not
  self.needsLayout = YES;
  NSString *line = lineIn(detail);
  _opens.toolTip = line ? MVFormat(@"Opens the flow's file. The step is on line %@.", @[line]) : MVWord(@"Opens the flow's file");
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
  _naming.stringValue = MVWord(_steps.rows.count ? @"Click a step to name it: a measure keeps its numbers by the name." : _on ? @"No steps yet. Click the device: each click is a step here."
                                                                                                                              : @"No steps yet. Press Record, then click the device: each click is a step here.");
  // one instruction a state: while it records, its line says what Stop does; a failure's details open take its room; and as
  // a recording starts there is nothing to do yet
  _naming.hidden = _steps.rows.count ? row != nil || _replaying || _on || _failure.open : _starting;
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

/// The hub, its window's delegate, opens Run My Tests.
- (void)runTests:(id)sender {
  [self tryToPerform:NSSelectorFromString(@"runRecordedTest:") with:self];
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

/// The flow where a person mends it: in the app that edits text on this Mac, as a flow has none of its own.
- (void)openFile:(id)sender {
  if (!_file) return;
  NSURL *edits = MVPlaceIsBehind() ? nil : [NSWorkspace.sharedWorkspace URLForApplicationToOpenContentType:UTTypePlainText];
  if (!edits) return MVOpenOutside(_file);
  [NSWorkspace.sharedWorkspace openURLs:@[[NSURL fileURLWithPath:_file]] withApplicationAtURL:edits configuration:[NSWorkspaceOpenConfiguration configuration] completionHandler:nil];
}

/// A recording's time is counted only while the pane is in a window: one let go of, or another pane shown, counts none.
- (void)keepTime {
  __weak MVFlowPane *weak = self;
  _tick = MVEverySecond(_tick, _on && _since && self.window, ^{
    MVFlowPane *pane = weak;
    if (pane) [pane->_head say:MVRecordingSaid(pane->_recorded, pane->_since)];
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
  for (NSTextField *said in @[_more, _end, _naming]) {
    NSButton *beside = said != _more ? nil : !_opens.hidden ? _opens
                                         : !_runs.hidden    ? _runs
                                                            : nil;
    CGFloat room = wide - (beside ? beside.intrinsicContentSize.width + kBeside : 0);
    if (wide > 24 && said.preferredMaxLayoutWidth != room) said.preferredMaxLayoutWidth = room;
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
