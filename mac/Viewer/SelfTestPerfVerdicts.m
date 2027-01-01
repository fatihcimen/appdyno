// The Performance pane's results as the gate and the runs before them judged them: slower, faster, fine, or could not
// decide, each by a symbol and its words as well as a colour.
#import "List.h"
#import "SelfTest.h"
#import "Words.h"

/// A pane with nothing told it yet: its rows are what these checks read, and no window is needed to make them.
static MVPerfPane *untold(void) {
  return [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, 1000) target:NSNull.null];
}

NSString *MVColorParts(NSColor *color) {
  NSColor *plain = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return [NSString stringWithFormat:@"%.2f %.2f %.2f", plain.redComponent, plain.greenComponent, plain.blueComponent];
}

/// A journey the gate judged: slower, fine, or could not decide with why, and Measure Again only while one more go could decide it.
static void checkJourneyVerdicts(void) {
  MVPerfPane *pane = untold();
  NSView *again = [pane valueForKey:@"_againCard"];
  MVRow * (^shown)(void) = ^{
    return ((MVList *)[pane valueForKey:@"_results"]).rows.firstObject;
  };
  MVTestTurkish(YES);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Flow",
                       @"value": @"1840 ms",
                       @"verdict": @"inconclusive",
                       @"again": @YES,
                       @"detail": @"Could not judge: too few samples, median of 5, loaded Mac"}];
  MVTestTurkish(NO);
  MVCheck(@"performance: a journey the gate could not decide says why, whole, in amber", [shown().symbol isEqual:@"questionmark.circle.fill"] && [MVColorParts(shown().tint) isEqual:MVColorParts(MVMarkAmber())] && shown().wraps && [shown().detail isEqual:@"Karar verilemedi: örnek çok az, 5 ölçümün ortancası, Mac yoğun"], shown().detail);
  MVCheck(@"performance: and offers one more go", !again.hidden && MVFindControl(pane, @"measureAgain") != nil, nil);
  double part;
  MVTestTurkish(YES);
  NSArray *at = @[MVSentence(MVMeasuringWords(@"step 2 of 12", &part)), MVSentence(MVMeasuringWords(@"run 2 of 3", &part))];
  MVTestTurkish(NO);
  MVCheck(@"performance: the step of a flow and the run of a baseline that is measured are said in the Mac's language", [at isEqual:@[@"Ölçülüyor: adım 2/12", @"Ölçülüyor: çalıştırma 2/3"]], [at componentsJoinedByString:@"; "]);
  [pane showMeasuring:@"Measuring step 1 of 5"];
  MVCheck(@"performance: which waits while a measure runs", [MVFoundAs(MVFindControl(pane, @"measureAgain"), pane) isEqual:@"waits"], MVFoundAs(MVFindControl(pane, @"measureAgain"), pane));
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Flow",
                       @"value": @"1910 ms",
                       @"verdict": @"inconclusive",
                       @"detail": @"Could not judge: the flow's steps changed since its baseline, median of 5"}];
  MVCheck(@"performance: steps that changed are said, and no go cures them", [shown().detail hasPrefix:@"Could not judge: the flow's steps changed"] && again.hidden, shown().detail);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Flow",
                       @"value": @"2400 ms",
                       @"verdict": @"regression",
                       @"detail": @"Regression found, measured again, median of 5"}];
  MVCheck(@"performance: a journey called slower is red", [shown().symbol isEqual:@"arrow.up.circle.fill"] && [MVColorParts(shown().tint) isEqual:MVColorParts(MVRed())] && again.hidden, MVColorParts(shown().tint));
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Flow",
                       @"value": @"1200 ms",
                       @"verdict": @"pass",
                       @"detail": @"No regression, median of 5"}];
  MVCheck(@"performance: and one with no regression is green", [shown().symbol isEqual:@"checkmark.circle.fill"] && [MVColorParts(shown().tint) isEqual:MVColorParts(MVGreen())], MVColorParts(shown().tint));
}

/// A kept run that came out faster had a bare chart's mark, and one that could not be judged a warning's.
static void checkKeptVerdicts(void) {
  MVPerfPane *pane = untold();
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
  BOOL green = [faster.symbol isEqual:@"arrow.down.circle.fill"] && [MVColorParts(faster.tint) isEqual:MVColorParts(MVGreen())];
  MVRow *undecided = first(@"Could not judge: 3 of 5 samples", @"inconclusive", YES);
  MVCheck(@"performance: a kept run judged faster has a green arrow down, and one that could not be judged a journey's amber question mark", green && [undecided.symbol isEqual:@"questionmark.circle.fill"] && [MVColorParts(undecided.tint) isEqual:MVColorParts(MVMarkAmber())], [NSString stringWithFormat:@"%@, %@", faster.symbol, undecided.symbol]);
}

/// A kept run nothing was called of said its number and when alone: how many samples it is of, and that its Mac was loaded,
/// are read whole under it, in a narrow pane too.
static void checkKeptSays(void) {
  MVPerfPane *pane = untold();
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 1100) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  double now = NSDate.date.timeIntervalSince1970 * 1000;
  pane.frame = NSMakeRect(0, 0, 276, 1000);
  [window.contentView addSubview:pane];
  MVTestTurkish(YES);
  [pane showHistory:@{@"results": @[@{@"ok": @YES,
                                      @"title": @"Cold launch",
                                      @"value": @"404 ms",
                                      @"detail": @"median of 1, loaded Mac, hot device",
                                      @"flagged": @NO,
                                      @"at": @(now - 185000)},
                                    @{@"ok": @YES,
                                      @"title": @"Regression +550 ms",
                                      @"value": @"",
                                      @"detail": @"Cold launch 951 ms, median of 5",
                                      @"verdict": @"regression",
                                      @"flagged": @YES,
                                      @"at": @(now - 3605000)}],
                      @"app": @"appdyno fixture"}];
  NSArray<MVRow *> *rows = ((MVList *)[pane valueForKey:@"_results"]).rows;
  MVTestTurkish(NO);
  MVPump(0.2);
  [window layoutIfNeeded];
  NSString *said = [[rows valueForKey:@"detail"] componentsJoinedByString:@" | "];
  MVCheck(@"performance: a kept run says how many samples it is of and what stood behind it, whole", rows.count == 2 && rows[0].wraps && [rows[0].detail isEqual:@"1 ölçümün ortancası, Mac yoğun, cihaz sıcak · 3 dakika önce"] && [rows[1].detail isEqual:@"Cold launch 951 ms, 5 ölçümün ortancası · 1 saat önce"], said);
}

void MVCheckPerfVerdicts(void) {
  checkJourneyVerdicts();
  checkKeptSays();
  checkKeptVerdicts();
}
