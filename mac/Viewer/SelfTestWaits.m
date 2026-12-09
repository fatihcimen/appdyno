// The one part every wait is shown with, by itself: a spinner or a bar, its words, its time once past 3 s, its Stop, and
// a clock that runs only while it shows. Each wait that wears it is checked with its own pane.
#import "SelfTest.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"

/// What a Stop pressed reached.
@interface MVStopHeard : NSObject
@property(nonatomic) int heard;
@end

@implementation MVStopHeard
- (void)stopped:(id)sender {
  self.heard++;
}
@end

static NSTextField *timeOf(MVWaitView *wait) {
  return [wait valueForKey:@"_time"];
}

static BOOL spins(MVWaitView *wait) {
  NSProgressIndicator *shown = wait.indicator;
  return shown.style == NSProgressIndicatorStyleSpinning && shown.indeterminate && !shown.hiddenOrHasHiddenAncestor;
}

/// Its words and what shows they are a wait: a spinner while how far it is is not known, a bar once it is.
static void checkShows(MVWaitView *wait) {
  wait.words = @"Starting iPhone 17 Pro…";
  NSTextField *said = [wait valueForKey:@"_said"];
  MVCheck(@"wait: one whose length is not known shows a spinner beside its words", spins(wait) && [said.stringValue isEqual:@"Starting iPhone 17 Pro…"] && !said.hidden, said.stringValue);
  wait.part = 0.5;
  NSProgressIndicator *bar = wait.indicator;
  NSProgressIndicator *spin = [wait valueForKey:@"_spin"];
  MVCheck(@"wait: one that says how far it is shows a bar that far along, in the spinner's place", bar.style == NSProgressIndicatorStyleBar && !bar.indeterminate && bar.doubleValue == 0.5 && !bar.hidden && spin.hidden, [NSString stringWithFormat:@"%f", bar.doubleValue]);
  wait.part = -1;
  MVCheck(@"wait: and the spinner again where that is no longer known", spins(wait) && bar.hidden, nil);
}

/// Its time, driven by when it began rather than by waiting.
static void checkTime(MVWaitView *wait) {
  wait.since = [NSDate dateWithTimeIntervalSinceNow:-2];
  MVCheck(@"wait: in its first 3 s it says no time", !wait.elapsed.length && timeOf(wait).hidden, wait.elapsed);
  wait.since = [NSDate dateWithTimeIntervalSinceNow:-12];
  NSString *twelve = MVFormat(@"%@ s", @[@"12"]);
  MVCheck(@"wait: past 3 s it says how long it has taken", [wait.elapsed isEqual:twelve] && [timeOf(wait).stringValue isEqual:twelve] && !timeOf(wait).hidden, timeOf(wait).stringValue);
  wait.since = [NSDate dateWithTimeIntervalSinceNow:-75];
  NSString *minute = MVFormat(@"%@ min %@ s", @[@"1", @"15"]);
  MVCheck(@"wait: past a minute in minutes and seconds", [timeOf(wait).stringValue isEqual:minute], timeOf(wait).stringValue);
  MVTestTurkish(YES);
  wait.since = [NSDate dateWithTimeIntervalSinceNow:-12];
  NSString *turkish = timeOf(wait).stringValue;
  MVTestTurkish(NO);
  MVCheck(@"wait: its time in the Mac's language", [turkish isEqual:@"12 sn"], turkish);
}

/// Its clock ticks only while a person could see it, and comes back by itself as it is seen again.
static void checkClock(MVWaitView *wait) {
  MVCheck(@"wait: out of a window its clock does not tick", !wait.ticking, nil);
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 400, 120) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
  NSView *holder = [[NSView alloc] initWithFrame:window.contentView.bounds];
  [window.contentView addSubview:holder];
  [holder addSubview:wait];
  BOOL inWindow = wait.ticking;
  wait.hidden = YES;
  BOOL hidden = wait.ticking;
  wait.hidden = NO;
  BOOL shown = wait.ticking;
  holder.hidden = YES;
  BOOL under = wait.ticking;
  holder.hidden = NO;
  BOOL again = wait.ticking;
  [wait removeFromSuperview];
  BOOL gone = wait.ticking;
  MVCheck(@"wait: its clock ticks only while it shows, and stops hidden, under what is hidden or out of its window", inWindow && !hidden && shown && !under && again && !gone,
          [NSString stringWithFormat:@"in a window %d, hidden %d, shown %d, under a hidden one %d, again %d, gone %d", inWindow, hidden, shown, under, again, gone]);
  [holder addSubview:wait];
  MVHoldStill(YES);
  wait.hidden = YES;
  wait.hidden = NO;
  BOOL still = spins(wait);
  MVHoldStill(NO);
  MVCheck(@"wait: for a person who asked for less motion its spinner stands still, and still shows", still, nil);
  [wait removeFromSuperview];
}

/// Stop, where it has one, is a button found by its name, which sends what it was given.
static void checkStop(MVWaitView *wait) {
  MVStopHeard *heard = [MVStopHeard new];
  [wait stopWith:@"Stop" name:@"waitStop" target:heard action:@selector(stopped:)];
  NSButton *stop = MVFindControl(wait, @"waitStop");
  [stop performClick:nil];
  MVCheck(@"wait: its Stop is a button by its name, in the Mac's words, and sends what it stops", stop == wait.stop && [stop.title isEqual:MVWord(@"Stop")] && heard.heard == 1, stop.title);
}

void MVCheckWaits(void) {
  MVWaitView *wait = MVNewWait(MVStyleBody, 320);
  MVCheck(@"wait: a part made ahead of its wait shows nothing turning", !wait.indicator && !wait.ticking, nil);
  checkShows(wait);
  checkTime(wait);
  checkClock(wait);
  checkStop(wait);
}
