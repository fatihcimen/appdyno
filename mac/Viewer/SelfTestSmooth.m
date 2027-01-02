// How smoothly the hub moves as a person moves it: its sidebar scrolled with ten devices and with thirty, a search typed
// a letter at a time, the window made smaller and larger a step at a time with a device in its room, the Inspector
// opening and closing, a place coming in. Each is timed a pass of the main thread at a time, from its wake to the end of
// its commit, as a display's frame waits on it, and judged by the main thread's CPU time in it, its length said beside
// it: a hub kept behind is an app that never comes forward, which macOS runs at the default priority, where a pass waits
// for a core a person's app would have. Judged as the other times are (MVJudgeTime), said everywhere else.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Words.h"

/// A display's frame at 60 Hz: a pass longer than this is a frame the glass shows late.
static const double kFrame = 1000.0 / 60;
/// A pass a person sees as a hitch.
static const double kHitch = 50;
/// Where these miss it, each is held where it was measured at a load under 10, a tenth more, and may only come down, its
/// cause as a sample of it shows: the letters that narrow the list most take most of its rows away, which the table fades
/// out (15.6 to 18.4 ms at loads of 5 to 7, with its cells kept, which took the median letter from 7.6 to 12.2 to 5.9 to
/// 10.2; the list reloaded whole instead took 41 to 49).
static const double kLetterHeldMs = 22;
/// A trackpad's step, in points, and a window edge's step as a person drags it.
static const double kScrollPoints = 12, kResizePoints = 24;
/// The longest a pass may hold the main thread as a window opens, and the welcome's movie with what comes before it.
static const double kHeld = 100, kWelcomeSeconds = 4;

/// Passes of the main thread, each by the main thread's CPU time in it, which is judged, and by its length.
typedef struct {
  NSMutableArray<NSNumber *> *cpu, *wall;
} Times;

static Times noTimes(void) {
  return (Times){[NSMutableArray array], [NSMutableArray array]};
}

/// Those of `from` from its `first` on, kept in `into`.
static void keep(Times into, Times from, NSUInteger first) {
  if (first >= from.cpu.count) return;
  NSRange rest = NSMakeRange(first, from.cpu.count - first);
  [into.cpu addObjectsFromArray:[from.cpu subarrayWithRange:rest]];
  [into.wall addObjectsFromArray:[from.wall subarrayWithRange:rest]];
}

static double cpuMs(void) {
  return clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6;
}

/// `act` and then `rest`, a pass of the main thread at a time, from its wake to the end of its commit: in the app's modes
/// and in the one AppKit moves a sheet in, a run loop of its own inside the act that brings it, a frame a pass.
static Times cut(void (^act)(void), void (^rest)(void)) {
  Times t = noTimes();
  __block double woke = MVNowMs(), wokeCpu = cpuMs();
  void (^slept)(void) = ^{
    if (woke > 0) {
      [t.cpu addObject:@(cpuMs() - wokeCpu)];
      [t.wall addObject:@(MVNowMs() - woke)];
    }
    woke = 0;
  };
  CFRunLoopObserverRef wake = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopAfterWaiting, YES, LONG_MIN, ^(__unused CFRunLoopObserverRef o, __unused CFRunLoopActivity a) {
    woke = MVNowMs();
    wokeCpu = cpuMs();
  });
  CFRunLoopObserverRef sleep = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopBeforeWaiting, YES, LONG_MAX, ^(__unused CFRunLoopObserverRef o, __unused CFRunLoopActivity a) {
    slept();
  });
  NSArray *modes = @[(__bridge NSString *)kCFRunLoopCommonModes, @"_NSMoveTimerRunLoopMode"];
  for (NSString *mode in modes) {
    CFRunLoopAddObserver(CFRunLoopGetMain(), wake, (__bridge CFStringRef)mode);
    CFRunLoopAddObserver(CFRunLoopGetMain(), sleep, (__bridge CFStringRef)mode);
  }
  act();
  rest();
  // and the pass `rest` ends in, its run loop not back to sleep: held through its end, it was lost whatever it held
  slept();
  for (NSString *mode in modes) {
    CFRunLoopRemoveObserver(CFRunLoopGetMain(), wake, (__bridge CFStringRef)mode);
    CFRunLoopRemoveObserver(CFRunLoopGetMain(), sleep, (__bridge CFStringRef)mode);
  }
  CFRelease(wake);
  CFRelease(sleep);
  return t;
}

/// Every pass of the main thread from `act` until `seconds` have run, the act's own first: the first is what a person
/// waits on to see what they did, and those after are what it animates.
static Times passes(double seconds, void (^act)(void)) {
  // one pass at the least, which is where AppKit lays out, draws and commits what the act changed
  return cut(act, ^{
    MVPump(MAX(seconds, 0.001));
  });
}

static double at(NSArray<NSNumber *> *values, double p) {
  NSArray<NSNumber *> *sorted = [values sortedArrayUsingSelector:@selector(compare:)];
  return sorted.count ? sorted[MIN(sorted.count - 1, (NSUInteger)(sorted.count * p))].doubleValue : -1;
}

static NSString *spread(Times t) {
  return [NSString stringWithFormat:@"%lu, p50 %.1f, p95 %.1f, longest %.1f ms of the main thread's CPU (wall p50 %.1f, p95 %.1f, longest %.1f)", (unsigned long)t.cpu.count, at(t.cpu, 0.5), at(t.cpu, 0.95), at(t.cpu, 1), at(t.wall, 0.5), at(t.wall, 0.95), at(t.wall, 1)];
}

double MVLongestPassMs(NSMutableArray<NSArray<NSNumber *> *> *_Nullable passes, void (^act)(void), void (^rest)(void)) {
  Times t = cut(act, rest);
  for (NSUInteger i = 0; passes && i < t.wall.count; i++) [passes addObject:@[t.wall[i], t.cpu[i]]];
  return at(t.wall, 1);
}

double MVLongestHold(double seconds, void (^act)(void), NSString *_Nullable __autoreleasing *_Nullable said) {
  Times t = passes(seconds, act);
  if (said) *said = spread(t);
  return at(t.cpu, 1);
}

/// The main thread held `ms` of its CPU, as a pass that keeps it does.
static void hold(double ms) {
  for (double until = cpuMs() + ms; cpuMs() < until;) continue;
}

/// The ruler itself: a pass held through the end of what is timed, its run loop never back to sleep, is counted.
static void checkLastPass(void) {
  NSString *said = nil;
  // a pass a timer starts after the pump's first sleep, held till past the pump's end
  double held = MVLongestHold(0.1, ^{ [NSTimer scheduledTimerWithTimeInterval:0.02 repeats:NO block:^(__unused NSTimer *timer) { hold(150); }]; }, &said);
  MVCheck(@"smooth: a pass that holds the main thread 150 ms through the end of what is timed is counted, its run loop never back to sleep", held >= 150, said);
}

/// Of each act's passes, the first, as the frame that shows the act.
static Times firsts;

/// The first of an act's passes, kept in `into`.
static void keepFirst(Times into, Times each) {
  if (!each.cpu.count) return;
  [into.cpu addObject:each.cpu[0]];
  [into.wall addObject:each.wall[0]];
}

static void step(void (^act)(void)) {
  keepFirst(firsts, passes(0, act));
}

/// Names a person meets, many of them alike, as a Mac with many simulators and emulators lists them.
static NSArray<NSDictionary *> *devicesOf(int count) {
  NSArray<NSString *> *names = @[@"iPhone 17 Pro (iOS 27.2)", @"iPhone 17 (iOS 27.2)", @"iPad Air 13-inch (M3) (iOS 27.2)", @"Pixel 9 API 36", @"Medium Phone API 35", @"iPhone 16e (iOS 26.4)"];
  NSMutableArray *devices = [NSMutableArray array];
  for (int i = 0; i < count; i++) {
    NSString *name = names[i % names.count], *id = [NSString stringWithFormat:@"device-%02d", i];
    BOOL android = [name containsString:@"API"];
    [devices addObject:@{@"id": id,
                         @"serial": id,
                         @"kind": android ? @"emulator" : @"simulator",
                         @"platform": android ? @"android" : @"ios",
                         @"state": i % 5 ? @"stopped" : @"running",
                         @"name": [name stringByReplacingOccurrencesOfString:@" (" withString:[NSString stringWithFormat:@" %d (", i] options:0 range:NSMakeRange(0, MIN(name.length, (NSUInteger)12))],
                         @"detail": @"",
                         @"mirrored": @NO}];
  }
  return devices;
}

static void listOf(MVHub *hub, int count) {
  [hub show:@{@"devices": devicesOf(count),
              @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
  MVPump(0.3);
}

static void checkScroll(MVHub *hub) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  double worstP95 = 0, worst = 0;
  for (NSNumber *count in @[@10, @30]) {
    listOf(hub, count.intValue);
    MVList *list = [hub valueForKey:@"_list"];
    NSClipView *clip = list.contentView;
    double end = MAX(0, NSHeight(list.documentView.frame) - NSHeight(clip.bounds));
    firsts = noTimes();
    for (int way = 0; way < 2; way++)
      for (double y = 0; y <= end; y += kScrollPoints) {
        double to = way ? end - y : y;
        step(^{
          [clip scrollToPoint:NSMakePoint(0, to)];
          [list reflectScrolledClipView:clip];
        });
      }
    worstP95 = MAX(worstP95, at(firsts.cpu, 0.95));
    worst = MAX(worst, at(firsts.cpu, 1));
    [said addObject:[NSString stringWithFormat:@"%@ devices, %.0f points to scroll: %@", count, end, spread(firsts)]];
  }
  MVJudgeTime(@"smooth: the sidebar scrolls a frame a step, with ten devices and with thirty", worstP95 < kFrame && worst < kHitch, [said componentsJoinedByString:@"; "]);
}

/// A key as the keyboard sends it, to what has the window's keyboard: the search field's editor, as a person types.
static void typeKey(NSWindow *window, NSString *key) {
  NSEvent *e = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber context:nil characters:key charactersIgnoringModifiers:key isARepeat:NO keyCode:0];
  [window sendEvent:e];
}

static void checkSearch(MVHub *hub) {
  listOf(hub, 30);
  NSWindow *window = hub.room.window;
  NSSearchField *search = [hub valueForKey:@"_search"];
  [window makeFirstResponder:search];
  MVList *list = [hub valueForKey:@"_list"];
  NSTableView *table = list.documentView;
  // a row of the list shown before the search, which the search takes away and its end brings back: the last device
  NSInteger shown = (NSInteger)[list.rows indexOfObject:hub.deviceRows.lastObject];
  [table scrollRowToVisible:shown];
  MVPump(0.2);
  NSView *before = [table viewAtColumn:0 row:shown makeIfNecessary:NO];
  NSString *beforeKey = list.rows[(NSUInteger)shown].key;
  firsts = noTimes();
  Times after = noTimes();
  NSString *words = @"pixel 9";
  for (NSUInteger i = 0; i < words.length; i++) {
    Times each = passes(0.3, ^{
      typeKey(window, [words substringWithRange:NSMakeRange(i, 1)]);
    });
    keepFirst(firsts, each);
    keep(after, each, 1);
  }
  BOOL typed = [search.stringValue isEqual:words];
  NSString *detail = [NSString stringWithFormat:@"typed \"%@\": each letter in its field %@; the list by it, and what moves, %@", search.stringValue, spread(firsts), spread(after)];
  MVCheck(@"smooth: a search typed a letter at a time reaches the field and narrows the list", typed && [[hub valueForKey:@"_list"] rows].count < 30, detail);
  MVJudgeTime(@"smooth: a search typed a letter at a time shows most letters within a frame", at(firsts.cpu, 0.5) < kFrame && at(firsts.cpu, 1) < kLetterHeldMs && at(after.cpu, 1) < kFrame, [NSString stringWithFormat:@"%@; the longest letter held above budget (budget %.1f ms) at %.0f ms", detail, kFrame, kLetterHeldMs]);
  search.stringValue = @"";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:search];
  MVPump(0.3);
  NSUInteger back = [[list.rows valueForKey:@"key"] indexOfObject:beforeKey];
  NSView *again = nil;
  if (back != NSNotFound) {
    [table scrollRowToVisible:(NSInteger)back];
    MVPump(0.2);
    again = [table viewAtColumn:0 row:(NSInteger)back makeIfNecessary:NO];
  }
  // the list at its top again, as the search found it: a place chosen after, the list scrolled to its end, scrolled it
  // back in the place's pass
  [table scrollRowToVisible:0];
  MVPump(0.2);
  MVCheck(@"list: a row the search took away comes back with the cell made for it", before && again == before, [NSString stringWithFormat:@"%@ then %@", before.className, again == before ? @"the same" : @"another"]);
}

/// The hub with a device standing in its room and its Inspector open, made smaller a step at a time and then larger, as a
/// person drags its corner.
static void checkResize(MVHub *hub) {
  NSWindow *window = hub.room.window;
  NSRect was = window.frame;
  double wide = 1600, high = 1000, least = window.contentMinSize.width, low = window.contentMinSize.height;
  firsts = noTimes();
  for (int way = 0; way < 2; way++)
    for (double d = 0; wide - d >= least; d += kResizePoints) {
      double w = way ? least + d : wide - d, h = MAX(low, high - (wide - w) / 2);
      step(^{
        [window setFrame:NSMakeRect(NSMinX(was), NSMaxY(was) - h, w, h) display:YES];
      });
    }
  MVJudgeTime(@"smooth: the hub resized a step at a time with a device in its room, a frame a step", at(firsts.cpu, 0.95) < kFrame && at(firsts.cpu, 1) < kHitch, [NSString stringWithFormat:@"%@, %.0f to %.0f points wide", spread(firsts), wide, least]);
  [window setFrame:was display:YES];
  MVPump(0.2);
}

/// An act that animates: its passes over the animation's time, kept in `all`.
static NSString *animated(NSString *name, double seconds, Times all, void (^act)(void)) {
  Times each = passes(seconds, act);
  int over = 0;
  for (NSNumber *ms in each.cpu) over += ms.doubleValue > kFrame;
  keep(all, each, 0);
  return [NSString stringWithFormat:@"%@: %lu passes, %d over a frame, longest %.1f ms of CPU (wall %.1f)", name, (unsigned long)each.cpu.count, over, at(each.cpu, 1), at(each.wall, 1)];
}

static void clear(Times t) {
  [t.cpu removeAllObjects];
  [t.wall removeAllObjects];
}

static void checkMotion(MVHub *hub, MVWindow *room) {
  Times all = noTimes();
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (int turn = 0; turn < 4; turn++)
    [said addObject:animated(room.inspecting ? @"the Inspector closes" : @"the Inspector opens", 0.6, all, ^{
            [room perform:@"inspector"];
          })];
  MVJudgeTime(@"smooth: the Inspector opens and closes a frame a pass", at(all.cpu, 0.95) < kFrame && at(all.cpu, 1) < kHitch, [NSString stringWithFormat:@"%@; all %@", [said componentsJoinedByString:@"; "], spread(all)]);
  clear(all);
  [said removeAllObjects];
  // a sheet and a popover come and go as AppKit animates them
  NSWindow *window = hub.room.window;
  [said addObject:animated(@"the New sheet comes", 0.5, all, ^{
          [hub ask:@"simulator"];
        })];
  [said addObject:animated(@"and goes", 0.5, all, ^{
          [window endSheet:window.attachedSheet];
        })];
  NSButton *status = [room.bar buttonNamed:@"status"];
  for (NSString *how in @[@"the numbers' popover comes", @"and goes"])
    [said addObject:animated(how, 0.5, all, ^{
            [room control:status];
          })];
  // the New sheet's parts, their layout, its window and its coming a pass each: all in one held a pass 42 to 51 ms
  MVJudgeTime(@"smooth: a sheet and a popover come and go a frame a pass", status && at(all.cpu, 0.95) < kFrame && at(all.cpu, 1) < kHitch, [NSString stringWithFormat:@"%@; all %@; budget %.0f ms", [said componentsJoinedByString:@"; "], spread(all), kHitch]);
  clear(all);
  [said removeAllObjects];
  MVList *list = MVHubListOf(hub, MVWord(@"Help"));
  for (NSString *title in @[@"Help", @"Tests", @"AI Clients"])
    for (MVRow *row in list.rows)
      if ([row.title isEqual:MVWord(title)]) [said addObject:animated(title, 0.4, all, ^{
                                                     list.onSelect(row);
                                                   })];
  // what a page holds past its first screen comes a part a pass after: whole in one, Help's held it 66 ms
  MVJudgeTime(@"smooth: a place comes in within a hitch the first time", at(all.cpu, 1) < kHitch, [NSString stringWithFormat:@"%@; budget %.0f ms", [said componentsJoinedByString:@"; "], kHitch]);
}

/// The welcome with its movie, as Help plays it: its page made and put in the room in the passes after the one that asks
/// for it, then the dragon's moment, which the main thread only starts. `kHeld` is the tenth of a second past which a
/// person feels a window held; the passes after the first are said beside it.
static void checkWelcome(MVHub *hub, NSString *_Nullable fixtures) {
  NSString *name = @"smooth: the welcome stands with its movie and holds no pass a tenth of a second";
  NSURL *movie = MVTestWelcomeMovie(fixtures);
  if (!movie) return MVSkip(name, @"no movie beside the fixtures");
  MVWelcomeMovie(movie);
  Times all = noTimes();
  NSString *said = animated(@"the welcome stands, and its movie runs to its end", kWelcomeSeconds, all, ^{
    [hub openWelcome:nil];
  });
  [hub skipWelcome:nil];
  MVPump(0.2);
  MVWelcomeMovie(nil);
  MVJudgeTime(name, at(all.cpu, 1) < kHeld, [NSString stringWithFormat:@"%@; all %@; budget %.0f ms", said, spread(all), kHeld]);
}

void MVCheckSmooth(NSString *fixtures) {
  [NSApplication sharedApplication];
  MVHub *hub = MVOpenHub(NO);
  [hub.room.window displayIfNeeded];
  // once the app and a window are: with no app, a pump takes no event and runs no timer, and spins its time through
  checkLastPass();
  checkScroll(hub);
  checkSearch(hub);
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  [room configure:@{@"title": @"smooth",
                    @"stage": @"smooth",
                    @"look": @{@"controls": @[@"home"]}}];
  [room setPicture:CGSizeMake(1206, 2622)];
  MVPump(0.5);
  checkResize(hub);
  checkMotion(hub, room);
  checkWelcome(hub, fixtures);
  [room leave];
  [hub.room.window orderOut:nil];
}
