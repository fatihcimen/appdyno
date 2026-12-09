// The Performance pane's live readings as a person reads them: whose they are, a chart with a scale, how each stands in
// words, its last minute, why one is not read in a person's words, and the pane whole in a short Inspector.
#import "List.h"
#import "Readings.h"
#import "SelfTest.h"
#import "Words.h"

static MVPerfPane *paneIn(NSWindow **window, double tall) {
  MVPerfPane *pane = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 276, tall) target:NSNull.null];
  *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 276, tall) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  (*window).releasedWhenClosed = NO;
  (*window).contentView = pane;
  [*window display];
  return pane;
}

static MVTrend *trendOf(MVPerfPane *pane, NSString *field) {
  for (MVTrend *trend in [pane valueForKey:@"_trends"])
    if ([trend.field isEqual:field]) return trend;
  return nil;
}

/// How far down its chart a line's highest point stands, as a share of its height: 0 at its top.
static double highestAt(MVSpark *line) {
  NSBitmapImageRep *picture = [line bitmapImageRepForCachingDisplayInRect:line.bounds];
  [line cacheDisplayInRect:line.bounds toBitmapImageRep:picture];
  for (NSInteger y = 0; y < picture.pixelsHigh; y++)
    for (NSInteger x = 0; x < picture.pixelsWide; x++)
      if ([picture colorAtX:x y:y].alphaComponent > 0.5) return (double)y / picture.pixelsHigh;
  return 1;
}

static NSDictionary *sample(NSString *app, NSDictionary *values) {
  NSMutableDictionary *sample = [@{@"at": @(MVNowMs()),
                                   @"app": app} mutableCopy];
  [sample addEntriesFromDictionary:values];
  return @{@"sample": sample};
}

/// A reading of 2 % drew the CPU chart full, as did a flat 64 MB its memory: a chart had no scale.
static void checkScale(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window, 1000);
  for (int i = 0; i < 5; i++) [pane show:sample(@"dev.app", @{@"cpuPercent": @(i % 2 ? 2 : 1),
                                                              @"memoryMb": @64})];
  [window display];
  double cpu = highestAt(trendOf(pane, @"cpuPercent").line), memory = highestAt(trendOf(pane, @"memoryMb").line);
  MVCheck(@"performance: 2 % of a core draws low on the CPU chart, and a flat memory line under its top", cpu > 0.8 && memory > 0.1 && memory < 0.4, [NSString stringWithFormat:@"CPU's highest point %.2f down, memory's %.2f", cpu, memory]);
}

/// The home screen's 252 MB and 2 % stood in the cards as the app's, its line run on from the app's 64 MB.
static void checkWhose(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window, 1000);
  [pane showHistory:@{@"results": @[],
                      @"app": @"appdyno fixture"}];
  for (int i = 0; i < 3; i++) [pane show:sample(@"dev.appdyno.fixture", @{@"cpuPercent": @3,
                                                                          @"memoryMb": @64,
                                                                          @"fps": @60})];
  [pane showHistory:@{@"results": @[],
                      @"notYours": @"com.apple.springboard"}];
  [pane show:sample(@"com.apple.springboard", @{@"cpuPercent": @2,
                                                @"memoryMb": @252,
                                                @"fps": @60})];
  NSTextField *sentence = [pane valueForKey:@"_sentence"];
  MVTrend *frames = trendOf(pane, @"fps");
  MVCheck(@"performance: the home screen's numbers are no app's of the person's, and the pane says what to open", [sentence.stringValue isEqual:@"No app of yours is in front"] && [[pane shownFor:@"memoryMb"] isEqual:@"–"] && [[pane shownFor:@"cpuPercent"] isEqual:@"–"] && !frames.reason.hidden && [frames.why.stringValue hasPrefix:@"Open one of your apps"], [NSString stringWithFormat:@"%@ / %@ / %@", sentence.stringValue, [pane shownFor:@"memoryMb"], frames.why.stringValue]);
  [pane showHistory:@{@"results": @[],
                      @"app": @"appdyno fixture"}];
  [pane show:sample(@"dev.appdyno.fixture", @{@"cpuPercent": @3,
                                              @"memoryMb": @64,
                                              @"fps": @60})];
  MVTrend *memory = trendOf(pane, @"memoryMb");
  MVCheck(@"performance: an app back in front starts its lines again: one line is one app's", memory.seen.count == 1 && [[pane shownFor:@"memoryMb"] isEqual:@"64 MB"], [NSString stringWithFormat:@"%lu readings, %@", (unsigned long)memory.seen.count, [pane shownFor:@"memoryMb"]]);
}

/// The cards had no word of whether a reading was good, nor of its minute, nor of what a reading is.
static void checkJudged(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window, 1000);
  [pane show:sample(@"dev.app", @{@"cpuPercent": @95,
                                  @"fps": @60,
                                  @"framesDrawn": @60,
                                  @"jankyFrames": @0})];
  [pane show:sample(@"dev.app", @{@"cpuPercent": @85,
                                  @"fps": @58,
                                  @"framesDrawn": @58,
                                  @"jankyFrames": @0})];
  MVTrend *cpu = trendOf(pane, @"cpuPercent"), *frames = trendOf(pane, @"fps");
  NSString *said = [NSString stringWithFormat:@"%@ %@ / %@ %@", cpu.state.stringValue, cpu.minute.stringValue, frames.state.stringValue, frames.minute.stringValue];
  MVCheck(@"performance: a card says how its reading stands, and its minute's low, high and average", !cpu.judged.hidden && [cpu.state.stringValue isEqual:@"Watch"] && [cpu.minute.stringValue isEqual:[NSString stringWithFormat:@"Last minute: 85–95, average %@", MVReadingWords(90, @"%")]] && [frames.state.stringValue isEqual:@"Good"] && [frames.minute.stringValue isEqual:@"Last minute: 58–60, average 59 fps"], said);
  // a still second draws no frame: the average is of the seconds that moved, and says so
  for (NSNumber *fps in @[@0, @0, @20]) [pane show:sample(@"dev.app", @{@"fps": fps,
                                                                        @"framesDrawn": fps,
                                                                        @"jankyFrames": @0})];
  MVCheck(@"performance: the frame rate's average leaves out the still seconds, and says so", [frames.minute.stringValue isEqual:@"Last minute: 0–60, average 46 fps while something moved"], frames.minute.stringValue);
  BOOL told = YES;
  for (MVTrend *trend in [pane valueForKey:@"_trends"]) told = told && trend.view.toolTip.length > 40;
  NSButton *dashboard = MVFindControl(pane, @"dashboard");
  MVCheck(@"performance: each card says what its reading is, and the dashboard what it opens", told && dashboard.toolTip.length, dashboard.toolTip);
  MVTestTurkish(YES);
  [pane show:sample(@"dev.app", @{@"cpuPercent": @95,
                                  @"absent": @{@"fps": @"dev.app runs without the frame probe"}})];
  MVTestTurkish(NO);
  MVCheck(@"performance: a reading not read says why in a person's words, in Turkish too", [frames.why.stringValue hasPrefix:@"Kare hızı, uygulamayı karelerini saymak için"] && [cpu.state.stringValue isEqual:@"Zayıf"], [NSString stringWithFormat:@"%@ / %@", frames.why.stringValue, cpu.state.stringValue]);
}

/// In an Inspector of a short window the results' card was cut to half a row; and a refusal was said three times.
static void checkShortPane(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window, 520);
  for (int i = 0; i < 3; i++) [pane show:sample(@"dev.app", @{@"cpuPercent": @3,
                                                              @"memoryMb": @64,
                                                              @"fps": @60,
                                                              @"framesDrawn": @60,
                                                              @"jankyFrames": @0})];
  [pane showMeasured:@{@"ok": @NO,
                       @"title": @"Not measured",
                       @"detail": @"Nothing that can be measured is in front",
                       @"hint": @"open an app of yours first"}];
  NSTextField *note = [pane valueForKey:@"_app"];
  MVCheck(@"performance: what to do after a refusal is said once, not again under the measures", note.hidden, note.stringValue);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Frame rate",
                       @"value": @"61 fps",
                       @"detail": @"median of 5"}];
  MVTestTurkish(YES);
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Frame rate",
                       @"value": @"61 fps"}];
  MVTestTurkish(NO);
  [window display];
  NSView *card = [pane valueForKey:@"_resultsCard"];
  MVList *list = [pane valueForKey:@"_results"];
  NSTableView *rows = list.documentView;
  NSRect last = [rows rectOfRow:rows.numberOfRows - 1];
  MVCheck(@"performance: in a short Inspector the pane scrolls, and its results stand whole", NSHeight(card.frame) >= NSMaxY(last) && NSContainsRect(list.documentVisibleRect, last) && NSHeight(card.superview.superview.frame) > 520, [NSString stringWithFormat:@"card %@, last row %@", NSStringFromRect(card.frame), NSStringFromRect(last)]);
  MVCheck(@"performance: a result's name is said in Turkish, its value as it came", [pane.lastResult isEqual:@"Kare hızı  61 fps"], pane.lastResult);
  [window close];
}

/// A window's own Performance cards in a short window: half fell off its foot, and stood on glass over the picture.
static void checkShortHud(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, MVHudWidth, 300) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVHud *hud = [[MVHud alloc] initWithFrame:NSMakeRect(0, 0, MVHudWidth, 300)];
  window.contentView = hud;
  hud.hidden = NO;
  [window layoutIfNeeded];
  [window display];
  NSScrollView *scroll = nil;
  for (NSView *part in hud.subviews)
    if ([part isKindOfClass:NSScrollView.class]) scroll = (NSScrollView *)part;
  NSView *card = [[[hud valueForKey:@"_cards"] firstObject] valueForKey:@"pane"];
  BOOL scrolls = scroll && NSHeight(scroll.documentView.frame) > NSHeight(scroll.frame) && NSContainsRect(hud.bounds, scroll.frame);
  MVCheck(@"hud: in a short window its cards scroll inside it, and each stands on a solid ground", scrolls && card.layer.backgroundColor && CGColorGetAlpha(card.layer.backgroundColor) == 1, [NSString stringWithFormat:@"%@ of %@", NSStringFromRect(scroll.documentView.frame), NSStringFromRect(scroll.frame)]);
  [window close];
}

void MVCheckReadings(void) {
  checkShortHud();
  checkScale();
  checkWhose();
  checkJudged();
  checkShortPane();
}
