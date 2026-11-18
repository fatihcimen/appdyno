// How long what a person does keeps the hub from drawing: opening it, thirty devices in its sidebar, the sidebar
// scrolled, each place and each pane of the Inspector chosen, the first time and again. Each is timed from the act to
// the window drawn and committed, the main thread's whole part. The times are this Mac's: they are judged where
// APPDYNO_SPEED_BUDGETS asks, as the release's sweep does on the Mac it is made on, and never above a load of 60,
// where a busy Mac times itself. Anywhere else they are said, and judged nowhere.
#import "HubParts.h"
#import "SelfTest.h"
#import "Words.h"

/// A pass of the main thread a person feels as a hitch, while a device streams.
static const double kStallMs = 100;
/// What is made the first time it is shown may take longer, once.
static const double kFirstMs = 150;
/// A window comes up within this of being asked for.
static const double kOpenMs = 1000;
/// A step of a scroll is a frame: on a 60 Hz display it has this long.
static const double kFrameMs = 1000.0 / 60;
static const double kBusyLoad = 60;
enum { kDevices = 30 };
/// A trackpad's step, in points.
static const double kScrollStep = 12;

/// From the act to the window drawn and its layers committed.
static double timed(NSWindow *_Nullable window, void (^act)(void)) {
  double start = MVNowMs();
  act();
  [window layoutIfNeeded];
  [window displayIfNeeded];
  [CATransaction flush];
  return MVNowMs() - start;
}

static double percentileOf(NSArray<NSNumber *> *values, double p) {
  NSArray<NSNumber *> *sorted = [values sortedArrayUsingSelector:@selector(compare:)];
  return sorted.count ? sorted[MIN(sorted.count - 1, (NSUInteger)(sorted.count * p))].doubleValue : -1;
}

static NSArray<NSDictionary *> *manyDevices(void) {
  NSMutableArray *devices = [NSMutableArray array];
  for (int i = 0; i < kDevices; i++) {
    NSString *kind = i < 4 ? @"phone" : i < 20 ? @"simulator"
                                               : @"emulator";
    NSString *id = [NSString stringWithFormat:@"%@-%02d", kind, i];
    [devices addObject:@{@"id": id,
                         @"serial": id,
                         @"kind": kind,
                         @"state": i % 7 == 0 || [kind isEqual:@"phone"] ? @"running" : @"stopped",
                         @"name": [NSString stringWithFormat:@"iPhone 17 Pro %d (iOS 27.2)", i],
                         @"platform": [kind isEqual:@"emulator"] || ([kind isEqual:@"phone"] && i % 2) ? @"android" : @"ios",
                         @"detail": @"",
                         @"mirrored": @NO}];
  }
  return devices;
}

static double loadNow(void) {
  double load[1] = {0};
  return getloadavg(load, 1) == 1 ? load[0] : 0;
}

static void judge(NSString *name, BOOL ok, NSString *detail) {
  if (!getenv("APPDYNO_SPEED_BUDGETS")) return MVSkip(name, [@"judged in the release's sweep, on the Mac it is made on: " stringByAppendingString:detail]);
  if (loadNow() > kBusyLoad) return MVSkip(name, [NSString stringWithFormat:@"the Mac is busy, load %.0f: %@", loadNow(), detail]);
  MVCheck(name, ok, detail);
}

/// The sidebar from its top to its end and back, a trackpad's step at a time, each drawn.
static NSArray<NSNumber *> *scrolled(MVList *list) {
  NSMutableArray<NSNumber *> *steps = [NSMutableArray array];
  NSClipView *clip = list.contentView;
  double end = NSHeight(list.documentView.frame) - NSHeight(clip.bounds);
  for (int way = 0; way < 2; way++)
    for (double y = 0; y <= end; y += kScrollStep) {
      double at = way ? end - y : y;
      [steps addObject:@(timed(list.window, ^{
               [clip scrollToPoint:NSMakePoint(0, at)];
               [list reflectScrolledClipView:clip];
             }))];
    }
  return steps;
}

/// Each act timed twice, the first time and again: the longest of each, and all of them said.
typedef struct {
  double first, again;
} Twice;

static Twice twice(NSArray<NSString *> *names, NSMutableArray<NSString *> *said, double (^act)(NSString *name)) {
  Twice longest = {0, 0};
  for (int round = 0; round < 2; round++)
    for (NSString *name in names) {
      double ms = act(name);
      if (round) longest.again = MAX(longest.again, ms);
      else longest.first = MAX(longest.first, ms);
      [said addObject:[NSString stringWithFormat:@"%@ %.1f", name, ms]];
    }
  return longest;
}

static void checkHub(void) {
  // the app is up before its hub opens: what starting it costs is not the hub's
  [NSApplication sharedApplication];
  __block MVHub *hub;
  double opened = timed(nil, ^{
    hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
    [hub.room.window displayIfNeeded];
  });
  NSWindow *window = hub.room.window;
  NSDictionary *list30 = @{@"devices": manyDevices(),
                           @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]};
  double listed = timed(window, ^{
    [hub show:list30];
  });
  // told again, as a device of the thirty changes and the parent says the whole list
  double again = timed(window, ^{
    [hub show:list30];
  });
  judge(@"speed: the hub opens, and lists thirty devices", opened < kOpenMs && listed < kStallMs && again < kStallMs, [NSString stringWithFormat:@"opened in %.1f ms, listed in %.1f ms, again in %.1f ms", opened, listed, again]);
  MVList *list = [hub valueForKey:@"_list"];
  NSArray<NSNumber *> *steps = scrolled(list);
  double p95 = percentileOf(steps, 0.95), most = percentileOf(steps, 1);
  judge(@"speed: thirty devices scroll a frame a step", steps.count > 10 && p95 < kFrameMs && most < kStallMs, [NSString stringWithFormat:@"%lu steps, p95 %.1f ms, longest %.1f ms", (unsigned long)steps.count, p95, most]);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  Twice places = twice(@[@"Tools", @"AI Clients", @"Help", @"Goals", @"Connect a Phone", @"iPhone 17 Pro 7"], said, ^double(NSString *title) {
    MVRow *row = nil;
    for (MVRow *one in list.rows)
      if (!row && ([one.title isEqual:MVWord(title)] || [one.title isEqual:title])) row = one;
    if (!row) return INFINITY;
    return timed(window, ^{
      list.onSelect(row);
    });
  });
  judge(@"speed: each place of the sidebar, and a device, comes within a hitch", places.first < kFirstMs && places.again < kStallMs, [said componentsJoinedByString:@", "]);
  // the hub's window closed ends the process, as a person's does
  [window orderOut:nil];
}

static void checkPanes(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"speed",
                      @"look": @{@"controls": @[@"home"]}}];
  [window setPicture:CGSizeMake(1206, 2622)];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  NSMutableArray<NSString *> *panes = [NSMutableArray array];
  for (NSInteger pane = 0; pane < MVPanes; pane++) [panes addObject:@(pane).stringValue];
  Twice longest = twice(panes, said, ^double(NSString *pane) {
    return timed(window.nsWindow, ^{
      [window showPane:pane.integerValue];
    });
  });
  judge(@"speed: each pane of the Inspector comes within a hitch", longest.first < kFirstMs && longest.again < kStallMs, [said componentsJoinedByString:@", "]);
  // a device's own window closed ends the process too
  [window.nsWindow orderOut:nil];
}

void MVCheckSpeed(void) {
  checkHub();
  checkPanes();
}
