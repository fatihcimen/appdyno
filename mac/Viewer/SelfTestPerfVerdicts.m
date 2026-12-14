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
                       @"title": @"Journey",
                       @"value": @"1840 ms",
                       @"verdict": @"inconclusive",
                       @"again": @YES,
                       @"detail": @"Could not judge: too few samples, median of 5, loaded Mac"}];
  MVTestTurkish(NO);
  MVCheck(@"performance: a journey the gate could not decide says why, whole, in orange", [shown().symbol isEqual:@"questionmark.circle.fill"] && [MVColorParts(shown().tint) isEqual:MVColorParts(MVOrange())] && shown().wraps && [shown().detail isEqual:@"Karar verilemedi: örnek çok az, 5 ölçümün ortancası, Mac yoğun"], shown().detail);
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
  MVCheck(@"performance: a journey called slower is red", [shown().symbol isEqual:@"arrow.up.circle.fill"] && [MVColorParts(shown().tint) isEqual:MVColorParts(MVRed())] && again.hidden, MVColorParts(shown().tint));
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Journey",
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
  MVCheck(@"performance: a kept run judged faster has a green arrow down, and one that could not be judged a journey's orange question mark", green && [undecided.symbol isEqual:@"questionmark.circle.fill"] && [MVColorParts(undecided.tint) isEqual:MVColorParts(MVOrange())], [NSString stringWithFormat:@"%@, %@", faster.symbol, undecided.symbol]);
}

void MVCheckPerfVerdicts(void) {
  checkJourneyVerdicts();
  checkKeptVerdicts();
}
