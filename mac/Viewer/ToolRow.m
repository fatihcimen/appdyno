// One row of Tools: what it does, and once it has run, what came of it in a person's words, with its device, how long it
// took and its page. What the command said in full stays behind Show Details, as it is full of ids and paths, but for a
// failure, whose reason is in it.
#import "Place.h"
#import "Wait.h"
#import "Words.h"

static const NSUInteger kLinesShown = 10;
static const double kRowLeast = 40, kRowInset = 7, kShowSeconds = 0.2, kTileSide = 30, kEndGrows = 1.35, kWaitWide = 320;

/// A row's own mark.
static NSString *symbolOf(NSString *name) {
  NSDictionary *symbols = @{@"baseline": @"flag", @"compare": @"arrow.left.arrow.right", @"why": @"magnifyingglass", @"survey": @"square.stack.3d.up", @"flows": @"play", @"timeline": @"film", @"flight": @"clock.arrow.circlepath", @"measure": @"waveform.path.ecg", @"dashboard": @"chart.bar.doc.horizontal", @"tools": @"arrow.down.circle", @"clients-preview": @"sparkles", @"update-check": @"arrow.clockwise", @"update": @"arrow.up.circle", @"path-on": @"terminal", @"path-off": @"terminal", @"pool-up": @"power", @"pool-down": @"stop.circle", @"pool-remove": @"trash", @"lanes": @"rectangle.split.3x1"};
  return symbols[name] ?: @"gearshape";
}

/// What a command came to, in a sentence. The gate's own word comes first: an exit code cannot tell a regression from what it
/// could not judge.
static NSString *sentenceOf(NSDictionary *run) {
  int code = [run[@"code"] intValue];
  NSString *name = run[@"name"], *verdict = run[@"verdict"];
  // a measure around a person's own tests ends at Stop, with its page where it could write one
  if ([run[@"stopped"] boolValue] && [name isEqual:@"measure"] && run[@"file"]) return @"Measured. Open shows what the app did.";
  if ([run[@"stopped"] boolValue]) return [name isEqual:@"flight"] ? @"Stopped, and what it kept is saved." : @"Stopped";
  if ([verdict isEqual:@"unjudged"]) return @"Could not judge";
  if ([verdict isEqual:@"regression"]) return @"Regression found";
  if ([verdict isEqual:@"clear"]) return @"No regression";
  if (code == 1 && [name isEqual:@"baseline"]) return @"Saved, but it needs more runs to compare with.";
  NSDictionary *count = run[@"count"];
  // a run in lanes ends in one verdict, as a run of one device does
  BOOL flows = [name isEqual:@"flows"] || [name isEqual:@"lanes"];
  // exit 3: nothing failed, and the gate could not decide a file measured after the lanes
  if (flows && code == 3) return @"Could not judge";
  if (flows && [count[@"failed"] intValue]) return [NSString stringWithFormat:@"%@ of %@ flows passed.", count[@"passed"], count[@"all"]];
  if (code) return code == 1 && flows ? @"Some failed" : @"It failed.";
  if (flows) return [count[@"flaky"] intValue] ? @"Some passed only on a retry" : @"All passed";
  if ([name isEqual:@"timeline"] && count[@"frames"]) return [NSString stringWithFormat:@"Timeline saved, with %@ frames.", count[@"frames"]];
  NSDictionary *done = @{@"baseline": @"Baseline saved.", @"survey": @"Every measure ran.", @"timeline": @"Timeline saved.", @"flight": @"Flight recorder ended.", @"dashboard": @"Dashboard written.", @"tools": @"Trace tools are here.", @"clients-preview": @"These lines go into your clients.", @"clients": @"Added to your clients.", @"path-on": @"On the PATH.", @"path-off": @"Off the PATH.", @"update-check": @"Checked. Show Details says what it found.", @"update": @"Updated.", @"pool-up": @"The pool is up.", @"pool-down": @"The pool is shut down.", @"pool-remove": @"The pool is removed."};
  return done[name] ?: @"Done";
}

/// Orange where a person has more to do and nothing is wrong: never green for what is no pass.
static BOOL unfinished(NSString *word) {
  return [word isEqual:@"Could not judge"] || [word isEqual:@"Saved, but it needs more runs to compare with."];
}

static NSString *durationOf(double seconds) {
  int all = (int)round(seconds);
  return MVWord(all < 60 ? [NSString stringWithFormat:@"%d s", all] : [NSString stringWithFormat:@"%d min %d s", all / 60, all % 60]);
}

NSString *MVToolTarget(NSString *app, NSString *device, NSString *front) {
  if (!device) return MVWord(@"Choose the app and the device these tools work on. The pool has devices of its own.");
  if (!app.length) return MVFormat(@"Device: %@. Choose an app too.", @[device]);
  if (front && ![front isEqual:app]) return MVFormat(@"These tools work on %@, on %@, though %@ was last seen in front.", @[app, device, front]);
  return MVFormat(@"These tools work on %@, on %@. The pool has devices of its own.", @[app, device]);
}

@implementation MVToolRow {
  NSTextField *_title, *_hint, *_result, *_meta, *_log;
  MVInk *_mark;
  /// A run under way, as every wait is shown, in its result's place; its Stop is the row's own button.
  MVWaitView *_wait;
  NSStackView *_resultLine;
  NSView *_lackChip;
  NSButton *_open, *_details;
  NSView *_logCard;
  NSMutableString *_said;
  NSString *_command, *_device;
  NSDate *_began;
  /// Its details were opened by a failure, not by a person: they go as it runs again.
  BOOL _opened;
}

- (instancetype)initWithAbout:(NSArray<NSString *> *)about hue:(NSInteger)hue owner:(id)owner run:(SEL)run open:(SEL)open {
  if ((self = [super init])) {
    NSString *name = about[0];
    _needs = about[3];
    _verb = about[4];
    _button = MVPlacePrimary(_verb, [@"run:" stringByAppendingString:name], owner, run);
    _button.quiet = YES;
    _button.hue = MVHue(hue);
    _open = MVPlaceButton(@"Open", [@"open:" stringByAppendingString:name], owner, open);
    _details = MVPlaceButton(@"Show Details", [@"details:" stringByAppendingString:name], self, @selector(toggleDetails:));
    _open.hidden = _details.hidden = YES;
    _title = MVText(about[1], MVStyleBody);
    _hint = MVParagraph(about[2], MVStyleSub);
    _mark = [[MVInk alloc] initWithSymbol:@"circle" color:MVQuietColor() size:12];
    [_mark.widthAnchor constraintEqualToConstant:16].active = YES;
    _result = MVParagraph(@"", MVStyleCallout);
    _wait = MVNewWait(MVStyleCallout, kWaitWide);
    _wait.hidden = YES;
    _resultLine = [NSStackView stackViewWithViews:@[_wait, _mark, _result]];
    _resultLine.spacing = 4;
    _resultLine.hidden = YES;
    _meta = MVContentText(@"", MVStyleSub);
    _meta.hidden = YES;
    _lackChip = MVChip(@"circle.dashed", @"", MVQuietColor());
    _lackChip.hidden = YES;
    NSStackView *lines = MVPlaceColumn(@[_title, _hint, _resultLine, _meta], 1);
    [lines setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSStackView *words = [NSStackView stackViewWithViews:@[MVTile(symbolOf(name), MVHueTile(hue), kTileSide), lines]];
    words.spacing = 12;
    words.distribution = NSStackViewDistributionFill;
    NSView *top = MVPlaceRow(words, @[_details, _open, _lackChip, _button]);
    [top.heightAnchor constraintGreaterThanOrEqualToConstant:kRowLeast].active = YES;
    _log = MVCodeText(@"");
    _logCard = MVCard(_log, 8);
    _logCard.hidden = YES;
    NSStackView *whole = MVPlaceColumn(@[top, _logCard], 4);
    whole.edgeInsets = NSEdgeInsetsMake(kRowInset, 0, kRowInset, 0);
    _view = whole;
  }
  return self;
}

- (NSString *)said {
  return [_said copy] ?: @"";
}

- (void)needs:(nullable NSString *)lack {
  _button.enabled = !lack;
  _button.hidden = lack != nil;
  _lackChip.hidden = !lack;
  if (lack) MVChipSay(_lackChip, lack);
}

/// Its result line in its hint's place, coming in the first time: what a run is at while it runs, what it came to once
/// it has ended.
- (void)showLine:(BOOL)waits {
  BOOL fresh = _resultLine.hidden;
  _hint.hidden = YES;
  _resultLine.hidden = NO;
  _wait.hidden = !waits;
  _mark.hidden = _result.hidden = waits;
  if (!fresh) return;
  _resultLine.wantsLayer = YES;
  MVFade(_resultLine.layer, 0, 1, kShowSeconds);
}

- (void)tell:(NSString *)word symbol:(NSString *)symbol color:(NSColor *)color {
  [_mark paint:symbol color:color];
  _result.stringValue = MVWord(word);
  [self showLine:NO];
}

- (void)began:(NSDictionary *)run device:(nullable NSString *)device {
  self.running = run[@"name"];
  self.armed = NO;
  _button.quiet = YES;
  _command = [NSString stringWithFormat:@"$ %@", run[@"command"]];
  _said = [NSMutableString string];
  _log.stringValue = _command;
  if (_opened) [self showDetails:NO];
  _device = device;
  _began = [NSDate date];
  self.file = nil;
  _open.hidden = _meta.hidden = YES;
  _details.hidden = NO;
  _button.title = MVWord(@"Stop");
  _wait.words = MVWord(@"Running…");
  _wait.since = _began;
  [self showLine:YES];
}

- (void)heardText:(NSString *)text {
  [_said appendString:text];
  NSArray<NSString *> *lines = [[_said stringByTrimmingCharactersInSet:NSCharacterSet.newlineCharacterSet] componentsSeparatedByString:@"\n"];
  NSUInteger from = lines.count > kLinesShown ? lines.count - kLinesShown : 0;
  // the command stays in sight, however much it says
  NSArray<NSString *> *shown = [lines subarrayWithRange:NSMakeRange(from, lines.count - from)];
  _log.stringValue = [[@[_command ?: @""] arrayByAddingObjectsFromArray:shown] componentsJoinedByString:@"\n"];
}

- (void)ended:(NSDictionary *)run {
  NSString *sentence = sentenceOf(run);
  BOOL good = [run[@"code"] intValue] == 0, stopped = [run[@"stopped"] boolValue], more = unfinished(sentence);
  BOOL plain = [sentence isEqual:@"Stopped"];
  [self tell:sentence
      symbol:plain ? @"stop.circle" : more          ? @"exclamationmark.triangle.fill"
                                  : good || stopped ? @"checkmark.circle.fill"
                                                    : @"xmark.octagon.fill"
       color:plain ? MVQuietColor() : more          ? MVOrange()
                                  : good || stopped ? MVGreen()
                                                    : MVRed()];
  [_resultLine layoutSubtreeIfNeeded];
  MVPulse(_mark, kEndGrows);
  MVAnnounce(sentence);
  self.running = nil;
  _button.title = MVWord(_verb);
  NSString *took = durationOf(-_began.timeIntervalSinceNow);
  _meta.stringValue = _device ? [NSString stringWithFormat:@"%@ · %@", _device, took] : took;
  _meta.hidden = !_began;
  self.file = run[@"file"];
  _open.hidden = !self.file;
  if (![sentence isEqual:@"It failed."] || !_logCard.hidden) return;
  [self showDetails:YES];
  _opened = YES;
}

/// What a preview ends in: the same button, in colour, does what it showed.
- (void)armAs:(NSString *)title {
  self.armed = YES;
  _button.title = MVWord(title);
  _button.quiet = NO;
  [self showDetails:YES];
}

- (void)showDetails:(BOOL)shown {
  _opened = NO;
  _logCard.hidden = !shown;
  _details.title = MVWord(shown ? @"Hide Details" : @"Show Details");
}

- (void)toggleDetails:(id)sender {
  [self showDetails:_logCard.hidden];
}

@end
