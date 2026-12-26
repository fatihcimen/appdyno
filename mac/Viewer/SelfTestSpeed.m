// How long what a person does keeps the hub from drawing: opening it, thirty devices in its sidebar and one of them
// changing, the sidebar scrolled, the first device's room and one chosen after it, each place and each pane of the Inspector chosen, the first
// time and again, and the New sheet filled with what can be downloaded. Each is timed from the act to the window drawn and committed, the main thread's whole part. The times
// are this Mac's: they are judged where APPDYNO_SPEED_BUDGETS asks, as the release's sweep does on the Mac it is made
// on, and never above a load of 60, where a busy Mac times itself. Anywhere else they are said, and judged nowhere. A
// device's room and its panes are judged again in a real hub, by its probe (`device-tests/mac-speed.test.ts`).
#import "FirstRun.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "SendPanel.h"
#import "Words.h"

/// What is made the first time it is shown may take longer, once.
static const double kFirstMs = 150;
/// What a person meets most, the first time: a device's room as its picture comes, Tools, and the panes with most controls.
static const double kOftenMs = 50;
/// Where the room misses it here for what is AppKit's, it is held where it stands, and may only come down: on macOS 26
/// each button, pop-up and checkbox sizes itself through a layout of SwiftUI's, and this pass is one, with what the
/// process does for the first time. It is what was measured, and a tenth more.
static const double kRoomHeldMs = 81;
/// A device chosen after another's panes: what was measured, 29 to 38 ms, and a fifth more. Its bar made anew held it 50
/// to 54 ms, and the panes of the one before taken out in the choice's pass 61 to 64.
static const double kChosenMs = 45;
/// A first run's empty room with its welcome, the first time: what was measured, 19.5 to 24.2 ms in twenty runs, and a
/// fifth more.
static const double kWelcomeMs = 30;
/// One row of the sidebar changed, as a device starts: half a 60 Hz frame, as the rest of it is unchanged.
static const double kRowMs = 8;
/// A window comes up within this of being asked for.
static const double kOpenMs = 1000;
/// The longest pass of the hub's open, its window made, the window come in with its sidebar filled, or a page made after:
/// what was measured, 56 to 62 ms in fourteen runs at -O2, and a fifth more.
static const double kOpenPassMs = 75;
/// A step of a scroll is a frame: on a 60 Hz display it has this long.
static const double kFrameMs = 1000.0 / 60;
static const double kBusyLoad = 60;
/// a key through the arrow keys' monitor, ns: a thousandth of a millisecond, nothing a frame would show
static const double kMonitorNs = 1000;
/// A menu read as it opens, or an item chosen: a pass a person does not feel.
static const double kMenuMs = 100;
enum { kDevices = 30 };
/// A trackpad's step, in points.
static const double kScrollStep = 12;

/// From the act to the window drawn and its layers committed: its longest pass, a sheet's slide cut a frame a pass.
static double timedPasses(NSWindow *_Nullable window, NSMutableArray<NSArray<NSNumber *> *> *_Nullable passes, void (^act)(void)) {
  return MVLongestPassMs(passes, act, ^{
    [window layoutIfNeeded];
    [window displayIfNeeded];
    [CATransaction flush];
  });
}

static double timed(NSWindow *_Nullable window, void (^act)(void)) { return timedPasses(window, NULL, act); }

double MVShownMs(NSWindow *window, void (^act)(void)) { return timed(window, act); }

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

void MVJudgeTime(NSString *name, BOOL ok, NSString *detail) {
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

/// What a room leaves to the passes after its own, which are timed too.
enum { kPasses = 3 };
/// The passes an act's are followed for: the Device pane leaves thirty-two steps and Tools seven, each a pass of its own,
/// and a pass between them may be another's.
enum { kActPasses = 40 };

/// The main thread's run loop once, as far as nothing is left to do: what was handed on to a later pass is done. It may
/// go to sleep for a moment, as a step handed on is asked for as it does.
static void ranOut(void) {
  CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.0001, false);
}

/// An act and the passes it leaves after its own, a page's sections past its first screen among them, each drawn and
/// committed: the longest of them, which is what a person feels; each pass's length and CPU added to `passes`.
static double longestPass(NSWindow *window, NSMutableArray<NSArray<NSNumber *> *> *_Nullable passes, void (^act)(void)) {
  double longest = timedPasses(window, passes, act);
  for (int pass = 0; pass < kActPasses; pass++) longest = MAX(longest, timedPasses(window, passes, ^{ ranOut(); }));
  return longest;
}

/// A miss held where it stands, above `budget`: said as one whenever it passes.
static void held(NSString *name, double ms, double budget, double at, NSString *more) {
  MVJudgeTime(name, ms < at, [NSString stringWithFormat:@"%.1f ms, held above budget (budget %.0f ms) at %.0f ms%@", ms, budget, at, more]);
}

/// The first time an act of that name was timed, as `twice` says it.
static double firstOf(NSArray<NSString *> *said, NSString *name) {
  NSString *head = [name stringByAppendingString:@" "];
  for (NSString *line in said)
    if ([line hasPrefix:head]) return [line substringFromIndex:head.length].doubleValue;
  return INFINITY;
}

/// The first device's room, a pass of the main thread at a time, as a stream's `attach` and then its first picture come:
/// its views and its bar, the picture, and what each of those passes left to the next.
static void checkRoom(MVHub *hub) {
  NSWindow *window = hub.room.window;
  ranOut();
  __block MVWindow *room;
  double made = timed(window, ^{
    room = [[MVWindow alloc] initInRoom:hub.room];
    [room configure:@{@"title": @"speed",
                      @"stage": @"speed",
                      @"look": @{@"controls": @[@"home"]}}];
  });
  double pictured = timed(window, ^{
    [room setPicture:CGSizeMake(1206, 2622)];
  });
  NSMutableArray<NSString *> *said = [NSMutableArray arrayWithObjects:[NSString stringWithFormat:@"%.1f", made], [NSString stringWithFormat:@"%.1f", pictured], nil];
  double longest = MAX(made, pictured);
  for (int pass = 0; pass < kPasses; pass++) {
    double ms = timed(window, ^{
      ranOut();
    });
    longest = MAX(longest, ms);
    [said addObject:[NSString stringWithFormat:@"%.1f", ms]];
  }
  held(@"speed: the first device's room, its longest pass", longest, kOftenMs, kRoomHeldMs, [@"; each pass of the main thread, ms: " stringByAppendingString:[said componentsJoinedByString:@", "]]);
  // another device chosen after a look through the Inspector, its stream come while the choice's pass still runs, as the
  // parent's attach can: the one before leaves, its panes taken out later, and the next stands with the bar it left
  for (NSInteger pane = 0; pane < MVPanes; pane++) {
    if (MVSendsFrom(pane)) continue;
    [room showPane:pane];
    timed(window, ^{
      ranOut();
    });
  }
  __block MVWindow *next;
  double chosen = longestPass(window, NULL, ^{
    [room leave];
    next = [[MVWindow alloc] initInRoom:hub.room];
    [next configure:@{@"title": @"speed 2",
                      @"stage": @"speed-2",
                      @"look": @{@"controls": @[@"home"]}}];
  });
  MVJudgeTime(@"speed: a device chosen after another's panes, its stream come within the choice's pass, within a pass a person does not feel", chosen < kChosenMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.0f ms)", chosen, kChosenMs]);
  [next leave];
  // the panes of the one before go half a second on: gone before what comes next is timed
  MVPump(0.7);
}

/// The New sheet the first time: it stands at once, then fills with all Google lists for a Mac, about forty images to
/// download beside those here, each with its size, and the disk free. beginSheet slides it in, some 270 ms in a run loop
/// of AppKit's own, about 16 frames, each a pass as a person sees it. What fills it is a pass a person does not feel, as
/// is each after it: the newest systems come at once, those before them a few a pass, and the sheet is fitted once,
/// where all at once and a fit for each part held one pass 71 to 87 ms.
static void checkNewSheet(MVHub *hub) {
  NSWindow *window = hub.room.window;
  NSMutableArray<NSArray<NSNumber *> *> *passes = [NSMutableArray array];
  double shown = longestPass(window, passes, ^{
    [hub poke:@{@"ask": @"emulator"}];
  });
  NSMutableArray *systems = [NSMutableArray array];
  for (int api = 28; api < 72; api++) {
    NSDictionary *fetch = @{@"parts": @[@"an image"],
                            @"bytes": @1.8e9,
                            @"disk": @4.5e9,
                            @"terms": @""};
    NSString *id = [NSString stringWithFormat:@"system-images;android-%d;google_apis;arm64-v8a", api];
    [systems addObject:api < 66 ? @{@"id": id,
                                    @"name": id,
                                    @"models": @[@"pixel_7"],
                                    @"fetch": fetch}
                                : @{@"id": id,
                                    @"name": id,
                                    @"models": @[@"pixel_7"],
                                    @"bytes": @4.5e9}];
  }
  double filled = longestPass(window, NULL, ^{
    [hub show:@{@"choices": @{@"emulator": @{@"models": @[@{@"id": @"pixel_7", @"name": @"Pixel 7"}], @"systems": systems, @"free": @40e9}}}];
  });
  NSUInteger stood = [passes indexOfObjectPassingTest:^BOOL(NSArray<NSNumber *> *pass, __unused NSUInteger at, __unused BOOL *stop) { return pass[0].doubleValue == shown; }];
  MVJudgeTime(@"speed: the New sheet, the first time, stands as a window comes up and fills with forty systems in passes a person does not feel", shown < kStallMs && filled < kOftenMs, [NSString stringWithFormat:@"stood in %.1f ms, its CPU %.1f ms, pass %lu of %lu; filled in %.1f ms, each its longest pass", shown, stood < passes.count ? passes[stood][1].doubleValue : -1, (unsigned long)stood, (unsigned long)passes.count, filled]);
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
}

static void checkHub(void) {
  // the app is up before its hub opens: what starting it costs is not the hub's
  [NSApplication sharedApplication];
  __block MVHub *hub;
  NSDictionary *list30 = @{@"devices": manyDevices(),
                           @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]};
  __block BOOL heard = NO;
  // each pass of the open drawn and committed, the first its init: the longest is what a person feels, and all of them
  // what the window takes to stand whole. The parent's first list, said as it opens, waits for it, in a pass of the open
  double asked = MVNowMs();
  double longest = timed(nil, ^{
    hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
    [hub whenOpen:^{
      [hub show:list30];
      heard = YES;
    }];
  });
  NSWindow *window = [hub valueForKey:@"_window"];
  double listed = INFINITY;
  do {
    BOOL before = heard;
    double pass = timed(window, ^{
      ranOut();
    });
    if (heard && !before) listed = pass;
    longest = MAX(longest, pass);
  } while (MVPassesDue() && MVNowMs() - asked < 2 * kOpenMs);
  double opened = MVNowMs() - asked;
  MVJudgeTime(@"speed: the hub's open holds the main thread no pass a person feels, the parent's first list in it", longest < kOpenPassMs, [NSString stringWithFormat:@"its longest pass %.1f ms, of %.1f ms for the whole", longest, opened]);
  // told again, as a device of the thirty changes and the parent says the whole list
  double again = timed(window, ^{
    [hub show:list30];
  });
  MVJudgeTime(@"speed: the hub opens, and lists thirty devices", opened < kOpenMs && listed < kStallMs && again < kStallMs, [NSString stringWithFormat:@"opened in %.1f ms, listed in %.1f ms, again in %.1f ms", opened, listed, again]);
  // one of the thirty starts, which moves it among those that run, and the parent says the whole list again
  NSMutableArray *started = [list30[@"devices"] mutableCopy];
  NSMutableDictionary *one = [started[9] mutableCopy];
  one[@"state"] = @"running";
  started[9] = one;
  double moved = timed(window, ^{
    [hub show:@{@"devices": started, @"kinds": list30[@"kinds"]}];
  });
  // and its line beneath changes where it stands
  one = [started[9] mutableCopy];
  one[@"detail"] = @"Booted";
  started[9] = one;
  double changed = timed(window, ^{
    [hub show:@{@"devices": started, @"kinds": list30[@"kinds"]}];
  });
  MVJudgeTime(@"speed: one device of thirty changes in the sidebar", moved < kRowMs && changed < kRowMs, [NSString stringWithFormat:@"moved among those that run in %.1f ms, its line changed in %.1f ms", moved, changed]);
  checkRoom(hub);
  MVList *list = [hub valueForKey:@"_list"];
  NSArray<NSNumber *> *steps = scrolled(list);
  double p95 = percentileOf(steps, 0.95), most = percentileOf(steps, 1);
  MVJudgeTime(@"speed: thirty devices scroll a frame a step", steps.count > 10 && p95 < kFrameMs && most < kStallMs, [NSString stringWithFormat:@"%lu steps, p95 %.1f ms, longest %.1f ms", (unsigned long)steps.count, p95, most]);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  NSArray<NSString *> *titles = @[@"Tools", @"AI Clients", @"Help", @"Goals", @"Connect a Phone", @"iPhone 17 Pro 7"];
  Twice places = twice(titles, said, ^double(NSString *title) {
    // the page for a phone is opened by + and by a group's heading, and stands in no row where phones are listed
    if ([title isEqual:titles[4]]) return longestPass(window, NULL, ^{ [hub connectPhone:nil]; });
    NSUInteger at = [list.rows indexOfObjectPassingTest:^BOOL(MVRow *one, __unused NSUInteger i, __unused BOOL *stop) {
      return [one.title isEqual:MVWord(title)] || [one.title isEqual:title];
    }];
    return at == NSNotFound ? INFINITY : longestPass(window, NULL, ^{ list.onSelect(list.rows[at]); });
  });
  double others = 0;
  for (NSString *title in [titles subarrayWithRange:NSMakeRange(1, titles.count - 1)]) others = MAX(others, firstOf(said, title));
  MVJudgeTime(@"speed: each place of the sidebar, and a device, comes within a hitch", others < kFirstMs && places.again < kStallMs, [said componentsJoinedByString:@", "]);
  double tools = firstOf(said, titles[0]);
  MVJudgeTime(@"speed: Tools, the first time, within a pass a person does not feel", tools < kOftenMs, [NSString stringWithFormat:@"%.1f ms, its longest pass", tools]);
  checkNewSheet(hub);
  // the hub's window closed ends the process, as a person's does
  [window orderOut:nil];
}

static void checkPanes(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"speed",
                      @"look": @{@"controls": @[@"home"]}}];
  [window setPicture:CGSizeMake(1206, 2622)];
  // a pane is made as it is first wanted, and closing a window wants none: one never shown started nothing to ask about
  MVCheck(@"panes: a window whose Network pane never showed closes at once, and makes none", [window windowShouldClose:window.nsWindow] && ![window.inspector madePane:MVPaneNetwork], nil);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  NSMutableArray<NSString *> *panes = [NSMutableArray array];
  for (NSInteger pane = 0; pane < MVPanes; pane++)
    if (!MVSendsFrom(pane)) [panes addObject:@(pane).stringValue];
  Twice longest = twice(panes, said, ^double(NSString *pane) {
    return longestPass(window.nsWindow, NULL, ^{
      [window showPane:pane.integerValue];
    });
  });
  MVJudgeTime(@"speed: each pane of the Inspector comes within a hitch", longest.first < kFirstMs && longest.again < kStallMs, [said componentsJoinedByString:@", "]);
  // the two a person meets with most controls, and which held the window longest
  double network = firstOf(said, @(MVPaneNetwork).stringValue), device = firstOf(said, @(MVPaneDevice).stringValue);
  MVJudgeTime(@"speed: the Network and Device panes, the first time, within a pass a person does not feel", network < kOftenMs && device < kOftenMs, [NSString stringWithFormat:@"Network %.1f ms, Device %.1f ms, each its longest pass", network, device]);
  // the Send panel, a window of its own made the first time it is asked for
  double send = longestPass(window.nsWindow, NULL, ^{
    [window showPane:MVPaneLinks];
  });
  MVJudgeTime(@"speed: the Send panel comes up the first time within a pass a person does not feel", send < kStallMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.0f ms)", send, kStallMs]);
  [window.inspector closeSend];
  // a HAR of thousands opened, as a long session's export is: each of its rows' words was folded for a filter of none
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (int i = 0; i < 3000; i++) [many addObject:@{@"id": @(i),
                                                   @"method": i % 4 ? @"GET" : @"POST",
                                                   @"url": [NSString stringWithFormat:@"https://host%d.test/v1/items/%d", i % 30, i],
                                                   @"status": @(i % 50 ? 200 : 500),
                                                   @"ms": @(i % 300)}];
  [window showPane:MVPaneNetwork];
  MVNetworkPane *pane = window.inspector.network;
  // in the Network window, where its requests are listed
  [pane openWindow:YES];
  double har = longestPass(pane.home, NULL, ^{
    [pane show:@{@"op": @"network", @"har": @"large.har", @"entries": many}];
  });
  // its rows are made off the main thread and come in a pass of their own, which counts as well
  for (int i = 0; i < 2000 && pane.rows.count < many.count; i++) {
    usleep(1000);
    har = MAX(har, timed(pane.home, ^{
                ranOut();
              }));
  }
  NSUInteger listed = pane.rows.count;
  // a capture of 5,000: what a person does to it, each by its own budget, what was measured and a fifth more, to the
  // next whole millisecond. In 21 runs one opened beside the list 44.3 to 52.3 ms, grouped by host 39.0 to 46.9 and by
  // time 25.8 to 30.5. In a window that is key, as a person's is and a click makes it: its body's shape clicked 14.2 to
  // 14.9 in 3 runs, and two compared 28.2 to 45.7 in 9; in one never key, its shape chosen by a call 3.6 to 4.3 and two
  // compared 26.7 to 31.2
  const double openedMs = 63, shapeMs = 18, comparedMs = 55, byHostMs = 57, byTimeMs = 37;
  NSString *passes = nil;
  NSDictionary<NSString *, NSNumber *> *took = MVNetworkManyTimes(pane, &passes);
  NSString * (^stood)(NSString *, double) = ^(NSString *key, double budget) {
    return [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.0f ms)", took[key].doubleValue, budget];
  };
  MVJudgeTime(@"speed: with 5,000 requests, one opened beside the list", took[@"opened"].doubleValue < openedMs && took[@"came"].boolValue, [stood(@"opened", openedMs) stringByAppendingFormat:@"; chosen %.1f, its parts %.1f, its answer clicked %.1f ms%@", took[@"chosen"].doubleValue, took[@"parts"].doubleValue, took[@"answer"].doubleValue, took[@"came"].boolValue ? @"" : @", not chosen"]);
  MVJudgeTime(@"speed: with 5,000 requests, a JSON body read as its shape", took[@"shape"].doubleValue < shapeMs && took[@"shapeCame"].boolValue, [stood(@"shape", shapeMs) stringByAppendingString:took[@"shapeCame"].boolValue ? @"" : @", not chosen"]);
  // a key's press, as Space gives one: the answer's own work, AppKit's wait as it shows it left out (at kStallMs), 6.4 to
  // 9.3 ms in 10 runs, a fifth more; the longest the shape's keeps the main thread awake, 14.2 x 1.2 held to a press's 16
  const double pressMs = 12, shapePressMs = 16;
  MVJudgeTime(@"speed: with 5,000 requests, the answer chosen by a key's press, the app's own work in it", took[@"pressed"].doubleValue < pressMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms), AppKit's wait as it shows the press left out", took[@"pressed"].doubleValue, pressMs]);
  MVJudgeTime(@"speed: with 5,000 requests, the shape chosen by a key's press, the longest the main thread stays awake in it", took[@"shapeAwake"].doubleValue < shapePressMs, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms), its own work %.1f ms in all", took[@"shapeAwake"].doubleValue, shapePressMs, took[@"shapePressed"].doubleValue]);
  MVJudgeTime(@"speed: with 5,000 requests, two compared in the card", took[@"compared"].doubleValue < comparedMs && took[@"comparedRows"].integerValue > 40, [stood(@"compared", comparedMs) stringByAppendingFormat:@"; %@ rows; passes: %@", took[@"comparedRows"], passes]);
  MVJudgeSettingsSized(took);
  MVJudgeTime(@"speed: with 5,000 requests, the list grouped by host and back", took[@"byHost"].doubleValue < byHostMs && took[@"byTime"].doubleValue < byTimeMs, [NSString stringWithFormat:@"by host %.1f ms (budget %.0f ms), by time %.1f ms (budget %.0f ms)", took[@"byHost"].doubleValue, byHostMs, took[@"byTime"].doubleValue, byTimeMs]);
  // the card a request opens on, made in a pass after a capture's first rows show, ahead of the first opened, in a
  // window of its own after those timed in this one: come and gone, it leaves this one where a button pressed by a test
  // draws its press, held a tenth of a second. Its own budget, as above: in 10 runs its pass took 4.0 to 7.3 ms and 2.8
  // to 7.8 in 50 makings, and the process held 0.1 to 0.6 MB more
  const double aheadMs = 10, aheadMb = 1;
  NSDictionary<NSString *, NSNumber *> *ahead = MVNetworkCardAhead();
  double grew = ahead[@"afterMb"].doubleValue - ahead[@"beforeMb"].doubleValue;
  MVJudgeTime(@"speed: a capture's first rows shown, the card a request opens on made in a pass of its own", ahead[@"made"].boolValue && ahead[@"ms"].doubleValue < aheadMs && grew < aheadMb, [NSString stringWithFormat:@"%.1f ms (budget %.0f ms), %.1f MB more (budget %.0f MB), %.1f MB before", ahead[@"ms"].doubleValue, aheadMs, grew, aheadMb, ahead[@"beforeMb"].doubleValue]);
  [pane leaveHome];
  MVJudgeTime(@"speed: a HAR of 3,000 requests lists within a hitch", listed == many.count && har < kStallMs, [NSString stringWithFormat:@"%.1f ms, its longest pass; %lu rows", har, (unsigned long)listed]);
  // a device's own window closed ends the process too
  [window.nsWindow orderOut:nil];
}

/// Every key a person presses passes the arrow keys' monitor first, which reads the key and lets it by: nothing to feel.
void MVCheckArrowCost(void) {
  NSString *said = @"";
  double each = MVArrowKeyCost(&said);
  MVJudgeTime(@"speed: a key passes the arrow keys' monitor in under a microsecond", each < kMonitorNs, said);
}

/// Every menu of the hub read as a person opens it, and a device chosen by ⌘ and its number, with no pass of the main
/// thread they would feel.
static void checkMenus(void) {
  NSString *said = @"";
  double held = MVMenuHold(&said);
  MVJudgeTime(@"speed: every menu of the hub read, and a device chosen by its number, each in one pass under 100 ms", held < kMenuMs, said);
}

/// A first run's empty room: a hub opened with nothing listed, its welcome standing a pass after the list with its steps,
/// each pass drawn, the longest of them what a person feels. The welcome is made only on a first run, in passes of its
/// own after the hub's first show, which stays as `checkHub` times it.
static void checkWelcome(void) {
  MVResetFirstRun();
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  [window displayIfNeeded];
  [hub welcomeOnce];
  double shown = longestPass(window, NULL, ^{
    [hub show:@{@"devices": @[],
                @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
  });
  BOOL stood = hub.welcomePage != nil;
  MVResetFirstRun();
  MVJudgeTime(@"speed: a first run's empty room, its welcome standing, the first time within a pass a person does not feel", stood && shown < kWelcomeMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (budget %.0f ms), the welcome stood %d", shown, kWelcomeMs, stood]);
  [window orderOut:nil];
}

void MVCheckSpeed(void) {
  checkHub();
  checkWelcome();
  checkPanes();
  MVCheckDesignSpeed();
  MVCheckActivitySpeed();
  MVCheckDeviceSpeed();
  MVCheckNetworkPhoneSpeed();
  MVCheckPerfSpeed();
  MVCheckFlowSpeed();
  MVCheckSettingsSpeed();
  MVCheckPanesSpeed();
  MVCheckArrowCost();
  checkMenus();
  MVCheckPressSpeed();
}
