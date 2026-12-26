// What a test run times in a real window, as JSON lines to the file APPDYNO_VIEWER_PROBE names:
//   {"e":"f"}     a frame: handed by its source (h), given to the layer (sh) and committed (c), both at once on its
//                 source's thread, with nothing to commit, or, one of a new size, on the main thread as its pass ended,
//                 the display's tick that took it (t) and the time that tick shows it (v); `sup`
//                 when a later frame of the
//                 same device took that tick, so it was never on the glass. A stream's has its arrival (in) and the
//                 device's capture to arrival (cap)
//   {"e":"busy"}  the main thread awake this long at once, from 17 ms, and its CPU time in that span (cpu)
//   {"e":"in"}    a person's touch, key or button, as the window sent it
//   {"e":"mk"}    the frame `mark` waited for arrived
//   {"e":"ui"}    an action, from its start (at) to the end of the main thread's pass (idle) and the tick after (v)
//   {"e":"hz"}    the display's ticks in the last second
// Times are ms on MVNowMs's clock. The tick is the display link's output time: when the frame goes to the glass, at the
// earliest. In the test build only, as every SelfTest file is.
#import "Viewer.h"
#import <libproc.h>
#import <mach/mach_time.h>
#import <os/lock.h>

/// Long enough to be a dropped frame at 60 Hz: the shortest span written.
static const double kBusyMs = 17;
/// Captures waiting for their picture: a stream holds at most a few in flight.
enum { kArrivals = 64 };

static FILE *gFile;
static dispatch_queue_t gWrite;
static os_unfair_lock gLock = OS_UNFAIR_LOCK_INIT;
static double gMsPerTick;
// the main thread's only
static double gAwakeAt;
/// The main thread's CPU time as its pass began: a window kept behind, an app that can never come forward, runs it at the
/// default priority, and on a Mac whose cores are taken it waits for one within a pass.
static double gCpuAt;

static double threadCpuMs(void) {
  return clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6;
}
static NSMutableArray<NSMutableDictionary *> *gPass, *gActions;
// under gLock
static NSMutableArray<NSMutableDictionary *> *gCommitted, *gActed;
static NSMutableDictionary<NSNumber *, NSArray<NSNumber *> *> *gArrivals;
static int gTicks;
static double gSecondAt;

static void writeLine(NSDictionary *line) {
  dispatch_async(gWrite, ^{
    NSData *data = [NSJSONSerialization dataWithJSONObject:line options:0 error:NULL];
    if (!data) return;
    fwrite(data.bytes, 1, data.length, gFile);
    fputc('\n', gFile);
    // a viewer may be killed, and what it timed is still read
    fflush(gFile);
  });
}

static double hostMs(uint64_t hostTime) {
  return hostTime * gMsPerTick;
}

/// Each device's frames since the last tick: the last of each is what the glass shows, and those before it never were.
static CVReturn onTick(__unused CVDisplayLinkRef link, const CVTimeStamp *now, const CVTimeStamp *output, __unused CVOptionFlags flags, __unused CVOptionFlags *out, __unused void *context) {
  @autoreleasepool {
    double at = hostMs(now->hostTime), shown = hostMs(output->hostTime);
    NSMutableArray *frames = [NSMutableArray array], *actions = [NSMutableArray array];
    os_unfair_lock_lock(&gLock);
    for (NSMutableDictionary *f in [gCommitted copy])
      if ([f[@"c"] doubleValue] <= at) {
        [frames addObject:f];
        [gCommitted removeObject:f];
      }
    for (NSMutableDictionary *a in [gActed copy])
      if ([a[@"idle"] doubleValue] <= at) {
        [actions addObject:a];
        [gActed removeObject:a];
      }
    gTicks++;
    BOOL second = at - gSecondAt >= 1000;
    int ticks = gTicks;
    if (second) {
      gTicks = 0;
      gSecondAt = at;
    }
    os_unfair_lock_unlock(&gLock);
    NSMutableDictionary<NSString *, NSMutableDictionary *> *last = [NSMutableDictionary dictionary];
    for (NSMutableDictionary *f in frames) {
      last[f[@"st"]][@"sup"] = @YES;
      last[f[@"st"]] = f;
      f[@"t"] = @(at);
      f[@"v"] = @(shown);
    }
    for (NSMutableDictionary *f in frames) writeLine(f);
    for (NSMutableDictionary *a in actions) {
      a[@"v"] = @(shown);
      writeLine(a);
    }
    if (second) writeLine(@{@"e": @"hz",
                            @"n": @(ticks),
                            @"at": @(at)});
  }
  return kCVReturnSuccess;
}

/// The end of a pass of the main thread is when what it gave the layers is committed: they are on their way to a tick.
static void onSleep(__unused CFRunLoopObserverRef observer, CFRunLoopActivity activity, __unused void *info) {
  double now = MVNowMs();
  // a run ends to hand an event to the app, which handles it outside any run, and lays out and draws what it did as the
  // next run sleeps: the main thread is awake from that end, or from its wake before it, until then
  if (activity == kCFRunLoopExit) {
    if (gAwakeAt <= 0) {
      gAwakeAt = now;
      gCpuAt = threadCpuMs();
    }
  } else {
    if (gAwakeAt > 0 && now - gAwakeAt >= kBusyMs) writeLine(@{@"e": @"busy",
                                                               @"at": @(gAwakeAt),
                                                               @"ms": @(now - gAwakeAt),
                                                               @"cpu": @(threadCpuMs() - gCpuAt)});
    gAwakeAt = 0;
  }
  if (!gPass.count && !gActions.count) return;
  for (NSMutableDictionary *f in gPass) f[@"c"] = @(now);
  for (NSMutableDictionary *a in gActions) a[@"idle"] = @(now);
  os_unfair_lock_lock(&gLock);
  [gCommitted addObjectsFromArray:gPass];
  [gActed addObjectsFromArray:gActions];
  os_unfair_lock_unlock(&gLock);
  [gPass removeAllObjects];
  [gActions removeAllObjects];
}

static void onWake(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity, __unused void *info) {
  gAwakeAt = MVNowMs();
  gCpuAt = threadCpuMs();
}

/// When this process began, on MVNowMs's clock.
static double startedMs(pid_t pid) {
  struct proc_bsdinfo info;
  if (proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, sizeof info) != sizeof info) return -1;
  struct timeval wall;
  gettimeofday(&wall, NULL);
  double ago = (wall.tv_sec - (double)info.pbi_start_tvsec) * 1000 + (wall.tv_usec - (double)info.pbi_start_tvusec) / 1000;
  return MVNowMs() - ago;
}

void MVProbeStart(void) {
  const char *path = getenv("APPDYNO_VIEWER_PROBE");
  if (!path || !*path) return;
  gFile = fopen(path, "a");
  if (!gFile) return;
  mach_timebase_info_data_t base;
  mach_timebase_info(&base);
  gMsPerTick = (double)base.numer / base.denom / 1e6;
  gWrite = dispatch_queue_create("appdyno.probe", DISPATCH_QUEUE_SERIAL);
  gPass = [NSMutableArray array];
  gActions = [NSMutableArray array];
  gCommitted = [NSMutableArray array];
  gActed = [NSMutableArray array];
  gArrivals = [NSMutableDictionary dictionary];
  // the clock that counts sleep too, at the same moment: a reader's own, as Node's hrtime is, apart by every sleep since boot
  writeLine(@{@"e": @"start",
              @"at": @(MVNowMs()),
              @"continuous": @(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) / 1e6),
              @"pid": @(getpid()),
              @"began": @(startedMs(getpid())),
              @"parentBegan": @(startedMs(getppid()))});
  // before anything of the pass, and after Core Animation's commit at its end
  CFRunLoopObserverRef wake = CFRunLoopObserverCreate(NULL, kCFRunLoopAfterWaiting, YES, LONG_MIN, onWake, NULL);
  CFRunLoopObserverRef sleep = CFRunLoopObserverCreate(NULL, kCFRunLoopBeforeWaiting | kCFRunLoopExit, YES, LONG_MAX, onSleep, NULL);
  CFRunLoopAddObserver(CFRunLoopGetMain(), wake, kCFRunLoopCommonModes);
  CFRunLoopAddObserver(CFRunLoopGetMain(), sleep, kCFRunLoopCommonModes);
  CVDisplayLinkRef link = NULL;
  if (CVDisplayLinkCreateWithActiveCGDisplays(&link) == kCVReturnSuccess) {
    CVDisplayLinkSetOutputCallback(link, onTick, NULL);
    CVDisplayLinkStart(link);
  }
}

void MVProbeArrived(MVStats *stats, double capturedMs, double captureLatencyMs) {
  if (!gFile) return;
  double now = MVNowMs();
  os_unfair_lock_lock(&gLock);
  if (gArrivals.count >= kArrivals) [gArrivals removeAllObjects];
  gArrivals[@(capturedMs)] = @[@(now), @(captureLatencyMs)];
  os_unfair_lock_unlock(&gLock);
  (void)stats;
}

void MVProbeShown(MVStats *stats, CVImageBufferRef _Nullable image, double handedMs, double takenMs) {
  if (!gFile) return;
  NSMutableDictionary *frame = [@{@"e": @"f",
                                  @"st": stats.stage ?: @"",
                                  @"src": stats.source ?: @"",
                                  @"h": @(handedMs),
                                  @"sh": @(takenMs >= 0 ? takenMs : MVNowMs())} mutableCopy];
  NSNumber *captured = image ? CFBridgingRelease(CVBufferCopyAttachment(image, MVCapturedAt, NULL)) : nil;
  if (captured) {
    os_unfair_lock_lock(&gLock);
    NSArray<NSNumber *> *arrival = gArrivals[captured];
    [gArrivals removeObjectForKey:captured];
    os_unfair_lock_unlock(&gLock);
    if (arrival) {
      frame[@"in"] = arrival[0];
      frame[@"cap"] = arrival[1];
    }
  }
  if (takenMs < 0) return [gPass addObject:frame];
  // a display layer shows what it is given at the next tick, with no pass of the main thread to wait for
  frame[@"c"] = @(takenMs);
  os_unfair_lock_lock(&gLock);
  [gCommitted addObject:frame];
  os_unfair_lock_unlock(&gLock);
}

void MVProbeMarked(MVStats *stats) {
  if (gFile) writeLine(@{@"e": @"mk",
                         @"st": stats.stage ?: @"",
                         @"at": @(MVNowMs())});
}

void MVProbeEmitted(NSDictionary *message) {
  if (!gFile) return;
  NSString *op = message[@"op"];
  BOOL down = ([op isEqual:@"touch"] && [message[@"p"] intValue] == 0) || ([op isEqual:@"key"] && [message[@"state"] intValue] == 1) || [op isEqual:@"text"] || [op isEqual:@"button"];
  if (down) writeLine(@{@"e": @"in",
                        @"op": op,
                        @"st": message[@"stage"] ?: @"",
                        @"at": @(MVNowMs())});
}

void MVProbeAction(id what, double sinceMs) {
  if (!gFile) return;
  dispatch_block_t add = ^{
    [gActions addObject:[@{@"e": @"ui",
                           @"w": what,
                           @"at": @(sinceMs)} mutableCopy]];
  };
  if (NSThread.isMainThread) add();
  else dispatch_async(dispatch_get_main_queue(), add);
}
