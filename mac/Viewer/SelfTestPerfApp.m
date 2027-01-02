// What the Performance pane says of the app in front: how it runs, in one line, and its frame rate, or what would count it.
#import "Readings.h"
#import "SelfTest.h"
#import "Window.h"
#import "Words.h"

static MVPerfPane *paneIn(NSWindow **window) {
  *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 288, 1000) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  (*window).releasedWhenClosed = NO;
  (*window).contentView = [[MVPerfPane alloc] initWithFrame:NSMakeRect(0, 0, 288, 1000) target:NSNull.null];
  [*window layoutIfNeeded];
  return (MVPerfPane *)(*window).contentView;
}

static MVTrend *trendOf(MVPerfPane *pane, NSString *field) {
  for (MVTrend *trend in [pane valueForKey:@"_trends"])
    if ([trend.field isEqual:field]) return trend;
  return nil;
}

/// The pane named Performance opened on how the picture beside it moved, then on the numbers its cards say below. It
/// names the app they are of, by its id until its name is known.
static void checkHeadline(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window);
  NSString * (^says)(NSString *, NSDictionary *) = ^NSString *(NSString *app, NSDictionary *read) {
    NSMutableDictionary *sample = [@{@"at": @4,
                                     @"app": app} mutableCopy];
    [sample addEntriesFromDictionary:read];
    [pane show:@{@"sample": sample}];
    return [[pane valueForKey:@"_sentence"] stringValue];
  };
  NSDictionary *both = @{@"cpuPercent": @10,
                         @"memoryMb": @33,
                         @"fps": @19};
  [pane showHistory:@{@"results": @[],
                      @"app": @"Shop",
                      @"appId": @"dev.shop"}];
  // the last is another app just come to the front, whose name is still to come
  NSArray *said = @[says(@"dev.shop", both), says(@"dev.shop", @{}), says(@"dev.other", both)];
  MVCheck(@"performance: its line of state names the app its numbers are of, and no other app by its name", [said isEqual:@[@"Shop", @"Shop", @"dev.other"]], [said componentsJoinedByString:@" | "]);
}

/// The first card was the mirror's rate, over two lines on why the app's own was not there.
static void checkUncounted(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window);
  NSArray *fields = [[pane valueForKey:@"_trends"] valueForKey:@"field"];
  NSView *row = [pane valueForKey:@"_uncounted"], *card = trendOf(pane, @"fps").view;
  [pane show:@{@"sample": @{@"at": @1, @"app": @"dev.shop", @"cpuPercent": @10, @"memoryMb": @33, @"absent": @{@"fps": @"dev.shop runs without the frame probe"}}}];
  [window layoutIfNeeded];
  NSButton *measure = (NSButton *)MVFindControl(pane, @"countFrames");
  NSRect at = [row convertRect:row.bounds toView:pane], over = [trendOf(pane, @"memoryMb").view convertRect:trendOf(pane, @"memoryMb").view.bounds toView:pane];
  BOOL stands = !row.hidden && card.hidden && [measure.title isEqual:@"Measure Scroll"] && fabs(NSWidth(at) - NSWidth(over)) < 1 && NSHeight(at) < 48;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    [sent addObject:message];
  });
  [measure performClick:nil];
  MVTapEmits(nil);
  BOOL asks = [sent.lastObject[@"name"] isEqual:@"measureScroll"];
  [pane showMeasuring:@"scroll round 1 of 5"];
  BOOL waits = !measure.enabled;
  [pane showMeasured:@{@"ok": @YES,
                       @"title": @"Scroll",
                       @"value": @"4% jank"}];
  [pane show:@{@"sample": @{@"at": @2, @"app": @"dev.shop", @"cpuPercent": @10, @"fps": @58}}];
  BOOL counted = row.hidden && !card.hidden && [trendOf(pane, @"fps").title.stringValue isEqual:@"App frame rate"] && measure.enabled;
  MVCheck(@"performance: what the app takes stands before its frame rate, which is one row with Measure Scroll until a measure has its frames counted", [fields isEqual:@[@"cpuPercent", @"memoryMb", @"fps"]] && stands && asks && waits && counted, [NSString stringWithFormat:@"%@; stands %d %@, asks %@, waits %d, counted %d", [fields componentsJoinedByString:@", "], stands, NSStringFromRect(at), sent.lastObject, waits, counted]);
}

/// What the pane shows only at times was made and laid out, hidden, in the pass that first showed it.
static void checkParts(void) {
  NSWindow *window;
  MVPerfPane *pane = paneIn(&window);
  NSArray *names = @[@"pane:Apps", @"countFrames", @"measureAgain"];
  NSUInteger (^there)(void) = ^{
    NSUInteger count = 0;
    for (NSString *name in names) count += MVFindControl(pane, name) != nil;
    return count;
  };
  NSUInteger first = there();
  MVPump(0.3);
  NSUInteger after = there();
  MVCheck(@"performance: what the pane shows only at times is made in the passes after the one that first shows it", first == 0 && after == names.count, [NSString stringWithFormat:@"%lu of %lu in the first pass, %lu after it", (unsigned long)first, (unsigned long)names.count, (unsigned long)after]);
  [window close];
  // one wanted before its pass came is there at once, between the readings and the measures
  pane = paneIn(&window);
  [pane show:@{@"sample": @{@"at": @1, @"absent": @{@"fps": @"waiting for the app in front"}}}];
  [window layoutIfNeeded];
  NSView *apps = MVFindControl(pane, @"pane:Apps"), *launch = MVFindControl(pane, @"measureLaunch");
  BOOL over = apps && !apps.hiddenOrHasHiddenAncestor && NSMaxY([apps convertRect:apps.bounds toView:nil]) > NSMaxY([launch convertRect:launch.bounds toView:nil]);
  MVPump(0.3);
  NSUInteger apart = 0;
  for (NSView *room = apps; room; room = room.superview) apart += [room isEqual:[pane valueForKey:@"_away"]];
  MVCheck(@"performance: with no app in front as the pane opens, what to open stands over the measures at once, and once", over && apart == 1, [NSString stringWithFormat:@"%@, in %lu of its rooms", over ? @"over them" : @"not over them", (unsigned long)apart]);
  [window close];
}

void MVCheckPerfApp(void);

void MVCheckPerfApp(void) {
  checkParts();
  checkHeadline();
  checkUncounted();
}
