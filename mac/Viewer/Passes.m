// Each part in a pass of the main thread of its own, and whether one is still to come.
#import "Passes.h"

/// The runs of steps under way, each until its last step came.
static NSUInteger gDue;

BOOL MVPassesDue(void) {
  return gDue > 0;
}

void MVInPasses(NSArray<dispatch_block_t> *steps) {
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
                                               steps.firstObject();
                                               MVInPasses([steps subarrayWithRange:NSMakeRange(1, steps.count - 1)]);
                                               gDue--;
                                             }];
    [NSRunLoop.mainRunLoop addTimer:next forMode:NSRunLoopCommonModes];
  });
  CFRunLoopAddObserver(CFRunLoopGetMain(), asleep, kCFRunLoopCommonModes);
  CFRelease(asleep);
}
