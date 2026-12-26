// A list shown in a process that has made and freed many views before: 124 s into the self test, 200 findings took twice
// what they take in a new one, as each view a list makes is registered weakly with the system, in a table a long-lived
// process has grown. Each kind of list is timed new, then after many of its kind were made, shown and freed, and with
// them kept: from its pane put in a window to the window drawn and committed. Activity, whose rows are one view each, is
// the measure that tells the making of views from the rest. The figures are said; the times are judged where the
// release's sweep asks.
#import "Activity.h"
#import "AuditPane.h"
#import "SelfTestAudit.h"
#import "Window.h"

/// Panes of each kind made, shown and freed before a list is timed again, as a long self test makes them; and how many
/// times each is timed, the middle one kept.
enum { kAgedAudits = 100,
       kAgedLogs = 30,
       kTimes = 3 };

/// A kind of list: its pane made with what it shows, ready to be put in a window.
typedef NSView *_Nonnull (^MVMade)(void);

static NSDictionary *manyLines(void) {
  NSArray *levels = @[@"info", @"debug", @"warn", @"error"];
  NSMutableArray *lines = [NSMutableArray array];
  double at = 1795000000000;
  for (int i = 0; i < 2000; i++, at += 7)
    [lines addObject:@{@"text": [NSString stringWithFormat:@"Choreographer: line %d of a busy app, long enough to wrap at the Inspector's width once or twice", i],
                       @"level": levels[i % 4],
                       @"at": @(at)}];
  return @{@"op": @"logs", @"lines": lines};
}

static NSArray *manyCalls(void) {
  NSMutableArray *calls = [NSMutableArray array];
  for (int i = 0; i < 1000; i++) [calls addObject:@{@"at": @(1700000000000 + i * 1000),
                                                    @"ms": @40,
                                                    @"ok": @(i % 50 != 0),
                                                    @"said": i % 2 ? @"Read the screen" : @"Tapped Sign in"}];
  return calls;
}

/// Put in the window, laid out, drawn and committed; then taken out of it, as a pane left.
static double shown(NSWindow *window, NSView *pane) {
  double ms = MVShownMs(window, ^{
    window.contentView = pane;
  });
  window.contentView = [NSView new];
  return ms;
}

/// The middle of `kTimes` shows, each of a pane made anew.
static double middleOf(NSWindow *window, MVMade made) {
  NSMutableArray<NSNumber *> *times = [NSMutableArray array];
  for (int i = 0; i < kTimes; i++) @autoreleasepool {
      [times addObject:@(shown(window, made()))];
    }
  return [[times sortedArrayUsingSelector:@selector(compare:)][kTimes / 2] doubleValue];
}

/// `count` panes made, shown and let go, the run loop let run between them: how many are still held by something after.
static NSUInteger aged(NSWindow *window, MVMade made, int count) {
  NSPointerArray *left = [NSPointerArray weakObjectsPointerArray];
  for (int i = 0; i < count; i++) {
    @autoreleasepool {
      NSView *pane = made();
      [left addPointer:(__bridge void *)pane];
      shown(window, pane);
    }
    if (i % 10 == 9) MVPump(0.01);
  }
  MVPump(0.05);
  // each still held, counted one by one: `compact` keeps a weak pointer gone to nil where no NULL was added by hand
  NSUInteger held = 0;
  for (NSUInteger i = 0; i < left.count; i++)
    if ([left pointerAtIndex:i]) held++;
  return held;
}

void MVCheckAged(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, MVInspectorWidth - 32, 900) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  NSDictionary *findings = MVAuditOf(200), *lines = manyLines();
  NSArray *calls = manyCalls();
  NSRect frame = NSMakeRect(0, 0, MVInspectorWidth - 32, 900);
  MVMade audit = ^NSView * {
    MVAuditPane *pane = [[MVAuditPane alloc] initWithFrame:frame];
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [pane show:findings];
    return pane;
  };
  MVMade logs = ^NSView * {
    MVLogPane *pane = [[MVLogPane alloc] initWithFrame:frame];
    pane.onSend = ^(__unused NSDictionary *message) {
    };
    [pane show:@{@"op": @"logs",
                 @"reset": @YES,
                 @"app": @"Dev App"}];
    [pane show:lines];
    return pane;
  };
  // a run of a thousand calls and its heading
  MVMade activity = ^NSView * {
    MVActivityPane *pane = [[MVActivityPane alloc] initWithFrame:frame];
    [pane add:@{@"calls": calls}];
    MVPumpUntilLines(pane, 1001);
    return pane;
  };
  NSArray<MVMade> *kinds = @[audit, logs, activity];
  // what each does the first time in the process is not what is measured
  for (MVMade made in kinds) shown(window, made());
  double fresh[3], freed[3], kept[3];
  for (int k = 0; k < 3; k++) fresh[k] = middleOf(window, kinds[k]);
  double began = MVNowMs();
  NSUInteger leftAudits = aged(window, audit, kAgedAudits), leftLogs = aged(window, logs, kAgedLogs);
  double aging = MVNowMs() - began;
  for (int k = 0; k < 3; k++) freed[k] = middleOf(window, kinds[k]);
  // and with as many held, as a window holds its panes
  NSMutableArray *held = [NSMutableArray array];
  for (int i = 0; i < kAgedAudits; i++) @autoreleasepool {
      NSView *pane = audit();
      shown(window, pane);
      [held addObject:pane];
    }
  for (int k = 0; k < 3; k++) kept[k] = middleOf(window, kinds[k]);
  [held removeAllObjects];
  [window close];
  // a block takes no C array: it reads them through these, while they stand
  const double *was = fresh, *after = freed, *with = kept;
  NSString * (^said)(int) = ^NSString *(int k) {
    return [NSString stringWithFormat:@"new %.1f ms, after %d freed %.1f ms ×%.2f, with %d kept %.1f ms ×%.2f", was[k], k == 1 ? kAgedLogs : kAgedAudits, after[k], after[k] / MAX(was[k], 0.1), kAgedAudits, with[k], with[k] / MAX(was[k], 0.1)];
  };
  NSString *made = [NSString stringWithFormat:@"; aged in %.0f ms, %lu of %d audits and %lu of %d logs still held", aging, (unsigned long)leftAudits, kAgedAudits, (unsigned long)leftLogs, kAgedLogs];
  MVJudgeTime(@"aged: 200 findings shown in an aged process, drawn in a pass under 100 ms", MAX(freed[0], kept[0]) < 100, [said(0) stringByAppendingString:made]);
  MVJudgeTime(@"aged: 2,000 log lines shown in an aged process, drawn in a pass under 100 ms", MAX(freed[1], kept[1]) < 100, said(1));
  MVJudgeTime(@"aged: a thousand calls shown in an aged process, drawn in a pass under 100 ms", MAX(freed[2], kept[2]) < 100, said(2));
  // what a person feels: a list as quick late in the day as in the morning
  MVJudgeTime(@"aged: a list shows in an aged process within a third of its time in a new one", freed[0] < fresh[0] * 4 / 3 && freed[1] < fresh[1] * 4 / 3, [NSString stringWithFormat:@"findings ×%.2f, log ×%.2f, calls ×%.2f", freed[0] / MAX(fresh[0], 0.1), freed[1] / MAX(fresh[1], 0.1), freed[2] / MAX(fresh[2], 0.1)]);
}
