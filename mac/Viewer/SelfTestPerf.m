// The Performance pane as a phone's window showed it, in a pane as tall as an Inspector in the hub.
#import "List.h"
#import "PaneHead.h"
#import "SelfTest.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"

static MVPerfPane *tallPane(NSWindow **window) {
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 1000) target:NSNull.null];
  *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 1100) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  [(*window).contentView addSubview:pane];
  [*window display];
  return pane;
}

/// An iPhone's card said App frame rate over its own note that the rate is the display's.
static void checkDisplayRate(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSTextField *title = [[[pane valueForKey:@"_trends"] lastObject] valueForKey:@"title"];
  [pane show:@{@"sample": @{@"at": @3, @"fps": @20, @"absent": @{@"fps": @"the display, not the app: a mirror alone keeps it near 20"}}}];
  MVCheck(@"performance: an iPhone's display rate is called no app's", [title.stringValue isEqual:@"Frame rate"], title.stringValue);
}

/// What a measure does to the app, on one line at the width the Inspector opens at, had an empty one under it.
static void checkNoteFits(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  [pane setFrameSize:NSMakeSize(MVInspectorOpens - 32, 1000)];
  [window display];
  double high = NSHeight([(NSView *)[pane valueForKey:@"_app"] frame]);
  MVCheck(@"performance: what a measure does to the app stands on as many lines as it needs at the Inspector's width", high > 10 && high < 20, [NSString stringWithFormat:@"%.0f high", high]);
}

/// The note told of another app once the pane stands: words that need a second line there, and would have stood on one at
/// the most the Inspector is drawn, kept the height of the one line before them, and their end was cut.
static void checkNoteGrows(void) {
  MVTestTurkish(YES);
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  [pane setFrameSize:NSMakeSize(MVInspectorOpens - 32, 1000)];
  [window display];
  NSView *note = [pane valueForKey:@"_app"];
  double one = NSHeight(note.frame);
  [pane showHistory:@{@"results": @[],
                      @"app": @"Shop"}];
  [window display];
  double two = NSHeight(note.frame);
  MVTestTurkish(NO);
  MVCheck(@"performance: the note grows as it names the app in front, its words whole", one > 10 && one < 20 && two > one * 1.7, [NSString stringWithFormat:@"%.0f high, then %.0f", one, two]);
}

/// On an iPhone the card stood bare after Measure Launch, as the room under it went to the space below.
static void checkKeptResult(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  [pane showHistory:@{@"results": @[],
                      @"app": @"appdyno fixture"}];
  [window display];
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"1754 ms",
                       @"kept": @YES}];
  [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                      @"title": @"Cold launch",
                                      @"value": @"1754 ms",
                                      @"detail": @"1 second ago"}],
                      @"app": @"appdyno fixture"}];
  MVPump(0.5);
  [window display];
  MVList *list = [pane valueForKey:@"_results"];
  NSView *row = [(NSTableView *)list.documentView rowViewAtRow:0 makeIfNecessary:NO];
  MVCheck(@"performance: a result the Mac kept stands whole in its card", row && NSWidth(row.frame) > 100 && NSContainsRect(list.documentVisibleRect, row.frame),
          [NSString stringWithFormat:@"row %@ shown %@", NSStringFromRect(row.frame), NSStringFromRect(list.documentVisibleRect)]);
}

/// A measure the app was relaunched for said nothing was measured; the one after it, which the Mac kept, stood under it.
static void checkNewestFirst(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                      @"title": @"Cold launch",
                                      @"value": @"1754 ms",
                                      @"at": @1577836800000}],
                      @"app": @"appdyno fixture"}];
  [pane showMeasured:@{@"title": @"No measure", @"detail": @"relaunched with the frame probe", @"hint": @"open the screen to measure again"}];
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Scroll",
                       @"value": @"3% jank",
                       @"kept": @YES}];
  // as the hub says a run's time, in ms since 1970, and as it ends: after the refusal came
  NSNumber *now = @((NSDate.date.timeIntervalSince1970 + 1) * 1000);
  [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                      @"title": @"Scroll",
                                      @"value": @"3% jank",
                                      @"at": now},
                                    @{@"ok": @YES,
                                      @"title": @"Cold launch",
                                      @"value": @"1754 ms",
                                      @"at": @1577836800000}],
                      @"app": @"appdyno fixture"}];
  NSArray<MVRow *> *rows = ((MVList *)[pane valueForKey:@"_results"]).rows;
  NSString *order = [[rows valueForKey:@"title"] componentsJoinedByString:@" | "];
  MVCheck(@"performance: results stand newest first, a measure the Mac kept over a refusal before it", rows.count == 3 && [rows[0].title hasPrefix:@"Scroll"] && [rows[1].title isEqual:@"No measure"], order);
}

/// A Xiaomi with its screen off: the row's line read `Nothing that can be…not an app of yours`, cut in its middle.
static void checkRefusedWhole(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSString *what = @"Wake the device if its screen is off, open one of your apps, then measure it.";
  [pane showMeasured:@{@"title": @"Open an app first",
                       @"detail": @"No app is in front",
                       @"hint": what}];
  [window layoutIfNeeded];
  NSTextField *hint = [pane.head.band valueForKey:@"_words"];
  NSRect needed = [hint.attributedStringValue boundingRectWithSize:NSMakeSize(NSWidth(hint.frame) - 4, CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin];
  MVCheck(@"performance: what to do when no app of yours is in front is said whole, in the band under the head", !pane.head.band.hiddenOrHasHiddenAncestor && [pane.head.band.said isEqual:what] && pane.head.band.tone == MVAnswerCaution && NSHeight(hint.frame) >= NSHeight(needed) - 1, [NSString stringWithFormat:@"%.0f for %.0f", NSHeight(hint.frame), NSHeight(needed)]);
}

/// A view of `view` that says `words`, wherever it stands in it: a label, or a row that draws its line beneath itself.
static NSView *saying(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] ? [((NSTextField *)view).stringValue isEqual:words] : [view.accessibilityValue isEqual:words]) return view;
  for (NSView *sub in view.subviews)
    if (saying(sub, words)) return saying(sub, words);
  return nil;
}

/// An emulator's launcher in front: its row read `com.google.android…slauncher is in front`, cut in the middle.
static void checkLongIdWhole(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSString *front = @"com.google.android.apps.nexuslauncher is in front";
  [pane showMeasured:@{@"title": @"Open an app first",
                       @"detail": front,
                       @"hint": @"A measure restarts the app it measures, so it measures only an app of yours: open one, then measure it."}];
  [window layoutIfNeeded];
  [window display];
  MVList *list = [pane valueForKey:@"_results"];
  NSView *line = saying(list, front);
  // where its words stand: a label's frame, or the place a row that draws them itself gives them, which must lie in it
  BOOL label = [line isKindOfClass:NSTextField.class];
  NSRect at = label || ![line respondsToSelector:NSSelectorFromString(@"beneathRect")] ? line.bounds : [[line valueForKey:@"beneathRect"] rectValue];
  // the words themselves, at that width: a label's own string keeps a middle cut that measures as one line
  NSRect needed = [front boundingRectWithSize:NSMakeSize(NSWidth(at), CGFLOAT_MAX) options:NSStringDrawingUsesLineFragmentOrigin attributes:@{NSFontAttributeName: (label ? ((NSTextField *)line).font : nil) ?: [NSFont systemFontOfSize:11]}];
  MVCheck(@"performance: a refused measure's row reads its whole app id", line && NSHeight(at) >= NSHeight(needed) - 1 && NSContainsRect(NSInsetRect(line.bounds, -0.5, -0.5), at) && NSContainsRect(list.documentVisibleRect, [list.documentView convertRect:at fromView:line]), [NSString stringWithFormat:@"%.0f for %.0f", NSHeight(at), NSHeight(needed)]);
}

/// Journeys the gate judged, kept, each saying why: their card was made as tall as their rows when they were listed, those
/// below the one row it showed guessed, or all of them measured as one line where the pane had no width yet.
static void checkCardFitsRows(void) {
  NSArray<NSString *> *why = @[@"Regression found, measured again, median of 5",
                               @"Could not judge: the flow's steps changed since its baseline, too few samples, median of 5, loaded Mac",
                               @"Passed, median of 5"];
  NSMutableArray<NSDictionary *> *kept = [NSMutableArray array];
  for (NSUInteger i = 0; i < 6; i++)
    [kept addObject:@{@"ok": @YES,
                      @"title": @"Flow",
                      @"value": @"1840 ms",
                      @"verdict": @[@"regression", @"inconclusive", @"pass"][i % 3],
                      @"detail": why[i % 3],
                      @"at": @(1577836800000 - i * 60000.0)}];
  NSMutableArray<NSString *> *off = [NSMutableArray array];
  for (NSNumber *stood in @[@YES, @NO]) {
    MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 1000) target:NSNull.null];
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 1100) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
    if (stood.boolValue) {
      [window.contentView addSubview:pane];
      [pane showHistory:@{@"results": @[kept.lastObject],
                          @"app": @"appdyno fixture"}];
      [window display];
    }
    [pane showHistory:@{@"results": kept, @"app": @"appdyno fixture"}];
    if (!stood.boolValue) [window.contentView addSubview:pane];
    [window display];
    MVPump(0.2);
    [window layoutIfNeeded];
    NSTableView *table = ((MVList *)[pane valueForKey:@"_results"]).documentView;
    CGFloat rows = NSMaxY([table rectOfRow:table.numberOfRows - 1]) + NSMinY([table rectOfRow:0]), card = NSHeight(((NSView *)[pane valueForKey:@"_results"]).frame);
    if (table.numberOfRows != 6 || fabs(card - rows) > 1) [off addObject:[NSString stringWithFormat:@"%@: %ld rows, %.0f tall, in a list %.0f tall", stood.boolValue ? @"listed in a pane laid out" : @"listed before", (long)table.numberOfRows, rows, card]];
  }
  MVCheck(@"performance: the results are as tall as their rows, whose lines wrap, listed before the pane stood and after", !off.count, [off componentsJoinedByString:@"; "]);
}

/// A list's heights told while it tells them: a fit asks the rows' heights, and where a row it asked was guessed again, as
/// one whose measured height was let go, it measured that row and told its heights anew inside the fit, which asked
/// again, until the stack ran out and the app ended (seen once, as the self test ran beside the unit tests).
static void checkFitEnds(void) {
  NSMutableArray<NSDictionary *> *kept = [NSMutableArray array];
  for (NSUInteger i = 0; i < 6; i++)
    [kept addObject:@{@"ok": @YES,
                      @"title": @"Flow",
                      @"value": @"1840 ms",
                      @"verdict": @"inconclusive",
                      @"detail": @"Could not judge: the flow's steps changed since its baseline, too few samples, median of 5, loaded Mac",
                      @"at": @(1577836800000 - i * 60000.0)}];
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 1000) target:NSNull.null];
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 1100) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  [window.contentView addSubview:pane];
  [pane showHistory:@{@"results": kept, @"app": @"appdyno fixture"}];
  [window display];
  MVList *list = [pane valueForKey:@"_results"];
  void (^fit)(void) = list.onHeights;
  __block NSUInteger told = 0;
  void (^guessAll)(void) = ^{
    [list setValue:[NSMutableIndexSet indexSetWithIndexesInRange:NSMakeRange(0, kept.count)] forKey:@"_guessed"];
  };
  list.onHeights = ^{
    // deep enough to tell, short of what a stack takes
    if (++told >= 64) return;
    guessAll();
    fit();
  };
  guessAll();
  [list measureGuessedTo:kept.count - 1];
  list.onHeights = fit;
  MVCheck(@"performance: a card fitted to its rows as their heights are told again inside the fit ends", told == 1, [NSString stringWithFormat:@"told %lu times", (unsigned long)told]);
}

/// What was measured is the hub's own words, joined, and said in Turkish each of them.
static void checkSaidJoined(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  MVTestTurkish(YES);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms",
                       @"detail": @"median of 5, stream running"}];
  MVTestTurkish(NO);
  MVRow *row = ((MVList *)[pane valueForKey:@"_results"]).rows.firstObject;
  MVCheck(@"performance: a result's line is said in Turkish, each part of it", [row.detail isEqual:@"5 ölçümün ortancası, yayın açık"], row.detail);
}

/// A kept run's row said "1 second ago" for as long as the pane stayed open.
static void checkAgoMovesOn(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  double now = NSDate.date.timeIntervalSince1970 * 1000;
  [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                      @"title": @"Scroll",
                                      @"value": @"12% jank",
                                      @"detail": @"",
                                      @"at": @(now - 1000)}],
                      @"app": @"appdyno fixture"}];
  MVRow * (^first)(void) = ^{
    return ((MVList *)[pane valueForKey:@"_results"]).rows.firstObject;
  };
  NSString *then = first().detail ?: @"";
  // the pane's own clock, as it fires while it shows, until what the row says moves on, as a count rounded to the second
  // does from 1.5 s; none is no row said again
  MVPumpUntil(5, ^BOOL {
    [(NSTimer *)[pane valueForKey:@"_ago"] fire];
    return ![first().detail ?: @"" isEqual:then];
  });
  NSString *later = first().detail ?: @"";
  MVCheck(@"performance: a kept run's \"ago\" moves on while the pane shows, with nothing sent again", [then isEqual:MVWord(@"1 second ago")] && [later hasSuffix:@"seconds ago"] && ![later isEqual:then], [NSString stringWithFormat:@"%@ → %@", then, later]);
}

/// The history line that stood in for an emulator's measure lost its caution, and its help was a raw time.
static void checkCautionKept(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  MVTestTurkish(YES);
  [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                      @"title": @"Scroll",
                                      @"value": @"12% jank",
                                      @"detail": @"",
                                      @"at": @(NSDate.date.timeIntervalSince1970 * 1000),
                                      @"why": @"virtual device: compare only with its kind"}],
                      @"app": @"appdyno fixture"}];
  NSString *help = ((MVList *)[pane valueForKey:@"_results"]).rows.firstObject.help ?: @"";
  MVTestTurkish(NO);
  MVCheck(@"performance: a kept run of an emulator keeps its caution on its help, in the Mac's language", [help isEqual:@"sanal cihaz: yalnızca kendi türüyle karşılaştırın"], help);
}

/// In Turkish a scroll's row read "Kaydırma  41% jank", its value left in English though the table has it.
static void checkValueSaid(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  MVTestTurkish(YES);
  [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                      @"title": @"Scroll",
                                      @"value": @"41% jank",
                                      @"detail": @""},
                                    @{@"ok": @YES,
                                      @"title": @"Cold launch",
                                      @"value": @"446 ms",
                                      @"detail": @""}],
                      @"app": @"appdyno fixture"}];
  NSArray<MVRow *> *rows = ((MVList *)[pane valueForKey:@"_results"]).rows;
  MVTestTurkish(NO);
  NSString *said = [NSString stringWithFormat:@"%@ | %@", rows.firstObject.title, rows.lastObject.title];
  MVCheck(@"performance: a result's value is said in the Mac's language, a number of its own kept", [said isEqual:@"Kaydırma  %41 takılma | Cold launch  446 ms"], said);
}

/// A simulator's app without the frame probe, after a launch measure: a shot 0.2 s before its readings came again said the
/// pane waited for the first readings.
static void checkReadingsAfterMeasure(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSTextField *sentence = [pane valueForKey:@"_sentence"];
  [pane showMeasuring:@"launch 6 of 6"];
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"5249 ms"}];
  NSString *between = sentence.stringValue;
  [pane show:@{@"sample": @{@"at": @1, @"app": @"dev.app", @"memoryMb": @104, @"cpuPercent": @2, @"absent": @{@"fps": @"dev.app runs without the frame probe"}}}];
  MVCheck(@"performance: after a measure, the first readings that come stand under their app in place of waiting for them, though nothing counts its frames", [between isEqual:@"Waiting for the first readings"] && [sentence.stringValue isEqual:@"dev.app"] && [[pane shownFor:@"memoryMb"] isEqual:@"104 MB"], [NSString stringWithFormat:@"%@ then %@, memory %@", between, sentence.stringValue, [pane shownFor:@"memoryMb"]]);
}

/// A measure under way greyed the pane's measures and said nothing of how far it was: only the capsule said.
static void checkMeasuringSaid(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  MVWaitView *progress = [pane valueForKey:@"_progress"];
  BOOL rest = progress.hiddenOrHasHiddenAncestor;
  [pane showMeasuring:@"launch 3 of 6"];
  NSProgressIndicator *bar = progress.indicator;
  MVCheck(@"performance: a measure under way says what it is at under the measures, with a bar as far along", rest && !progress.hiddenOrHasHiddenAncestor && [progress.words isEqual:MVSentence(@"Measuring launch 3 of 6")] && bar.style == NSProgressIndicatorStyleBar && !bar.hidden && bar.doubleValue == 0.5, progress.words);
  // the next line is the same measure further on: its time goes on from its first
  progress.since = [NSDate dateWithTimeIntervalSinceNow:-12];
  [pane showMeasuring:@"launch 4 of 6"];
  MVCheck(@"performance: past 3 s it says how long the measure has taken, from its first line", [progress.elapsed isEqual:MVFormat(@"%@ s", @[@"12"])] && progress.ticking && progress.indicator.doubleValue > 0.66, progress.elapsed);
  [pane showMeasuring:@"Waiting for iPhone 17 Pro"];
  MVCheck(@"performance: a line with no count turns a spinner beside its words", progress.indicator.style == NSProgressIndicatorStyleSpinning && !progress.indicator.hidden && [progress.words isEqual:MVSentence(@"Waiting for iPhone 17 Pro")], progress.words);
  MVCheck(@"performance: and it has its Stop, as the parent ends every measure it runs", progress.stop && !progress.stop.hiddenOrHasHiddenAncestor && [progress.stop.identifier isEqual:@"measureStop"], nil);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms"}];
  MVCheck(@"performance: once measured it goes, its clock with it", progress.hiddenOrHasHiddenAncestor && !progress.ticking, nil);
}

/// A measure a person stops: its Stop sends the parent the control that ends it, once, and the parent's word that it
/// stopped lists nothing, says so in no alarm's colour, and gives the measures back.
static void checkMeasureStopped(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms"}];
  NSUInteger listed = ((MVList *)[pane valueForKey:@"_results"]).rows.count;
  [pane showMeasuring:@"launch 3 of 6"];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  NSButton *stop = MVFindControl(pane, @"measureStop");
  [stop performClick:nil];
  [stop performClick:nil];
  MVTapEmits(nil);
  MVCheck(@"performance: its Stop is a button by its name, in the Mac's words, and sends the control that ends the measure, once", stop && [stop.title isEqual:MVWord(@"Stop")] && [sent isEqual:@[@{@"op": @"control", @"name": @"measureStop"}]], sent.description);
  [pane showMeasured:@{@"title": @"Measure stopped",
                       @"detail": @"",
                       @"stopped": @YES}];
  MVAnswerView *hint = pane.head.band;
  // no alarm: the band's quiet mark, an i in a circle where a refusal has a warning sign
  BOOL quiet = hint.tone == MVAnswerNote && !hint.caution;
  BOOL back = MVFindControl(pane, @"measureLaunch").enabled && ((NSView *)[pane valueForKey:@"_progress"]).hiddenOrHasHiddenAncestor;
  MVCheck(@"performance: one stopped lists nothing, says it stopped in no alarm's colour, and gives the measures back", ((MVList *)[pane valueForKey:@"_results"]).rows.count == listed && !hint.hidden && [hint.said isEqual:MVWord(@"Measure stopped")] && quiet && back, hint.said);
  [pane showMeasuring:@"launch 1 of 6"];
  MVCheck(@"performance: and the next measure's Stop can be pressed", stop.enabled && stop == MVFindControl(pane, @"measureStop"), nil);
}

/// The heading a pane's column stands under, by its words.
static NSTextField *headingIn(NSView *view, NSString *words) {
  if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqual:words]) return (NSTextField *)view;
  for (NSView *inside in view.subviews)
    if (headingIn(inside, words)) return headingIn(inside, words);
  return nil;
}

/// Open Dashboard stands on the line of Results, at its end, over the results it shows: at the pane's foot, under its
/// slack, it was a scroll away from them.
static void checkDashboardByResults(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSView * (^opens)(void) = ^NSView * {
    NSView *control = MVFindControl(pane, @"dashboard");
    return control.isHiddenOrHasHiddenAncestor ? nil : control;
  };
  BOOL early = opens() != nil;
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms",
                       @"detail": @"median of 6"}];
  [window layoutIfNeeded];
  NSView *dashboard = opens(), *card = [pane valueForKey:@"_results"];
  NSTextField *heading = headingIn(pane, MVWord(@"Results"));
  NSRect at = [dashboard convertRect:dashboard.bounds toView:nil], words = [heading convertRect:heading.bounds toView:nil], results = [card convertRect:card.bounds toView:nil];
  NSRect page = [pane convertRect:pane.bounds toView:nil];
  BOOL beside = fabs(NSMidY(at) - NSMidY(words)) < 1.5 && NSMinX(at) > NSMaxX(words) && NSMaxX(page) - NSMaxX(at) < 16;
  BOOL over = NSMinY(at) >= NSMaxY(results) && NSMinY(page) + 200 < NSMinY(results);
  NSString *where = [NSString stringWithFormat:@"%@ beside %@ over %@ in %@", NSStringFromRect(at), NSStringFromRect(words), NSStringFromRect(results), NSStringFromRect(page)];
  MVCheck(@"performance: Open Dashboard stands on the line of Results, at its end, over the results and not at the pane's foot", dashboard && heading && beside && over && [((NSButton *)dashboard).title isEqual:MVWord(@"Open Dashboard")], where);
  MVCheck(@"performance: with no result there is no Open Dashboard, which had nothing to open", !early && dashboard, nil);
}

/// What it says of the app in front: SelfTestPerfApp.m's.
void MVCheckPerfApp(void);

void MVCheckPerfPane(void) {
  checkNoteFits();
  checkNoteGrows();
  MVCheckPerfVerdicts();
  MVCheckPerfApp();
  checkSaidJoined();
  checkDisplayRate();
  checkKeptResult();
  checkNewestFirst();
  checkLongIdWhole();
  checkRefusedWhole();
  checkCardFitsRows();
  checkFitEnds();
  checkAgoMovesOn();
  checkCautionKept();
  checkValueSaid();
  checkReadingsAfterMeasure();
  checkMeasuringSaid();
  checkMeasureStopped();
  checkDashboardByResults();
  MVCheckReadings();
}
