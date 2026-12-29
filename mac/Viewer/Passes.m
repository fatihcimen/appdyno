// Each part in a pass of the main thread of its own, and whether one is still to come.
#import "Passes.h"
#import <AppKit/AppKit.h>

/// What the last pass changed took this much of the main thread to lay out and draw: the step has the next one.
static const double kDrawnCpuMs = 2;

/// The runs of steps under way, each until its last step came.
static NSUInteger gDue;

BOOL MVPassesDue(void) {
  return gDue > 0;
}

/// Whether what stood changed in the app's windows is only now laid out and drawn. AppKit does it at the screen's next
/// refresh where it did so in this one already: the steps of a long file's list then came and went before it, and what all
/// three changed was one pass of 82 to 107 ms.
static BOOL drewNow(void) {
  double from = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6;
  for (NSWindow *window in NSApp.windows)
    if (window.isVisible) [window displayIfNeeded];
  return clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6 - from >= kDrawnCpuMs;
}

/// The steps from the first on, each after the next sleep; `drawn`, what was changed before the first has been drawn.
static void inPasses(NSArray<dispatch_block_t> *steps, BOOL drawn) {
  if (!steps.count) return;
  gDue++;
  // the next step is asked for as the run loop goes to sleep, what the last one changed laid out, drawn and committed,
  // and comes as it wakes: a timer due at once fired step after step in one pass, 22 of them in 524 ms on a Mac with its
  // cores taken, and one asked for as a run ends too, as an event is handed on, ran eleven in one. A timer, as a run
  // within a run, a test's, serves timers where it may not serve the main queue
  CFRunLoopObserverRef asleep = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopBeforeWaiting, NO, 0, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    NSTimer *next = [NSTimer timerWithTimeInterval:0
                                           repeats:NO
                                             block:^(__unused NSTimer *timer) {
                                               if (!drawn && drewNow()) {
                                                 inPasses(steps, YES);
                                               } else {
                                                 steps.firstObject();
                                                 inPasses([steps subarrayWithRange:NSMakeRange(1, steps.count - 1)], NO);
                                               }
                                               gDue--;
                                             }];
    [NSRunLoop.mainRunLoop addTimer:next forMode:NSRunLoopCommonModes];
  });
  CFRunLoopAddObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  CFRelease(asleep);
}

void MVInPasses(NSArray<dispatch_block_t> *steps) {
  inPasses(steps, NO);
}
