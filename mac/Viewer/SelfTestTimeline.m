// The timeline at a device's foot: each thing told in its place and once, gone through by what failed, one line or lanes,
// and the screen as it stood at a moment, whose clicks and keys are no touch of the device.
#import "SelfTestTimeline.h"
#import "AgentStrip.h"
#import "Defaults.h"
#import "SelfTest.h"
#import "Timeline.h"
#import "WindowParts.h"
#import "Words.h"

/// The clock the checks stand at, in ms since 1970.
static const double kNow = 1700000000000;

static NSString *dated(double ms) {
  NSISO8601DateFormatter *format = [NSISO8601DateFormatter new];
  format.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
  return [format stringFromDate:[NSDate dateWithTimeIntervalSince1970:ms / 1000]];
}

static NSDictionary *request(int number, double ago, int status, double took) {
  return @{@"id": @(number),
           @"method": @"POST",
           @"url": @"https://shop.test/v1/checkout?x=1",
           @"status": @(status),
           @"ms": @(took),
           @"at": dated(kNow - ago)};
}

/// One of each kind, as the parent tells them, some of them twice.
static void tell(MVStage *stage) {
  [stage handle:@"activity"
        message:@{@"calls": @[
          @{@"at": @(kNow - 90000),
            @"ms": @120,
            @"ok": @YES,
            @"said": @"Tapped Basket",
            @"client": @"Acme Agent",
            @"touched": @{@"x": @0.5, @"y": @0.25}},
          @{@"at": @(kNow - 80000),
            @"ms": @90,
            @"ok": @NO,
            @"said": @"Could not tap “%@”",
            @"on": @"Pay",
            @"failure": @"Not on the screen",
            @"client": @"Acme Agent"},
        ]}];
  for (NSNumber *ms in @[@10, @300]) [stage handle:@"timeline"
                                           message:@{@"mine": @[@{@"id": @1,
                                                                  @"at": @(kNow - 70000),
                                                                  @"ms": ms,
                                                                  @"said": @"You tapped",
                                                                  @"touched": @{@"x": @0.2, @"y": @0.8}}]}];
  NSArray *requests = @[request(0, 100000, 200, 80), request(1, 69000, 500, 2000), request(2, 20000, 201, 96)];
  for (int time = 0; time < 2; time++) [stage handle:@"network"
                                             message:@{@"capturing": @"probe",
                                                       @"since": @(kNow - 200000),
                                                       @"entries": requests}];
  NSArray *lines = @[
    @{@"text": @"card declined",
      @"level": @"warn",
      @"at": @(kNow - 66000)},
    @{@"text": @"card declined",
      @"level": @"warn",
      @"at": @(kNow - 65900)},
    @{@"text": @"no such order",
      @"level": @"error",
      @"at": @(kNow - 60000)},
    @{@"text": @"drawn",
      @"level": @"info",
      @"at": @(kNow - 59000)},
  ];
  [stage handle:@"logs"
        message:@{@"reset": @YES,
                  @"lines": lines}];
  for (int time = 0; time < 2; time++) [stage handle:@"crashes"
                                             message:@{@"reports": @[@{@"at": dated(kNow - 50000),
                                                                       @"time": @(kNow - 50000),
                                                                       @"reason": @"index out of range"}]}];
  [stage handle:@"perf"
        message:@{@"sample": @{@"cpuPercent": @42, @"memoryMb": @180},
                  @"noise": @{}}];
}

static NSRect inStage(MVWindow *window, NSString *key) {
  NSView *part = [window valueForKey:key], *stage = [window valueForKey:@"_stage"];
  return [part convertRect:part.bounds toView:stage];
}

static MVWindow *windowOn(MVStage *stage) {
  stage.behind = YES;
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"timeline",
                      @"look": @{@"controls": @[@"home"]}}];
  [stage setValue:window forKey:@"_window"];
  [window setStatus:@{@"state": @"live"}];
  return window;
}

/// A picture of one colour, kept as one the device showed.
static void keep(MVMoments *moments, CGFloat red, CGFloat blue) {
  CVPixelBufferRef picture = NULL;
  CVPixelBufferCreate(NULL, 110, 240, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef) @{(id)kCVPixelBufferIOSurfacePropertiesKey: @{}}, &picture);
  CVPixelBufferLockBaseAddress(picture, 0);
  uint32_t *pixels = CVPixelBufferGetBaseAddress(picture);
  size_t all = CVPixelBufferGetBytesPerRow(picture) * 240 / 4;
  for (size_t at = 0; at < all; at++) pixels[at] = 0xff000000 | (uint32_t)(red * 255) << 16 | (uint32_t)(blue * 255);
  CVPixelBufferUnlockBaseAddress(picture, 0);
  id held = (__bridge_transfer id)picture;
  moments.latest = ^{
    return held;
  };
  NSUInteger before = moments.count;
  [moments came];
  for (int pass = 0; pass < 40 && moments.count == before; pass++) MVPump(0.05);
}

static NSColor *_Nullable middleOf(NSImage *image) {
  CGImageRef drawn = [image CGImageForProposedRect:NULL context:nil hints:nil];
  return drawn ? [[[NSBitmapImageRep alloc] initWithCGImage:drawn] colorAtX:20 y:20] : nil;
}

static BOOL isRed(NSImage *image) {
  NSColor *middle = middleOf(image);
  return middle.redComponent > 0.8 && middle.blueComponent < 0.2;
}

static void checkLine(MVStage *stage, MVWindow *window, NSString *in) {
  MVTimeline *line = window.timeline;
  MVCheck([@"timeline: with no picture of the device it does not stand" stringByAppendingString:in], line.hidden, nil);
  [window setPicture:CGSizeMake(1320, 2868)];
  [window.nsWindow setContentSize:NSMakeSize(1000, 800)];
  MVPump(0.1);
  NSRect device = inStage(window, @"_frame");
  MVCheck([@"timeline: as one line it stands in the margin under the device, and takes none of its room" stringByAppendingString:in], !line.hidden && line.room == 0 && NSMaxY(line.frame) <= NSMinY(device) && NSMinY(line.frame) >= 0, NSStringFromRect(line.frame));
  tell(stage);
  // two calls, an act of a person's, three requests, two kinds of line and a crash
  MVCheck([@"timeline: each thing told is on it once, however often it is told" stringByAppendingString:in], line.events == 9 && line.problems == 3, [NSString stringWithFormat:@"%lu, %lu failed", (unsigned long)line.events, (unsigned long)line.problems]);
  NSMutableArray<NSString *> *went = [NSMutableArray array];
  for (int step = 0; step < 4; step++) {
    [line stepBy:-1 problems:YES];
    if (![went.lastObject isEqual:line.says]) [went addObject:line.says];
  }
  BOOL turkish = MVTurkish();
  NSArray *ends = @[
    turkish ? @"Uygulama çöktü · index out of range" : @"The app crashed · index out of range",
    turkish ? @"POST /v1/checkout · 500 · 2,00 sn" : @"POST /v1/checkout · 500 · 2.00 s",
    turkish ? @"“Pay” öğesine dokunamadı · Ekranda yok" : @"Could not tap “Pay” · Not on the screen",
  ];
  BOOL all = went.count == ends.count;
  for (NSUInteger at = 0; all && at < ends.count; at++) all = [went[at] hasSuffix:ends[at]];
  MVCheck([@"timeline: back from one that failed to the next, newest first, each in words" stringByAppendingString:in], all, [went componentsJoinedByString:@" | "]);
  [line goLive];
  MVCheck([@"timeline: and the device is live again" stringByAppendingString:in], line.moment == MVLiveMoment && [line.says isEqual:MVWord(@"Live")], line.says);
}

static void checkLanes(MVWindow *window, NSMutableArray<NSDictionary *> *sent, NSString *in) {
  MVTimeline *line = window.timeline;
  NSRect alone = inStage(window, @"_frame");
  [sent removeAllObjects];
  [line toggle];
  MVPump(0.05);
  NSRect device = inStage(window, @"_frame");
  MVCheck([@"timeline: opened, its lanes cover no part of the device, which makes room for them" stringByAppendingString:in], line.open && NSMinY(device) >= NSMaxY(line.frame) && NSHeight(device) < NSHeight(alone), [NSString stringWithFormat:@"%@ under %@", NSStringFromRect(line.frame), NSStringFromRect(device)]);
  NSDictionary *watch = nil;
  for (NSDictionary *message in sent)
    if ([message[@"op"] isEqual:@"paneWatch"]) watch = message;
  MVCheck([@"timeline: and the parent reads the log's warnings for them" stringByAppendingString:in], [watch[@"pane"] isEqual:@"timeline"] && [watch[@"level"] isEqual:@"lanes"] && [watch[@"on"] boolValue], watch.description);
  [window showAgent:@{@"driving": @YES,
                      @"client": @"Acme Agent"}];
  MVPump(0.05);
  MVAgentStrip *strip = window.agentStrip;
  device = inStage(window, @"_frame");
  MVCheck([@"timeline: an agent's strip stands between it and the device" stringByAppendingString:in], NSMinY(strip.frame) >= NSMaxY(line.frame) && NSMinY(device) >= NSMaxY(strip.frame), NSStringFromRect(strip.frame));
  [line toggle];
  MVPump(0.05);
  device = inStage(window, @"_frame");
  MVCheck([@"timeline: and over its one line too" stringByAppendingString:in], !line.open && NSMinY(strip.frame) >= NSMaxY(line.frame) && NSMinY(device) >= NSMaxY(strip.frame), NSStringFromRect(strip.frame));
  [window showAgent:@{@"driving": @NO}];
  [strip forget];
}

static void checkPast(MVStage *stage, MVWindow *window, NSMutableArray<NSDictionary *> *sent, NSString *in) {
  MVTimeline *line = window.timeline;
  MVMoments *moments = [MVMoments new];
  window.moments = moments;
  keep(moments, 1, 0);
  double now = NSDate.date.timeIntervalSince1970 * 1000, first = [moments cameBy:now];
  MVCheck([@"timeline: a screen is known by the time of day it came at, as what happens is" stringByAppendingString:in], now - first < 10000 && now >= first, [NSString stringWithFormat:@"%.0f ms ago", now - first]);
  MVPump(0.02);
  keep(moments, 0, 1);
  MVCheck([@"timeline: a screen is kept for each picture that came, small" stringByAppendingString:in], moments.count == 2 && moments.bytes > 0 && moments.bytes < 40000, [NSString stringWithFormat:@"%lu, %lu bytes", (unsigned long)moments.count, (unsigned long)moments.bytes]);
  line.clock = nil;
  [stage handle:@"timeline"
        message:@{@"mine": @[@{@"id": @2,
                               @"at": @(first + 1),
                               @"ms": @50,
                               @"said": @"You tapped",
                               @"touched": @{@"x": @0.5, @"y": @0.5}}]}];
  [line stepBy:-1 problems:NO];
  MVPump(0.05);
  MVPastScreen *past = window.pastScreen;
  MVStatusLine *state = [window valueForKey:@"_line"];
  MVCheck([@"timeline: and the window says that it is no live picture" stringByAppendingString:in], [state.stringValue isEqual:@"Past Screen"] && state.tone != MVToneLive, state.stringValue);
  MVCheck([@"timeline: what was chosen shows the screen as it stood then, over the device's picture" stringByAppendingString:in], past && !past.hidden && isRed(past.screen) && NSContainsRect(NSInsetRect(past.frame, -1, -1), past.superview.bounds), [NSString stringWithFormat:@"%@, %@ in %@, %@", past.says, NSStringFromRect(past.frame), NSStringFromRect(past.superview.bounds), middleOf(past.screen)]);
  NSView *ring = (NSView *)MVViewNamed(past, @"pastLive");
  MVCheck([@"timeline: with the way back on it, whole" stringByAppendingString:in], ring && NSContainsRect(past.bounds, ring.frame) && NSWidth(ring.frame) >= ring.fittingSize.width, NSStringFromRect(ring.frame));
  [sent removeAllObjects];
  NSView *screen = window.screenView;
  NSPoint middle = [screen convertPoint:NSMakePoint(NSMidX(screen.bounds), NSMidY(screen.bounds)) toView:nil];
  NSView *hit = [window.nsWindow.contentView hitTest:[window.nsWindow.contentView.superview convertPoint:middle fromView:nil]];
  [hit mouseDown:[NSEvent mouseEventWithType:NSEventTypeLeftMouseDown location:middle modifierFlags:0 timestamp:0 windowNumber:window.nsWindow.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1]];
  NSArray *touches = [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"op == 'touch'"]];
  MVCheck([@"timeline: a click on it has the device back, and touches nothing" stringByAppendingString:in], past.hidden && line.moment == MVLiveMoment && !touches.count && state.tone == MVToneLive, touches.description);
  [line stepBy:-1 problems:NO];
  BOOL stood = !past.hidden;
  [screen keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.nsWindow.windowNumber context:nil characters:@"a" charactersIgnoringModifiers:@"a" isARepeat:NO keyCode:0]];
  NSArray *keys = [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"op == 'key' OR op == 'text'"]];
  MVCheck([@"timeline: and so has a key, which types nothing" stringByAppendingString:in], stood && past.hidden && !keys.count, keys.description);
  keep(moments, 0.2, 0.9);
  NSColor *kept = middleOf([moments screenAt:DBL_MAX]);
  MVCheck([@"timeline: a screen kept has the colours the live picture is shown in" stringByAppendingString:in], fabs(kept.redComponent - 0.2) < 0.03 && fabs(kept.blueComponent - 0.9) < 0.03, kept.description);
  // room for two of them, and not for the last come: the first go
  moments.most = moments.bytes * 2 / 3 + 20;
  keep(moments, 1, 1);
  MVCheck([@"timeline: past what they may take together, the oldest screens go" stringByAppendingString:in], moments.count == 2 && moments.bytes <= moments.most && [moments cameBy:first] > first, [NSString stringWithFormat:@"%lu left, %lu bytes of %lu, the first %.0f ms after the one gone", (unsigned long)moments.count, (unsigned long)moments.bytes, (unsigned long)moments.most, [moments cameBy:first] - first]);
}

void MVCheckTimeline(void) {
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    NSString *in = turkish.boolValue ? @", in Turkish" : @"";
    MVStage *stage = [[MVStage alloc] initNamed:@"timeline" room:nil windowless:NO];
    MVWindow *window = windowOn(stage);
    window.timeline.clock = ^{
      return kNow;
    };
    NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
    MVTapEmits(^(NSDictionary *message) {
      [sent addObject:message];
    });
    checkLine(stage, window, in);
    checkLanes(window, sent, in);
    checkPast(stage, window, sent, in);
    MVTapEmits(nil);
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
}
