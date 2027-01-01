// The timeline in the pictures of the sweep: what happened on a device in some minutes, as one line under it, a past screen
// over the device, and the lanes with a request chosen and with all of it.
#import "Activity.h"
#import "SelfTestDesign.h"
#import "SelfTestTimeline.h"
#import "Timeline.h"
#import "WindowParts.h"

/// The clock of its pictures, in ms since 1970.
static const double kAt = 1700000000000;

static NSString *dated(double ms) {
  return [NSISO8601DateFormatter stringFromDate:[NSDate dateWithTimeIntervalSince1970:ms / 1000] timeZone:[NSTimeZone timeZoneWithName:@"GMT"] formatOptions:NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds];
}

static NSDictionary *did(double ago, NSString *said, double ms) {
  return @{@"at": @(kAt - ago * 1000),
           @"ms": @(ms),
           @"ok": @YES,
           @"said": said,
           @"client": @"Acme Agent",
           @"touched": @{@"x": @0.5, @"y": @0.62}};
}

static NSDictionary *asked(int number, double ago, NSString *method, NSString *path, int status, double ms) {
  return @{@"id": @(number),
           @"at": dated(kAt - ago * 1000),
           @"method": method,
           @"url": [@"https://api.shop.test" stringByAppendingString:path],
           @"status": @(status),
           @"ms": @(ms)};
}

void MVTellTimeline(MVWindow *window) {
  MVTimeline *line = window.timeline;
  line.clock = ^{
    return kAt;
  };
  [line take:@"activity"
      message:@{@"calls": @[
        did(168, @"Launched Shop", 1400), did(150, @"Tapped Basket", 90), did(118, @"Tapped Checkout", 110), did(96, @"Typed 13 characters", 620),
        @{@"at": @(kAt - 74000),
          @"ms": @240,
          @"ok": @NO,
          @"said": @"Could not tap “%@”",
          @"on": @"Pay",
          @"failure": @"Not on the screen",
          @"client": @"Acme Agent"}
      ]}];
  [line take:@"timeline"
      message:@{@"mine": @[
        @{@"id": @1,
          @"at": @(kAt - 58000),
          @"ms": @700,
          @"said": @"You swiped"},
        @{@"id": @2,
          @"at": @(kAt - 52000),
          @"ms": @90,
          @"said": @"You tapped",
          @"touched": @{@"x": @0.5, @"y": @0.62}},
        @{@"id": @3,
          @"at": @(kAt - 21000),
          @"ms": @90,
          @"said": @"You tapped",
          @"touched": @{@"x": @0.5, @"y": @0.62}},
      ]}];
  [line take:@"network"
      message:@{@"capturing": @"probe",
                @"since": @(kAt - 170000),
                @"entries": @[
                  asked(0, 166, @"GET", @"/v1/products", 200, 180), asked(1, 149, @"GET", @"/v1/cart", 200, 96), asked(2, 117, @"GET", @"/v1/addresses", 200, 340), asked(3, 95, @"PUT", @"/v1/addresses/7", 200, 210),
                  asked(4, 51.8, @"POST", @"/v1/checkout", 500, 2367), asked(5, 20.8, @"POST", @"/v1/checkout", 201, 96), asked(6, 20, @"GET", @"/v1/orders/42", 200, 120)
                ]}];
  [line take:@"logs"
      message:@{@"reset": @YES,
                @"lines": @[
                  @{@"text": @"Cart: the total was rounded",
                    @"level": @"warn",
                    @"at": @(kAt - 148000)},
                  @{@"text": @"Checkout: the card was declined",
                    @"level": @"error",
                    @"at": @(kAt - 49400)},
                  @{@"text": @"Checkout: trying again in 2 s",
                    @"level": @"warn",
                    @"at": @(kAt - 48000)}
                ]}];
  for (int second = 170; second >= 0; second--) {
    line.clock = ^{
      return kAt - second * 1000;
    };
    double wave = sin(second / 7.0), busy = second > 48 && second < 56 ? 46 : 0;
    [line take:@"perf"
        message:@{@"sample": @{@"cpuPercent": @(24 + 11 * wave + busy), @"memoryMb": @(178 + (170 - second) * 0.22)},
                  @"noise": @{}}];
  }
  line.clock = ^{
    return kAt;
  };
}

/// A device's window with what an app shows on it, and that screen kept as it was.
static MVWindow *windowIn(NSAppearanceName appearance, NSSize size) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  window.poses = YES;
  [window configure:@{@"title": @"iPhone 17",
                      @"look": @{@"name": @"iPhone 17", @"frame": @{@"model": @"iPhone 17", @"platform": @"ios"}, @"controls": @[@"home"]}}];
  [window setPicture:CGSizeMake(1206, 2622)];
  id screen = CFBridgingRelease(MVDesignScreen(0));
  [window showImage:(__bridge CVPixelBufferRef)screen];
  [window setStatus:@{@"state": @"live"}];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:appearance];
  [window.nsWindow setContentSize:size];
  MVMoments *moments = [MVMoments new];
  window.moments = moments;
  moments.latest = ^{
    return screen;
  };
  [moments came];
  MVPumpUntil(3, ^BOOL {
    return moments.count > 0;
  });
  return window;
}

/// The same in the Inspector's list: all of it, what failed with one chosen, and none of a kind.
static void sweepEvents(MVWindow *window) {
  MVActivityPane *pane = window.inspector.activity;
  [window showPane:MVPaneActivity];
  MVPumpUntil(1, ^BOOL {
    return pane.lines > 0;
  });
  MVSweepLook(window.nsWindow, @"window: events");
  [pane showProblems];
  [pane chooseRow:0];
  MVSweepLook(window.nsWindow, @"window: events, a problem chosen");
  [window.timeline goLive];
  [pane showClient];
  MVSweepLook(window.nsWindow, @"window: events, no client's work yet");
  [window addActivity:@{@"calls": @[did(168, @"Launched Shop", 1400), did(150, @"Tapped Basket", 90)]}];
  MVPumpUntilLines(pane, 1);
  MVSweepLook(window.nsWindow, @"window: events, a client's work");
}

void MVSweepTimeline(NSAppearanceName appearance, NSSize size) {
  MVWindow *window = windowIn(appearance, size);
  MVTimeline *line = window.timeline;
  MVTellTimeline(window);
  MVSweepLook(window.nsWindow, @"window: timeline, one line");
  [line stepBy:-1 problems:YES];
  MVSweepLook(window.nsWindow, @"window: timeline, a past screen");
  [line goLive];
  line.open = YES;
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"window: timeline, its lanes");
  [line stepBy:-1 problems:YES];
  MVSweepLook(window.nsWindow, @"window: timeline, a request chosen in its lanes");
  line.open = NO;
  [line goLive];
  sweepEvents(window);
  [window.nsWindow orderOut:nil];
}
