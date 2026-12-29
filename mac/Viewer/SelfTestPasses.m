// Steps handed on a pass at a time: each on a wake of its own, and none before what the one ahead of it changed is laid
// out.
#import "SelfTestPasses.h"
#import "Passes.h"
#import "Present.h"
#import "SelfTest.h"

static void nothing(__unused void *info) {
}

/// The pane's rows are steps handed on, each on a wake of the run loop of its own: one a step leaves more to do, as an
/// event handed on does, waits for the run loop to sleep, where a timer due at once ran it in the same wake.
static void checkInPasses(void) {
  __block int wakes = 0;
  CFRunLoopObserverRef woke = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopAfterWaiting, YES, 0, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    wakes++;
  });
  CFRunLoopSourceContext context = {.perform = nothing};
  // held by each step, which may come after the check has given up on it
  id held = CFBridgingRelease(CFRunLoopSourceCreate(NULL, 0, &context));
  CFRunLoopSourceRef busy = (__bridge CFRunLoopSourceRef)held;
  CFRunLoopAddObserver(CFRunLoopGetMain(), woke, kCFRunLoopCommonModes);
  CFRunLoopAddSource(CFRunLoopGetMain(), busy, kCFRunLoopCommonModes);
  NSMutableArray<NSNumber *> *ran = [NSMutableArray array];
  dispatch_block_t step = ^{
    [ran addObject:@(wakes)];
    CFRunLoopSourceSignal((__bridge CFRunLoopSourceRef)held);
  };
  MVInPasses(@[step, step, step]);
  MVPumpUntil(3, ^BOOL {
    return ran.count == 3;
  });
  CFRunLoopRemoveSource(CFRunLoopGetMain(), busy, kCFRunLoopCommonModes);
  CFRunLoopRemoveObserver(CFRunLoopGetMain(), woke, kCFRunLoopCommonModes);
  CFRelease(woke);
  BOOL apart = ran.count == 3 && ran[0].intValue < ran[1].intValue && ran[1].intValue < ran[2].intValue;
  MVCheck(@"device: its rows come on a wake of the run loop each, though a step leaves more to do", apart, ran.description);
}

/// A view slow to lay out, as a long list is, that counts how often it was asked to and how often it did.
@interface MVSlowView : NSView
@property(nonatomic) int asked, laid;
@end

@implementation MVSlowView
- (void)ask {
  _asked++;
  self.needsLayout = YES;
}

- (void)layout {
  [super layout];
  _laid = _asked;
  for (double from = MVNowMs(); MVNowMs() - from < 6;) {
  }
}
@end

/// AppKit lays a window out at the screen's next refresh where it did so in this one already: steps came and went before
/// it, and what they all changed was laid out and drawn in one pass, 82 to 107 ms of a long file's list in 4 of about 22.
static void checkLaidOut(void) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 300, 200) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVSlowView *view = [[MVSlowView alloc] initWithFrame:NSMakeRect(0, 0, 300, 200)];
  window.contentView = view;
  // as a pane that says what it reads: with something that moves in it, a window is laid out by the screen's refresh
  NSView *moves = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 20, 20)];
  [view addSubview:moves];
  MVPresent(window, MVShowBehind);
  MVPump(0.05);
  __block int came = 0, early = 0;
  dispatch_block_t step = ^{
    came++;
    early += view.laid < view.asked;
    [view ask];
  };
  const int rounds = 20;
  for (int round = 1; round <= rounds; round++) {
    // at another moment of the screen's refresh each time, a layout of this one done
    [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
      context.duration = 1;
      moves.animator.frameOrigin = NSMakePoint(round % 2 ? 200 : 0, 0);
    }];
    MVPump(0.02 + 0.003 * (round % 6));
    [view ask];
    MVInPasses(@[step, step, step]);
    MVPumpUntil(3, ^BOOL {
      return came == 3 * round;
    });
  }
  MVCheck(@"passes: a step comes once what the one before it changed is laid out", came == 3 * rounds && !early, [NSString stringWithFormat:@"%d of %d steps came before it", early, came]);
  [window close];
}

void MVCheckPasses(void) {
  checkInPasses();
  checkLaidOut();
}
