// The Performance pane as a phone's window showed it, in a pane as tall as an Inspector in the hub.
#import "List.h"
#import "PaneHead.h"
#import "SelfTest.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"
#import <objc/runtime.h>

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
  NSTextField *title = [[[pane valueForKey:@"_trends"] firstObject] valueForKey:@"title"];
  [pane show:@{@"sample": @{@"at": @3, @"fps": @20, @"absent": @{@"fps": @"the display, not the app: a mirror alone keeps it near 20"}}}];
  MVCheck(@"performance: an iPhone's display rate is called no app's", [title.stringValue isEqual:@"Frame rate"], title.stringValue);
}

/// The fixture opened 4 s before read Steady at 19 fps for 231 s, the home screen's time before it.
static void checkHeldByApp(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSTextField *sentence = [pane valueForKey:@"_sentence"];
  [pane show:@{@"sample": @{@"at": @4, @"fps": @19, @"app": @"com.apple.springboard"}}];
  [pane setValue:@(MVNowMs() - 231000) forKey:@"_heldSince"];
  [pane show:@{@"sample": @{@"at": @5, @"fps": @19, @"app": @"dev.appdyno.fixture"}}];
  MVCheck(@"performance: an app just come to the front has held its rate for no time yet", [sentence.stringValue isEqual:@"Moving at 19 fps"], sentence.stringValue);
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
                      @"title": @"Journey",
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
    CGFloat rows = NSMaxY([table rectOfRow:table.numberOfRows - 1]) + NSMinY([table rectOfRow:0]) + 4, card = NSHeight(((NSView *)[pane valueForKey:@"_resultsCard"]).frame);
    if (table.numberOfRows != 6 || fabs(card - rows) > 1) [off addObject:[NSString stringWithFormat:@"%@: %ld rows, %.0f tall, in a card %.0f tall", stood.boolValue ? @"listed in a pane laid out" : @"listed before", (long)table.numberOfRows, rows, card]];
  }
  MVCheck(@"performance: the results' card is as tall as its rows, whose lines wrap, listed before the pane stood and after", !off.count, [off componentsJoinedByString:@"; "]);
}

/// A list's heights told while it tells them: a fit asks the rows' heights, and where a row it asked was guessed again, as
/// one whose measured height was let go, it measured that row and told its heights anew inside the fit, which asked
/// again, until the stack ran out and the app ended (seen once, as the self test ran beside the unit tests).
static void checkFitEnds(void) {
  NSMutableArray<NSDictionary *> *kept = [NSMutableArray array];
  for (NSUInteger i = 0; i < 6; i++)
    [kept addObject:@{@"ok": @YES,
                      @"title": @"Journey",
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

/// A colour as its sRGB parts: a tint is a dynamic colour, equal to another only by what it draws.
static NSString *partsOf(NSColor *color) {
  NSColor *plain = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return [NSString stringWithFormat:@"%.2f %.2f %.2f", plain.redComponent, plain.greenComponent, plain.blueComponent];
}

/// A journey the gate judged: slower, fine, or could not decide with why, and Measure Again only while one more go could decide it.
static void checkJourneyVerdicts(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSView *again = [pane valueForKey:@"_againCard"];
  MVRow * (^shown)(void) = ^{
    return ((MVList *)[pane valueForKey:@"_results"]).rows.firstObject;
  };
  MVTestTurkish(YES);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Journey",
                       @"value": @"1840 ms",
                       @"verdict": @"inconclusive",
                       @"again": @YES,
                       @"detail": @"Could not judge: too few samples, median of 5, loaded Mac"}];
  MVTestTurkish(NO);
  MVCheck(@"performance: a journey the gate could not decide says why, whole, in orange", [shown().symbol isEqual:@"questionmark.circle.fill"] && [partsOf(shown().tint) isEqual:partsOf(MVOrange())] && shown().wraps && [shown().detail isEqual:@"Karar verilemedi: örnek çok az, 5 ölçümün ortancası, Mac yoğun"], shown().detail);
  MVCheck(@"performance: and offers one more go", !again.hidden && MVFindControl(pane, @"measureAgain") != nil, nil);
  [pane showMeasuring:@"Measuring journey 1 of 5"];
  MVCheck(@"performance: which waits while a measure runs", !MVFindControl(pane, @"measureAgain").enabled, nil);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Journey",
                       @"value": @"1910 ms",
                       @"verdict": @"inconclusive",
                       @"detail": @"Could not judge: the flow's steps changed since its baseline, median of 5"}];
  MVCheck(@"performance: steps that changed are said, and no go cures them", [shown().detail hasPrefix:@"Could not judge: the flow's steps changed"] && again.hidden, shown().detail);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Journey",
                       @"value": @"2400 ms",
                       @"verdict": @"regression",
                       @"detail": @"Regression found, measured again, median of 5"}];
  MVCheck(@"performance: a journey called slower is red", [shown().symbol isEqual:@"arrow.up.circle.fill"] && [partsOf(shown().tint) isEqual:partsOf(MVRed())] && again.hidden, partsOf(shown().tint));
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Journey",
                       @"value": @"1200 ms",
                       @"verdict": @"pass",
                       @"detail": @"No regression, median of 5"}];
  MVCheck(@"performance: and one with no regression is green", [shown().symbol isEqual:@"checkmark.circle.fill"] && [partsOf(shown().tint) isEqual:partsOf(MVGreen())], partsOf(shown().tint));
}

/// A kept run that came out faster had a bare chart's mark, and one that could not be judged a warning's.
static void checkKeptVerdicts(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  MVRow * (^first)(NSString *, NSString *, BOOL) = ^MVRow *(NSString *title, NSString *verdict, BOOL flagged) {
    [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                        @"title": title,
                                        @"value": @"",
                                        @"detail": @"Cold launch 400 ms",
                                        @"verdict": verdict,
                                        @"flagged": @(flagged),
                                        @"at": @(MVNowMs())}],
                        @"app": @"appdyno fixture"}];
    return ((MVList *)[pane valueForKey:@"_results"]).rows.firstObject;
  };
  MVRow *faster = first(@"Improvement -40 ms", @"improvement", NO);
  BOOL green = [faster.symbol isEqual:@"arrow.down.circle.fill"] && [partsOf(faster.tint) isEqual:partsOf(MVGreen())];
  MVRow *undecided = first(@"Could not judge: 3 of 5 samples", @"inconclusive", YES);
  MVCheck(@"performance: a kept run judged faster has a green arrow down, and one that could not be judged a journey's orange question mark", green && [undecided.symbol isEqual:@"questionmark.circle.fill"] && [partsOf(undecided.tint) isEqual:partsOf(MVOrange())], [NSString stringWithFormat:@"%@, %@", faster.symbol, undecided.symbol]);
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
  MVPump(2.2);
  // the pane's own clock, as it fires while it shows; none is no row said again
  Ivar ago = class_getInstanceVariable(MVPerfPane.class, "_ago");
  [(NSTimer *)(ago ? object_getIvar(pane, ago) : nil) fire];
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
/// pane waited for the first readings. Readings with no rate of the app's own put the picture's in its place.
static void checkReadingsAfterMeasure(void) {
  NSWindow *window;
  MVPerfPane *pane = tallPane(&window);
  NSTextField *sentence = [pane valueForKey:@"_sentence"];
  [pane setPictureRate:60];
  [pane showMeasuring:@"launch 6 of 6"];
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"5249 ms"}];
  NSString *between = sentence.stringValue;
  [pane show:@{@"sample": @{@"at": @1, @"app": @"dev.app", @"memoryMb": @104, @"cpuPercent": @2, @"absent": @{@"fps": @"dev.app runs without the frame probe"}}}];
  MVCheck(@"performance: after a measure, the first readings that come say the rate in place of waiting for them, though the app counts no frames of its own", [between isEqual:@"Waiting for the first readings"] && [sentence.stringValue isEqual:@"Moving at 60 fps"] && [[pane shownFor:@"memoryMb"] isEqual:@"104 MB"], [NSString stringWithFormat:@"%@ then %@, memory %@", between, sentence.stringValue, [pane shownFor:@"memoryMb"]]);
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
  NSUInteger listed = [[pane valueForKey:@"_kept"] count];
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
  MVCheck(@"performance: one stopped lists nothing, says it stopped in no alarm's colour, and gives the measures back", [[pane valueForKey:@"_kept"] count] == listed && !hint.hidden && [hint.said isEqual:MVWord(@"Measure stopped")] && quiet && back, hint.said);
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
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Cold launch",
                       @"value": @"412 ms",
                       @"detail": @"median of 6"}];
  [window layoutIfNeeded];
  NSView *dashboard = MVFindControl(pane, @"dashboard"), *card = [pane valueForKey:@"_resultsCard"];
  NSTextField *heading = headingIn(pane, MVWord(@"Results"));
  NSRect at = [dashboard convertRect:dashboard.bounds toView:nil], words = [heading convertRect:heading.bounds toView:nil], results = [card convertRect:card.bounds toView:nil];
  NSRect page = [pane convertRect:pane.bounds toView:nil];
  BOOL beside = fabs(NSMidY(at) - NSMidY(words)) < 1.5 && NSMinX(at) > NSMaxX(words) && NSMaxX(page) - NSMaxX(at) < 16;
  BOOL over = NSMinY(at) >= NSMaxY(results) && NSMinY(page) + 200 < NSMinY(results);
  NSString *where = [NSString stringWithFormat:@"%@ beside %@ over %@ in %@", NSStringFromRect(at), NSStringFromRect(words), NSStringFromRect(results), NSStringFromRect(page)];
  MVCheck(@"performance: Open Dashboard stands on the line of Results, at its end, over the results and not at the pane's foot", dashboard && heading && beside && over && [((NSButton *)dashboard).title isEqual:MVWord(@"Open Dashboard")], where);
}

void MVCheckPerfPane(void) {
  checkJourneyVerdicts();
  checkKeptVerdicts();
  checkSaidJoined();
  checkDisplayRate();
  checkHeldByApp();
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
