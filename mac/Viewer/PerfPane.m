// The Performance pane, top down: one sentence, three figures, a minute of readings, the measures, and what they came to,
// now and before. The measures are the ones an agent calls, run by the parent and kept with every other run: this draws what
// it is told.
#import "List.h"
#import "PaneHead.h"
#import "Place.h"
#import "Readings.h"
#import "Wait.h"
#import "Words.h"

enum { kResults = 20 };
static const double kNewsGrows = 1.02, kFirstFrom = 14;
static const double kRowHeight = 36, kRowInset = 10, kTile = 24, kBetween = 14, kMaySwayShare = 0.1, kMaySwayFps = 3, kWaiting = 0.6;
/// The Inspector's width, less what it leaves at its sides.
static const double kWordsWide = 288;

/// A row of a pane, the whole width of it: one of the measures, or the dashboard.
static NSButton *rowButton(NSString *name, NSInteger hue, id target) {
  // its size is its row's: `buttonWithTitle:` would size it by the system's cell first
  NSButton *button = [[MVBarButton alloc] initWithFrame:NSZeroRect];
  button.title = @"";
  button.target = target;
  button.action = @selector(control:);
  button.identifier = name;
  button.accessibilityLabel = MVControlTitle(name);
  button.bordered = NO;
  NSView *mark = MVTile(MVControlSymbol(name), MVHueTile(hue), kTile);
  NSTextField *words = MVText(MVControlTitle(name), MVStyleBody);
  NSStackView *row = [NSStackView stackViewWithViews:@[mark, words]];
  row.spacing = 10;
  row.translatesAutoresizingMaskIntoConstraints = NO;
  [button addSubview:row];
  [NSLayoutConstraint activateConstraints:@[
    [button.heightAnchor constraintEqualToConstant:kRowHeight],
    [row.leadingAnchor constraintEqualToAnchor:button.leadingAnchor
                                      constant:kRowInset],
    [row.centerYAnchor constraintEqualToAnchor:button.centerYAnchor],
  ]];
  return button;
}

/// Rows that belong together on one card, with a hairline between them.
static NSView *grouped(NSArray<NSView *> *rows) {
  NSMutableArray<NSView *> *lines = [NSMutableArray array];
  for (NSView *row in rows) {
    if (lines.count) [lines addObject:MVSeparator()];
    [lines addObject:row];
  }
  return MVCardInset(MVPlaceColumn(lines, 0), 2, 0);
}

/// The pane's column, top down, in what room the Inspector has.
@interface MVPerfPage : NSView
@end

@implementation MVPerfPage
- (BOOL)isFlipped {
  return YES;
}
@end

@implementation MVPerfPane {
  NSMutableArray<MVTrend *> *_trends;
  NSTextField *_sentence, *_app;
  /// The sentence of how the app runs now, and what a refusal of a measure says to do next, in the band under it.
  MVPaneHead *_head;
  NSString *_shownApp, *_notYours;
  NSView *_slack, *_none, *_resultsCard, *_againCard;
  NSArray<NSButton *> *_measures;
  NSMutableArray<NSDictionary *> *_kept;
  NSArray<NSDictionary *> *_past;
  BOOL _measured, _measuring;
  MVList *_results;
  NSLayoutConstraint *_fit;
  NSNumber *_pictureRate;
  double _held, _heldSince;
  NSString *_heldApp;
  /// A measure under way, how far it is and how long it has taken, under the measures it greys.
  MVWaitView *_progress;
  /// Says each row's "… ago" again while the pane shows: said once, it stood at "1 second ago" for minutes.
  NSTimer *_ago;
}

@synthesize head = _head;

- (instancetype)initWithFrame:(NSRect)frame target:(id)target {
  if ((self = [super initWithFrame:frame])) {
    _kept = [NSMutableArray array];
    _past = @[];
    _trends = [NSMutableArray array];
    NSMutableArray<NSView *> *lines = [NSMutableArray array];
    [_trends addObjectsFromArray:MVTrends()];
    for (MVTrend *trend in _trends) [lines addObject:trend.view];
    _sentence = MVText(@"Waiting for the first readings", MVStyleStrong);
    _app = MVPaneNote(@"Open an app, then measure it. It restarts.");
    MVHoldContent(_app);
    // no Refresh: its readings come by themselves, each second, and a measure has buttons of its own
    _head = [[MVPaneHead alloc] initWithLine:_sentence refresh:nil target:nil action:nil];
    _measures = @[rowButton(@"measureLaunch", 0, target), rowButton(@"measureScroll", 1, target), rowButton(@"journey", 2, target), rowButton(@"measureAgain", 2, target)];
    _progress = MVNewWait(MVStyleCallout, kWordsWide);
    _progress.hidden = YES;
    // every measure here runs under the parent's Stop, which ends it at its next call to the device
    [_progress stopWith:@"Stop" name:@"measureStop" target:self action:@selector(stopMeasure:)];
    // one more go of the journey the gate could not decide, offered only while that could decide it
    _againCard = grouped(@[_measures.lastObject]);
    _againCard.hidden = YES;
    _none = MVEmptyCard(@"chart.bar.xaxis", @"No results yet. A measure gives you a number to compare against.");
    _results = [MVList new];
    [_results letRowsArrive];
    __weak MVPerfPane *weak = self;
    _results.onHeights = ^{
      [weak fitResults];
    };
    _resultsCard = MVCardInset(_results, 2, 0);
    _slack = [NSView new];
    [_slack setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    NSView *measures = grouped([_measures subarrayWithRange:NSMakeRange(0, 3)]);
    NSMutableArray<NSView *> *all = [NSMutableArray arrayWithObject:_head];
    [all addObjectsFromArray:lines];
    NSButton *dashboard = rowButton(@"dashboard", 3, target);
    dashboard.toolTip = MVWord(@"Write one page of what was measured, and open it.");
    [all addObjectsFromArray:@[MVPaneHeading(@"Measure"), measures, _progress, _app, MVPaneHeading(@"Results"), _none, _resultsCard, _againCard, _slack, grouped(@[dashboard])]];
    NSStackView *stack = [NSStackView stackViewWithViews:all];
    stack.orientation = NSUserInterfaceLayoutOrientationVertical;
    stack.alignment = NSLayoutAttributeLeading;
    stack.spacing = 8;
    for (NSView *line in stack.arrangedSubviews) [line.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
    [stack setCustomSpacing:kBetween afterView:_head];
    [stack setCustomSpacing:kBetween afterView:lines.lastObject];
    [stack setCustomSpacing:kBetween afterView:_app];
    [_resultsCard setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    // as tall as its rows, where the slack under it would take the room as well as it and leave the card bare; and shorter, its
    // rows scrolling, before anything over it gives way
    _fit = [_resultsCard.heightAnchor constraintEqualToConstant:kRowHeight];
    _fit.priority = 300;
    _fit.active = YES;
    // the pane scrolls where its cards run past the Inspector, as a short window's did: they gave way before, and the
    // results' card was cut to half a row
    NSScrollView *scroll = [NSScrollView new];
    scroll.drawsBackground = NO;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    scroll.translatesAutoresizingMaskIntoConstraints = NO;
    NSView *page = [MVPerfPage new];
    page.translatesAutoresizingMaskIntoConstraints = stack.translatesAutoresizingMaskIntoConstraints = NO;
    [page addSubview:stack];
    scroll.documentView = page;
    [self addSubview:scroll];
    NSClipView *clip = scroll.contentView;
    [NSLayoutConstraint activateConstraints:@[
      [scroll.topAnchor constraintEqualToAnchor:self.topAnchor],
      [scroll.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [scroll.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
      [scroll.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [page.topAnchor constraintEqualToAnchor:clip.topAnchor],
      [page.leadingAnchor constraintEqualToAnchor:clip.leadingAnchor],
      [page.widthAnchor constraintEqualToAnchor:clip.widthAnchor],
      // as tall as the pane at least, so that the dashboard stands at its foot
      [page.heightAnchor constraintGreaterThanOrEqualToAnchor:clip.heightAnchor],
      [stack.topAnchor constraintEqualToAnchor:page.topAnchor],
      [stack.leadingAnchor constraintEqualToAnchor:page.leadingAnchor],
      [stack.trailingAnchor constraintEqualToAnchor:page.trailingAnchor],
      [stack.bottomAnchor constraintEqualToAnchor:page.bottomAnchor],
    ]];
    [self listResults];
  }
  return self;
}

- (void)setPictureRate:(double)rate {
  _pictureRate = @(rate);
}

/// One sentence a person reads before the numbers. How long a rate has held is counted from when it last moved by more than a
/// screen's own sway.
- (NSString *)sentenceFor:(nullable NSNumber *)rate {
  if (!rate) return @"Waiting for the first readings";
  double value = rate.doubleValue, now = MVNowMs();
  if (fabs(value - _held) > MAX(kMaySwayFps, _held * kMaySwayShare) || _heldSince <= 0) {
    _held = value;
    _heldSince = now;
  }
  int seconds = (int)((now - _heldSince) / 1000);
  if (value <= 0) return seconds > 0 ? [NSString stringWithFormat:@"Nothing has moved for %d s", seconds] : @"Nothing moving";
  return seconds > 0 ? [NSString stringWithFormat:@"Steady at %.0f fps for %d s", value, seconds] : [NSString stringWithFormat:@"Moving at %.0f fps", value];
}

- (void)show:(NSDictionary *)message {
  // a reading sent as a measure began is of before it, and the measure has the device to itself
  if (_measuring) return;
  NSDictionary *sample = message[@"sample"];
  NSString *app = [sample[@"app"] isKindOfClass:NSString.class] ? sample[@"app"] : nil;
  // another app in front holds a rate of its own: how long the last one held says nothing of it, and its lines are its own
  if (![(app ?: @"") isEqual:_heldApp ?: @""]) {
    _heldSince = 0;
    for (MVTrend *trend in _trends) MVClearTrend(trend);
  }
  _heldApp = app;
  // the system's own screen in front, as the home screen: its numbers are no app's of the person's
  BOOL others = app && [app isEqual:_notYours];
  if (others) _sentence.stringValue = @"No app of yours is in front";
  for (MVTrend *trend in _trends) {
    NSNumber *value = others ? nil : MVReadingOf(sample, trend.field, _pictureRate);
    NSString *why = others ? ([trend.field isEqual:@"fps"] ? @"Open one of your apps on the device: its frame rate, CPU and memory show here." : @"") : MVReasonOf(sample, trend.field);
    trend.why.stringValue = why;
    trend.reason.hidden = !why.length;
    // with no number there is nothing to draw, and with one the line says what the words cannot
    trend.line.hidden = !value;
    if (!value) trend.judged.hidden = YES;
    BOOL still = [trend.field isEqual:@"fps"] && value && value.doubleValue <= 0;
    trend.now.stringValue = still ? @"Still" : value ? MVReadingWords(value.doubleValue, trend.unit)
                                                     : @"–";
    if ([trend.field isEqual:@"fps"] && !others) {
      _sentence.stringValue = [self sentenceFor:value];
      // the capsule counts the picture that reaches this Mac, and a device that counts its app's frames is read here; a
      // rate the device counts with a note beside it is its display's, as an iPhone's is, and is no app's
      if (value) trend.title.stringValue = ![sample[@"fps"] isKindOfClass:NSNumber.class] ? @"Picture frame rate" : why.length ? @"Frame rate"
                                                                                                                               : @"App frame rate";
    }
    if (!value) continue;
    [trend.line pass];
    [trend.line add:value.doubleValue];
    MVJudge(trend, value.doubleValue, sample);
  }
}

/// What it is at, as the capsule says it, under the measures that wait for it: a bar where its line counts, and its time
/// from its first line, as every line after is the same measure further on.
- (void)showMeasuring:(NSString *)line {
  if (!_measuring) _progress.since = [NSDate date];
  if (!_measuring) _progress.stop.enabled = YES;
  double part;
  NSString *words = MVMeasuringWords(line, &part);
  _progress.words = words ? MVSentence(words) : MVWord(@"Measuring…");
  _progress.part = part;
  _progress.hidden = NO;
  [_head clear];
  // nothing is read while it runs, so nothing read before stands as now, and how long a rate held starts again after
  _measuring = YES;
  _heldSince = 0;
  _sentence.stringValue = @"Readings wait while a measure runs";
  for (MVTrend *trend in _trends) {
    trend.now.stringValue = @"–";
    trend.line.hidden = YES;
    trend.reason.hidden = YES;
    trend.judged.hidden = YES;
  }
  for (NSButton *measure in _measures) {
    measure.enabled = NO;
    measure.alphaValue = kWaiting;
  }
}

/// How long ago, as a person says it, of a time in ms since 1970: said as the row draws, so that it moves on.
static NSString *agoOf(double at) {
  double gone = NSDate.date.timeIntervalSince1970 * 1000 - at;
  NSString *const ones[] = {@"1 second ago", @"1 minute ago", @"1 hour ago", @"1 day ago"};
  NSString *const manies[] = {@"%@ seconds ago", @"%@ minutes ago", @"%@ hours ago", @"%@ days ago"};
  const double units[] = {1e3, 60e3, 3600e3, 86400e3};
  int unit = 0;
  while (unit < 3 && gone >= units[unit + 1]) unit++;
  long n = MAX(1, lround(gone / units[unit]));
  return n == 1 ? MVWord(ones[unit]) : MVFormat(manies[unit], @[@(n).stringValue]);
}

static MVRow *rowOfResult(NSDictionary *result) {
  MVRow *row = [MVRow new];
  // that it ran is no verdict: only what its tool found in it, or that it did not run, gets a mark of its own. A journey
  // the gate judged has one of three: slower, fine, or could not decide
  NSString *verdict = result[@"verdict"];
  BOOL plain = [result[@"ok"] boolValue] && ![result[@"flagged"] boolValue], regression = [verdict isEqual:@"regression"];
  BOOL undecided = [verdict isEqual:@"inconclusive"], fine = plain && [verdict isEqual:@"pass"];
  // its name and its value said in the Mac's language, each on its own: joined first, the two had no row
  NSString *title = MVWord(result[@"title"] ?: @"");
  row.title = [result[@"value"] length] ? [NSString stringWithFormat:@"%@  %@", title, MVSentence(result[@"value"])] : title;
  // a refusal names the app in front as it is, and whole: a launcher's id was cut in its middle. What was measured says
  // the hub's own words, its runs and what stands behind the number, joined: no name is in it
  NSString *detail = result[@"detail"] ?: @"";
  detail = [result[@"ok"] boolValue] ? MVWord(detail) : MVSentence(detail);
  // a kept run's when, said as it draws
  if ([result[@"at"] isKindOfClass:NSNumber.class]) {
    NSString *when = agoOf([result[@"at"] doubleValue]);
    detail = detail.length ? [NSString stringWithFormat:@"%@ · %@", detail, when] : when;
  }
  row.detail = detail;
  // a refusal, and what the gate made of a journey and why, are read whole: a cut would leave the reason unread
  row.wraps = !result[@"ok"] || verdict != nil;
  // what to keep in mind of the number, in the Mac's language: a kept run's line keeps the measure's caution
  row.help = [result[@"why"] isKindOfClass:NSString.class] ? MVFindingWords(result[@"why"]) : nil;
  row.symbol = regression ? @"arrow.up.circle.fill" : undecided ? @"questionmark.circle.fill"
                                                  : fine        ? @"checkmark.circle.fill"
                                                  : plain       ? @"chart.bar"
                                                                : @"exclamationmark.triangle.fill";
  row.tint = regression ? MVRed() : undecided ? MVOrange()
                                : fine        ? MVGreen()
                                : plain       ? MVHue(0)
                                              : MVOrange();
  return row;
}

/// When a line was measured, in ms since 1970: a kept run's as the hub says it, one of this session's as it came.
static double measuredAt(NSDictionary *result) {
  id at = result[@"at"] ?: result[@"came"];
  return [at isKindOfClass:NSNumber.class] ? [at doubleValue] : 0;
}

/// Newest first, by when each was measured: a refusal of this session stood over a measure the Mac kept after it.
- (NSArray<NSDictionary *> *)allResults {
  return [[_kept arrayByAddingObjectsFromArray:_past] sortedArrayWithOptions:NSSortStable
                                                             usingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
                                                               return [@(measuredAt(b)) compare:@(measuredAt(a))];
                                                             }];
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  [_ago invalidate];
  _ago = nil;
  if (!self.window) return;
  __weak MVPerfPane *weak = self;
  _ago = [NSTimer scheduledTimerWithTimeInterval:10
                                         repeats:YES
                                           block:^(__unused NSTimer *timer) {
                                             [weak sayAgo];
                                           }];
}

/// The rows again, where what one says of when has moved on since it was drawn.
- (void)sayAgo {
  NSArray<NSDictionary *> *all = self.allResults;
  NSArray<MVRow *> *drawn = _results.rows;
  for (NSUInteger i = 0; i < all.count && i < drawn.count; i++)
    if (![rowOfResult(all[i]).detail isEqual:drawn[i].detail]) return [self listResults];
}

/// The card as tall as its rows and no taller: what is left stands under it, not empty inside it. Its style keeps a margin
/// over the first row, and as much under the last. Each row is measured first, where one below what showed was guessed,
/// and the card is made again as their words wrap anew at a new width: rows listed before the pane stood were measured
/// as one line each, and a judged journey's second line was cut.
- (void)fitResults {
  NSTableView *table = (NSTableView *)_results.documentView;
  NSInteger last = table.numberOfRows - 1;
  if (last >= 0) {
    // the rows' heights asked, as the list asks them, and then any guessed measured
    [table rectOfRow:last];
    [_results measureGuessedTo:(NSUInteger)last];
  }
  _fit.constant = (last >= 0 ? NSMaxY([table rectOfRow:last]) + NSMinY([table rectOfRow:0]) : 0) + 4;
}

- (void)listResults {
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSDictionary *result in self.allResults) [rows addObject:rowOfResult(result)];
  BOOL first = _resultsCard.hidden;
  _results.rows = rows;
  _none.hidden = _results.rows.count > 0;
  _resultsCard.hidden = !_none.hidden;
  [self fitResults];
  // only what was just measured is news: a window opening on old results shows them
  if (first && _none.hidden && _measured) MVSlideIn(_resultsCard, kFirstFrom);
}

/// The measure under way stops at its next call to the device: the parent says when it has, and the measures come back.
- (void)stopMeasure:(NSButton *)sender {
  sender.enabled = NO;
  MVEmitFrom(self, @{@"op": @"control", @"name": @"measureStop"});
}

- (void)showMeasured:(NSDictionary *)result {
  _progress.hidden = YES;
  for (NSButton *measure in _measures) {
    measure.enabled = YES;
    measure.alphaValue = 1;
  }
  // one stopped measured nothing: the results stay as they were, and the note says so, a person's own doing and no alarm
  BOOL stopped = [result[@"stopped"] boolValue];
  NSMutableDictionary *line = [result mutableCopy];
  line[@"came"] = @(NSDate.date.timeIntervalSince1970 * 1000);
  if (!stopped) [_kept insertObject:line atIndex:0];
  if (!stopped) _againCard.hidden = ![result[@"again"] boolValue];
  _measured = _measured || !stopped;
  _measuring = NO;
  _heldSince = 0;
  _sentence.stringValue = @"Waiting for the first readings";
  NSString *hint = [result[@"hint"] isKindOfClass:NSString.class] ? result[@"hint"] : @"";
  if (stopped) hint = @"Measure stopped";
  // what a refusal says to do next, in the band a person reads before the next measure: a stop in no alarm's colour
  if (hint.length) [_head tell:MVWord([[hint substringToIndex:1].uppercaseString stringByAppendingString:[hint substringFromIndex:1]]) what:@"" tone:stopped ? MVAnswerNote : MVAnswerCaution];
  else [_head clear];
  // what to do next is said once: the note under the measures says it of no app as well
  _app.hidden = hint.length > 0;
  if (_kept.count > kResults) [_kept removeLastObject];
  [self listResults];
}

- (BOOL)offersAgain {
  return !_againCard.hidden && !_measuring;
}

- (BOOL)measuring {
  return _measuring;
}

/// What was measured here before, newest first: what is kept on the Mac stands in for this session's own lines of the same.
- (void)showHistory:(NSDictionary *)message {
  _past = [message[@"results"] isKindOfClass:NSArray.class] ? message[@"results"] : @[];
  NSString *app = [message[@"app"] length] ? message[@"app"] : nil;
  // the app in front, by its id, where it is none of the person's: its readings are not shown as theirs
  _notYours = [message[@"notYours"] isKindOfClass:NSString.class] ? message[@"notYours"] : nil;
  // what was measured of the app before stays with it: another app in front starts from its own
  if (!(app == _shownApp || [app isEqual:_shownApp])) {
    [_kept removeAllObjects];
    [_head clear];
    _againCard.hidden = YES;
    _app.hidden = NO;
  }
  _shownApp = app;
  // a line the Mac kept stands in for this session's own: one it has no number of to keep stays
  [_kept filterUsingPredicate:[NSPredicate predicateWithFormat:@"NOT (ok == YES AND kept == YES)"]];
  // the app's name is its own, in any language
  _app.stringValue = app ? MVFormat(@"A measure restarts %@.", @[app]) : MVWord(@"Open an app, then measure it. It restarts.");
  if (app) MVNoteFrontApp(app);
  [self listResults];
  // only a measure just made is news: a window opening on an old regression has nothing to announce
  if (_measured && [_past.firstObject[@"verdict"] isEqual:@"regression"]) {
    MVAnnounce(_past.firstObject[@"title"]);
    MVPulse(_results, kNewsGrows);
  }
  _measured = NO;
}

- (NSString *)shownFor:(NSString *)field {
  for (MVTrend *trend in _trends)
    if ([trend.field isEqual:field]) return trend.now.stringValue;
  return @"";
}

- (BOOL)lastMarked {
  return ![_results.rows.firstObject.symbol isEqual:@"chart.bar"];
}

- (NSString *)lastResult {
  return _results.rows.firstObject.title ?: @"";
}

@end
