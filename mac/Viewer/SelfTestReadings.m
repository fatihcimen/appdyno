// The Performance pane's live readings as a person reads them: whose they are, a chart with a scale, how each stands in
// words, its last minute, why one is not read in a person's words, and the pane whole in a short Inspector.
#import "List.h"
#import "Passes.h"
#import "Poke.h"
#import "Readings.h"
#import "SelfTest.h"
#import "SelfTestSweepRules.h"
#import "Window.h"
#import "WindowParts.h"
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

/// A device tells what it likes: an average of readings past the size of the system's decimals threw.
static void checkPastSize(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window, 1000);
  NSString *threw = nil;
  @try {
    for (int i = 0; i < 3; i++) [pane show:sample(@"dev.app", @{@"memoryMb": @1e200})];
  } @catch (NSException *problem) {
    threw = problem.name;
  }
  MVTrend *memory = trendOf(pane, @"memoryMb");
  MVCheck(@"performance: a reading past any size has its minute summed up as another's, and stops nothing", !threw && memory.minute.stringValue.length > 0 && !memory.judged.hidden, threw);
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
  NSView *away = [pane valueForKey:@"_away"];
  MVCheck(@"performance: the home screen's numbers are no app's of the person's, and the pane says what to open", [sentence.stringValue isEqual:@"No app of yours is in front"] && [[pane shownFor:@"memoryMb"] isEqual:@"–"] && [[pane shownFor:@"cpuPercent"] isEqual:@"–"] && !away.hidden && trendOf(pane, @"fps").view.hidden, [NSString stringWithFormat:@"%@ / %@, the card %@", sentence.stringValue, [pane shownFor:@"memoryMb"], away.hidden ? @"hidden" : @"shown"]);
  [pane showHistory:@{@"results": @[],
                      @"app": @"appdyno fixture"}];
  [pane show:sample(@"dev.appdyno.fixture", @{@"cpuPercent": @3,
                                              @"memoryMb": @64,
                                              @"fps": @60})];
  MVTrend *memory = trendOf(pane, @"memoryMb");
  MVCheck(@"performance: an app back in front starts its lines again: one line is one app's", [[memory valueForKey:@"_seen"] count] == 1 && [[pane shownFor:@"memoryMb"] isEqual:@"64 MB"] && away.hidden && !memory.view.hidden, [NSString stringWithFormat:@"%lu readings, %@", (unsigned long)[[memory valueForKey:@"_seen"] count], [pane shownFor:@"memoryMb"]]);
}

/// What a source sends while no app is in front, or while it cannot read a device at all: each measure absent, for one reason.
static NSDictionary *absent(NSString *why) {
  return @{@"sample": @{@"at": @(MVNowMs()),
                        @"absent": @{@"fps": why, @"cpuPercent": why, @"memoryMb": why}}};
}

/// With no app in front each reading's card said a dash and the same words; a reading not given and given no reason
/// stood as a bare dash; and a figure moved sideways as its digits changed each second.
static void checkNone(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window, 1000);
  NSView *away = [pane valueForKey:@"_away"];
  [pane show:absent(@"waiting for the app in front")];
  BOOL hidden = YES;
  for (MVTrend *trend in [pane valueForKey:@"_trends"]) hidden = hidden && trend.view.hidden;
  NSButton *apps = MVFindControl(away, @"pane:Apps"), *install = MVFindControl(away, @"install");
  MVCheck(@"performance: with no app in front one empty state says what to open, with Open Apps and Install App…, where three cards said a dash", hidden && !away.hidden && [apps.title isEqual:@"Open Apps"] && [install.title isEqual:@"Install App…"], [NSString stringWithFormat:@"cards %@, the one %@", hidden ? @"hidden" : @"shown", away.hidden ? @"hidden" : @"shown"]);
  // an iPhone this build cannot read names no app either: that is no empty state, and each card says why
  [pane show:absent(@"this build holds no way to read an iPhone so")];
  MVTrend *frames = trendOf(pane, @"fps"), *memory = trendOf(pane, @"memoryMb");
  MVCheck(@"performance: a device that cannot be read says why on each card, not that no app is in front", away.hidden && !frames.view.hidden && [frames.why.stringValue hasPrefix:@"This build holds no way"], frames.why.stringValue);
  [pane show:sample(@"dev.app", @{@"cpuPercent": @3})];
  MVCheck(@"performance: a reading not given and given no reason is a dash that says it was not measured, never 0", [memory.now.stringValue isEqual:@"–"] && memory.reason.hidden && [memory.now.toolTip isEqual:@"Not measured"] && memory.line.hidden, [NSString stringWithFormat:@"%@, %@", memory.now.stringValue, memory.now.toolTip]);
  CGFloat (^wide)(NSString *, NSFont *) = ^CGFloat(NSString *digit, NSFont *font) {
    return [digit sizeWithAttributes:@{NSFontAttributeName: font}].width;
  };
  NSFont *figure = trendOf(pane, @"cpuPercent").now.font, *minute = frames.minute.font;
  MVCheck(@"performance: a reading's digits, and its minute's, are each as wide as another, so a figure that changes each second stays put", wide(@"1", figure) == wide(@"8", figure) && wide(@"1", minute) == wide(@"8", minute) && figure.pointSize == 20, [NSString stringWithFormat:@"1 %.2f and 8 %.2f, its minute's 1 %.2f and 8 %.2f", wide(@"1", figure), wide(@"8", figure), wide(@"1", minute), wide(@"8", minute)]);
  [window close];
}

static MVWindow *perfWindow(NSString *title) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": title,
                      @"look": @{@"controls": @[@"home"]}}];
  [window showPane:MVPanePerf];
  return window;
}

/// The home screen in front: its id is none of the person's apps.
static void homeInFront(MVPerfPane *pane) {
  [pane showHistory:@{@"results": @[],
                      @"notYours": @"com.apple.springboard"}];
  [pane show:sample(@"com.apple.springboard", @{@"cpuPercent": @2,
                                                @"memoryMb": @252})];
}

/// What the card offers does what View › Inspector's item does, by a person's click.
static void checkNoneOpensApps(void) {
  MVWindow *window = perfWindow(@"no app");
  MVPerfPane *pane = window.inspector.perf;
  homeInFront(pane);
  NSView *apps = MVFindControl(pane, @"pane:Apps");
  MVPumpUntil(1, ^BOOL {
    return apps.window != nil;
  });
  MVClickControl(window.nsWindow, apps, @"pane:Apps");
  MVPumpUntil(1, ^BOOL {
    return window.inspector.chosen == MVPaneApps;
  });
  MVCheck(@"performance: a real click on Open Apps shows the Apps pane, where an app is opened", window.inspector.chosen == MVPaneApps, [NSString stringWithFormat:@"pane %ld", (long)window.inspector.chosen]);
  [window.nsWindow orderOut:nil];
}

void MVSweepNumbers(MVWindow *window) {
  [window toggleHud];
  MVSweepLook(window.nsWindow, @"window: the numbers beside it");
  // read a while: each way a reading stands, and one the device cannot give
  for (int at = 0; at < 24; at++) {
    NSDictionary *read = @{@"at": @(at * 1000),
                           @"app": @"dev.appdyno.fixture",
                           @"fps": @(at % 7 ? 60 : 41),
                           @"framesDrawn": @60,
                           @"jankyFrames": @(at % 7 ? 1 : 9),
                           @"frozenFrames": @0,
                           @"cpuPercent": @(48 + at),
                           @"memoryMb": @(198 + at / 2.0),
                           @"absent": @{@"networkInKbps": @"Too slow to read each second here"}};
    [window showPerf:@{@"sample": read,
                       @"noise": @[@"mirrored"]}];
  }
  MVSweepLook(window.nsWindow, @"window: the numbers beside it, read");
  [window toggleHud];
}

void MVSweepPerf(MVWindow *window) {
  [window showPane:MVPanePerf];
  homeInFront(window.inspector.perf);
  MVSweepLook(window.nsWindow, @"window: performance, no app of yours in front");
  // an app of the person's in front, read a few seconds, its frames not counted until Measure Scroll restarts it
  MVPerfPane *pane = window.inspector.perf;
  for (NSNumber *cpu in @[@12, @14, @13]) [pane show:sample(@"dev.appdyno.fixture", @{@"cpuPercent": cpu,
                                                                                      @"memoryMb": @64,
                                                                                      @"absent": @{@"fps": @"dev.appdyno.fixture runs without the frame probe"}})];
  MVSweepLook(window.nsWindow, @"window: performance, an app's frames not yet counted");
}

void MVCheckPerfSpeed(void) {
  // the measurement and a fifth, rounded up
  const double stoodMs = 31, partMs = 11, resultsMs = 14, secondMs = 8;
  MVWindow *window = perfWindow(@"performance speed");
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  // the pane chosen, and then what the parent tells it, each in passes of its own as a person gets them
  __block MVPerfPane *pane = nil;
  double stood = MVShownMs(window.nsWindow, ^{
    pane = window.inspector.perf;
  });
  // what it shows only at times comes before the first second's readings, a part a pass
  double part = MVLongestPassMs(NULL, ^{ MVPumpUntil(5, ^BOOL { return !MVPassesDue(); }); }, ^{ MVPump(0.02); });
  NSMutableArray<NSDictionary *> *results = [NSMutableArray array];
  for (int i = 0; i < 30; i++) [results addObject:@{@"ok": @YES,
                                                    @"title": i % 3 ? @"Cold launch" : @"Improvement -12 ms",
                                                    @"value": i % 3 ? @"412 ms" : @"",
                                                    @"detail": i % 3 ? @"" : @"Cold launch 400 ms",
                                                    @"verdict": i % 3 ? @"regression" : @"improvement",
                                                    @"at": @(MVNowMs() - i * 60000),
                                                    @"flagged": @NO}];
  double listed = MVShownMs(window.nsWindow, ^{
    [pane showHistory:@{@"results": results,
                        @"app": @"appdyno fixture"}];
  });
  // a second's readings as an app and the home screen take turns in front: the cards and the one card in turn
  double second = 0;
  for (int i = 0; i < 10; i++)
    second = MAX(second, MVShownMs(window.nsWindow, ^{
                   if (i % 2) homeInFront(pane);
                   else [pane show:sample(@"dev.appdyno.fixture", @{@"cpuPercent": @3,
                                                                    @"memoryMb": @64,
                                                                    @"fps": @60})];
                 }));
  MVJudgeTime(@"speed: the Performance pane stands the first time", stood < stoodMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", stood, stoodMs]);
  MVJudgeTime(@"speed: a part the Performance pane shows only at times is made ahead, in a pass of its own", part < partMs, [NSString stringWithFormat:@"%.1f ms, the longest of its passes (budget %.0f ms)", part, partMs]);
  MVJudgeTime(@"speed: the Performance pane lists 30 kept results", listed < resultsMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms)", listed, resultsMs]);
  MVJudgeTime(@"speed: a second's readings drawn, with an app and the home screen in front by turns", second < secondMs, [NSString stringWithFormat:@"%.1f ms, the slowest of 10 (budget %.0f ms)", second, secondMs]);
  [window.nsWindow orderOut:nil];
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
  for (NSNumber *mb in @[@56.98, @57.02]) [pane show:sample(@"dev.app", @{@"memoryMb": mb})];
  MVTrend *memory = trendOf(pane, @"memoryMb");
  MVCheck(@"performance: a minute that did not move is one number, not a range from it to itself", [memory.minute.stringValue isEqual:@"Last minute: steady at 57 MB"], memory.minute.stringValue);
  // a still second draws no frame: the average is of the seconds that moved, and says so
  for (NSNumber *fps in @[@0, @0, @20]) [pane show:sample(@"dev.app", @{@"fps": fps,
                                                                        @"framesDrawn": fps,
                                                                        @"jankyFrames": @0})];
  MVCheck(@"performance: the frame rate's average leaves out the still seconds, and says so", [frames.minute.stringValue isEqual:@"Last minute: 0–60, average 46 fps while something moved"], frames.minute.stringValue);
  BOOL told = YES;
  for (MVTrend *trend in [pane valueForKey:@"_trends"]) told = told && trend.view.toolTip.length > 40;
  NSButton *dashboard = MVFindControl(pane, @"dashboard");
  MVCheck(@"performance: each card says what its reading is, and the dashboard what it opens", told && dashboard.toolTip.length, dashboard.toolTip);
  // the last of the measures is made once the pane stands
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  NSMutableArray<NSString *> *tiled = [NSMutableArray array];
  for (NSString *measure in @[@"measureLaunch", @"measureScroll", @"journey", @"measureAgain"]) {
    NSView *row = MVFindControl(pane, measure);
    if (![measure isEqual:@"journey"]) row = row.superview;
    if (![NSStringFromClass([[row.subviews.firstObject subviews].firstObject class]) isEqual:@"MVInk"]) [tiled addObject:measure];
  }
  MVCheck(@"performance: a measure has a plain symbol before its name, and no coloured tile", !tiled.count, [tiled componentsJoinedByString:@", "]);
  MVTestTurkish(YES);
  [pane show:sample(@"dev.app", @{@"cpuPercent": @95,
                                  @"absent": @{@"fps": @"too slow to read each second here"}})];
  MVTestTurkish(NO);
  MVCheck(@"performance: a reading not read says why in a person's words, in Turkish too", [frames.why.stringValue hasPrefix:@"Bu cihaz onu her saniye okuyamayacak"] && [cpu.state.stringValue isEqual:@"Zayıf"], [NSString stringWithFormat:@"%@ / %@", frames.why.stringValue, cpu.state.stringValue]);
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
  NSView *card = [pane valueForKey:@"_results"];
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
  // each with a reading: one with none is a low row
  [hud show:@{@"sample": @{@"at": @1, @"fps": @58, @"framesDrawn": @58, @"jankyFrames": @1, @"frozenFrames": @0, @"cpuPercent": @72, @"memoryMb": @212, @"networkInKbps": @48}}];
  [window layoutIfNeeded];
  [window display];
  NSScrollView *scroll = nil;
  for (NSView *part in hud.subviews)
    if ([part isKindOfClass:NSScrollView.class]) scroll = (NSScrollView *)part;
  NSView *card = [[[hud valueForKey:@"_cards"] firstObject] valueForKey:@"view"];
  BOOL scrolls = scroll && NSHeight(scroll.documentView.frame) > NSHeight(scroll.frame) && NSContainsRect(hud.bounds, scroll.frame);
  MVCheck(@"hud: in a short window its cards scroll inside it, and each stands on a solid ground", scrolls && card.layer.backgroundColor && CGColorGetAlpha(card.layer.backgroundColor) == 1, [NSString stringWithFormat:@"%@ of %@", NSStringFromRect(scroll.documentView.frame), NSStringFromRect(scroll.frame)]);
  [window close];
}

/// Scroll bars that always show, as with a mouse, stood on the cards' own room: a figure lost its last letters.
static void checkHudBars(void) {
  CGFloat wide = MVHudWide(NSScrollerStyleLegacy);
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, wide, 300) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVHud *hud = [[MVHud alloc] initWithFrame:NSMakeRect(0, 0, wide, 300)];
  window.contentView = hud;
  hud.hidden = NO;
  for (NSView *part in hud.subviews)
    if ([part isKindOfClass:NSScrollView.class]) ((NSScrollView *)part).scrollerStyle = NSScrollerStyleLegacy;
  [hud show:@{@"sample": @{@"at": @1, @"fps": @60, @"framesDrawn": @60, @"jankyFrames": @0, @"frozenFrames": @0, @"cpuPercent": @72, @"memoryMb": @210, @"networkInKbps": @48}}];
  [window layoutIfNeeded];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (MVTrend *card in [hud valueForKey:@"_cards"])
    for (NSTextField *words in @[card.title, card.now])
      if (NSWidth(words.frame) < words.intrinsicContentSize.width - 1) [cut addObject:[NSString stringWithFormat:@"%@ (%.0f of %.0f)", words.stringValue, NSWidth(words.frame), words.intrinsicContentSize.width]];
  MVCheck(@"hud: beside scroll bars that always show, each name and figure stands whole", !cut.count, [cut componentsJoinedByString:@"; "]);
  [window close];
}

static BOOL sameColor(NSColor *one, NSColor *other) {
  // a colour of the palette is made anew each time it is asked for
  NSColor *mine = [one colorUsingColorSpace:NSColorSpace.sRGBColorSpace], *its = [other colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  return mine && its && fabs(mine.redComponent - its.redComponent) + fabs(mine.greenComponent - its.greenComponent) + fabs(mine.blueComponent - its.blueComponent) < 0.01;
}

/// The numbers beside the device and those of the Performance pane had a design each: a symbol and the figure at the left
/// in one, a dot and the figure at the right in the other, for the same readings.
static void checkOneLook(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, MVHudWidth, 900) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVHud *hud = [[MVHud alloc] initWithFrame:NSMakeRect(0, 0, MVHudWidth, 900)];
  window.contentView = hud;
  hud.hidden = NO;
  for (int at = 1; at < 4; at++) [hud show:@{@"sample": @{@"at": @(at), @"fps": @58, @"framesDrawn": @58, @"jankyFrames": @1, @"frozenFrames": @0, @"cpuPercent": @72, @"memoryMb": @212, @"networkInKbps": @48}}];
  [window layoutIfNeeded];
  NSArray<MVTrend *> *cards = [hud valueForKey:@"_cards"];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  if (cards.count != 6) [wrong addObject:@"not six"];
  for (MVTrend *own in MVTrends()) {
    // one with a reading, as the cards beside the device have
    own.reads = YES;
    MVTrend *card = nil;
    for (MVTrend *one in cards)
      if ([one.field isEqual:own.field]) card = one;
    if (![card.now.font isEqual:own.now.font] || ![card.title.font isEqual:own.title.font] || !sameColor(card.line.color, own.line.color) || !sameColor(card.dot, own.dot)) [wrong addObject:[own.field stringByAppendingString:@" looks another way"]];
  }
  for (MVTrend *card in cards) {
    NSRect title = [card.title convertRect:card.title.bounds toView:nil], now = [card.now convertRect:card.now.bounds toView:nil], line = [card.line convertRect:card.line.bounds toView:nil], whole = [card.view convertRect:card.view.bounds toView:nil];
    if (NSMinX(now) < NSMaxX(title) || NSMaxX(whole) - NSMaxX(now) > 14 || NSMaxY(line) > NSMinY(now)) [wrong addObject:[card.field stringByAppendingString:@" stands another way"]];
  }
  NSString *busy = @"";
  for (MVTrend *card in cards)
    if ([card.field isEqual:@"cpuPercent"]) busy = card.judged.isHiddenOrHasHiddenAncestor ? @"" : card.state.stringValue;
  MVCheck(@"hud: the numbers beside the device look as the Performance pane's: a dot, the name, the figure at the end, the line under them", !wrong.count, [wrong componentsJoinedByString:@", "]);
  MVCheck(@"hud: and say in words how each stands", [busy isEqual:@"Watch"], busy);
  MVCheck(@"hud: one frame late is said as one", [[hud shownFor:@"jankyFrames"] isEqual:@"1 frame"] && [[hud shownFor:@"frozenFrames"] isEqual:@"0 frames"], [hud shownFor:@"jankyFrames"]);
  // a screen that stands still for a second moves no card under it
  CGFloat before = NSMinY(cards.lastObject.view.superview.frame) + NSHeight(cards.lastObject.view.superview.frame);
  [hud show:@{@"sample": @{@"at": @5, @"fps": @0, @"framesDrawn": @0, @"jankyFrames": @0, @"frozenFrames": @0, @"cpuPercent": @2, @"memoryMb": @212, @"networkInKbps": @0}}];
  [window layoutIfNeeded];
  CGFloat after = NSMinY(cards.lastObject.view.superview.frame) + NSHeight(cards.lastObject.view.superview.frame);
  MVCheck(@"hud: no card moves as the screen comes to a stop", fabs(before - after) < 0.5, [NSString stringWithFormat:@"%.1f, then %.1f", before, after]);
  [window close];
}

/// Which app a measure starts again is read over the measures, before one is pressed, and in the panel that asks for a
/// flow: under them, it was read after.
static void checkRestarts(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window, 900);
  NSString *none = pane.journeyAsks;
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    [pane showHistory:@{@"app": @"dev.app",
                        @"results": @[]}];
    [window display];
    NSTextField *note = [pane valueForKey:@"_app"];
    NSView *first = MVFindControl(pane, @"measureLaunch");
    if (![note.stringValue containsString:@"dev.app"] || note.hidden || NSMinY([note convertRect:note.bounds toView:nil]) < NSMaxY([first convertRect:first.bounds toView:nil])) [wrong addObject:note.stringValue];
    if (![pane.journeyAsks containsString:@"dev.app"]) [wrong addObject:pane.journeyAsks];
  }
  MVTestTurkish(NO);
  MVCheck(@"performance: the app a measure restarts is named over the measures, and where a flow to measure is asked for", !wrong.count && [none containsString:@"restarts the app"], [wrong componentsJoinedByString:@" | "]);
}

/// A window no one can see, covered or minimised, says so once, and once more as it is seen again: what its panes read
/// goes on for no one else. AppKit's word of it is told here, as a test's window stands off every screen.
static void checkSight(void) {
  MVWindow *window = perfWindow(@"sight");
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"sight"]) [sent addObject:@{@"on": message[@"on"]}];
  });
  void (^told)(BOOL) = ^(BOOL behind) {
    window.behind = behind;
    [NSNotificationCenter.defaultCenter postNotificationName:NSWindowDidChangeOcclusionStateNotification object:window.nsWindow];
  };
  // one behind for a test is seen by its test; without that it is on no screen, as one that is covered
  for (NSNumber *behind in @[@YES, @NO, @NO, @YES, @YES]) told(behind.boolValue);
  MVTapEmits(nil);
  MVCheck(@"window: covered, it says once that no one can see it, and once that it is seen again", [sent isEqual:@[@{@"on": @NO}, @{@"on": @YES}]], sent.description);
  [window.nsWindow orderOut:nil];
}

void MVCheckReadings(void) {
  checkSight();
  checkRestarts();
  checkShortHud();
  checkHudBars();
  checkOneLook();
  checkScale();
  checkPastSize();
  checkWhose();
  checkNone();
  checkNoneOpensApps();
  checkJudged();
  checkShortPane();
}
