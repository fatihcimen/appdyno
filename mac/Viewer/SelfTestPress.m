// A press by the keyboard and by VoiceOver on each kind of button the app shows. AppKit shows a press by waiting up to a
// tenth of a second for the next event, in its tracking mode: that wait is the system's, not a hold of the app's, as
// SelfTest.h says where it sets the hold. Frames keep drawing through it, a key arriving ends it, and a parent's line
// runs in it. What the app does in a press, its action and what the window lays out and draws for it, is its own, held
// to 16 ms.
#import "FoldButton.h"
#import "Inspector.h"
#import "NetworkScope.h"
#import "Place.h"
#import "RowButton.h"
#import "SelfTest.h"
#import "SelfTestSweepRules.h"
#import <Carbon/Carbon.h>
#import <objc/message.h>
#import <objc/runtime.h>

/// The app's own work in a press: within a 60 Hz frame.
static const double kPressOwnMs = 16;
/// Frames keep drawing through AppKit's wait: none further apart than two of a 60 Hz display's.
static const double kFrameGapMs = 2000.0 / 60;
/// A key typed this long into a press, which ends AppKit's wait within `kKeyEndsMs` of when it is typed.
static const double kKeyAtMs = 30, kKeyEndsMs = 10;

typedef NSEvent *_Nullable (*MVNextEvent)(id, SEL, NSEventMask, NSDate *_Nullable, NSRunLoopMode, BOOL);
static MVNextEvent gNext;
static NSUInteger gWaits;
/// What is done as AppKit first waits in a press.
static void (^_Nullable gFirstWait)(void);

static NSEvent *_Nullable waited(id app, SEL name, NSEventMask mask, NSDate *_Nullable until, NSRunLoopMode mode, BOOL dequeue) {
  if (!gWaits++ && gFirstWait) gFirstWait();
  return gNext(app, name, mask, until, mode, dequeue);
}

double MVPressOwnMs(void (^press)(void), double *_Nullable whole, NSUInteger *_Nullable waits, double *_Nullable longest) {
  // the main thread asleep in the press, the last thing before it sleeps and the first as it wakes: the time a wait only
  // waited, where what the window lays out and draws in the wait is the app's
  __block double asleepAt = -1, asleep = 0, awakeAt = MVNowMs(), awake = 0;
  CFRunLoopObserverRef sleeps = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopBeforeWaiting, YES, LONG_MAX, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    asleepAt = MVNowMs();
    if (awakeAt >= 0) awake = MAX(awake, asleepAt - awakeAt);
    awakeAt = -1;
  });
  CFRunLoopObserverRef wakes = CFRunLoopObserverCreateWithHandler(NULL, kCFRunLoopAfterWaiting, YES, LONG_MIN, ^(__unused CFRunLoopObserverRef observer, __unused CFRunLoopActivity activity) {
    if (asleepAt >= 0) asleep += MVNowMs() - asleepAt;
    asleepAt = -1;
    awakeAt = MVNowMs();
  });
  for (id each in @[(__bridge id)sleeps, (__bridge id)wakes]) CFRunLoopAddObserver(CFRunLoopGetMain(), (__bridge CFRunLoopObserverRef)each, kCFRunLoopCommonModes);
  Method next = class_getInstanceMethod(NSApplication.class, @selector(nextEventMatchingMask:untilDate:inMode:dequeue:));
  gNext = (MVNextEvent)method_setImplementation(next, (IMP)waited);
  gWaits = 0;
  double began = MVNowMs();
  awakeAt = began;
  press();
  double ended = MVNowMs(), took = ended - began;
  if (awakeAt >= 0) awake = MAX(awake, ended - awakeAt);
  method_setImplementation(next, (IMP)gNext);
  for (id each in @[(__bridge id)sleeps, (__bridge id)wakes]) CFRunLoopRemoveObserver(CFRunLoopGetMain(), (__bridge CFRunLoopObserverRef)each, kCFRunLoopCommonModes);
  CFRelease(sleeps);
  CFRelease(wakes);
  gFirstWait = nil;
  if (whole) *whole = took;
  if (waits) *waits = gWaits;
  if (longest) *longest = awake;
  return took - asleep;
}

/// A square drawn anew each time a common-modes timer asks, at 120 Hz: the frames a wait keeps drawing.
@interface MVPressTick : NSView
@property(nonatomic) NSMutableArray<NSNumber *> *drawn;
@end

@implementation MVPressTick
- (void)drawRect:(NSRect)dirty {
  [self.drawn addObject:@(MVNowMs())];
  [NSColor.systemBlueColor setFill];
  NSRectFill(dirty);
}
@end

/// A window's ground, which counts what its controls send.
@interface MVPressGround : NSView
@property(nonatomic) NSUInteger sent;
@end

@implementation MVPressGround
- (void)hit:(id)__unused sender {
  self.sent++;
}
@end

/// What VoiceOver presses for `control`: the control, a fold's own press among what it carries; or the segment with
/// `words`, which its cell carries, where the window's walk meets it.
static id _Nullable pressedOf(NSControl *control, NSString *_Nullable words) {
  if (!words) return control;
  for (id child in MVAnswer(control.cell, @selector(accessibilityChildren), NSArray.class))
    if ([(MVAnswer(child, @selector(accessibilityTitle), NSString.class) ?: MVAnswer(child, @selector(accessibilityLabel), NSString.class)) isEqual:words]) return child;
  return nil;
}

/// What a view draws now, byte for byte.
static NSData *drawnOf(NSView *view) {
  NSBitmapImageRep *rep = [view bitmapImageRepForCachingDisplayInRect:view.bounds];
  [view cacheDisplayInRect:view.bounds toBitmapImageRep:rep];
  return [NSData dataWithBytes:rep.bitmapData length:rep.bytesPerPlane];
}

static NSEvent *space(NSWindow *window, NSEventType type) {
  return [NSEvent keyEventWithType:type location:NSZeroPoint modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber context:nil characters:@" " charactersIgnoringModifiers:@" " isARepeat:NO keyCode:kVK_Space];
}

/// `control` pressed by Space as the window's first responder, or by VoiceOver.
static void pressBy(NSControl *control, NSString *_Nullable words, BOOL voiceover) {
  NSWindow *window = control.window;
  if (voiceover) {
    id pressed = pressedOf(control, words);
    if ([pressed respondsToSelector:@selector(accessibilityPerformPress)]) ((BOOL (*)(id, SEL))objc_msgSend)(pressed, @selector(accessibilityPerformPress));
    return;
  }
  [window makeFirstResponder:control];
  [window sendEvent:space(window, NSEventTypeKeyDown)];
  [window sendEvent:space(window, NSEventTypeKeyUp)];
}

/// Two presses of `control`: one with frames ticking, the control drawn as AppKit first waits and again after; one with a
/// key typed into it, its own work timed.
static NSString *pressedTwice(NSControl *control, NSString *_Nullable words, BOOL voiceover, MVPressTick *tick, BOOL *ok) {
  MVPressGround *ground = (MVPressGround *)control.window.contentView;
  NSUInteger sent = ground.sent;
  NSData *before = drawnOf(control);
  __block NSData *during = nil;
  __block double waitAt = -1;
  gFirstWait = ^{
    waitAt = MVNowMs();
    during = drawnOf(control);
  };
  tick.drawn = [NSMutableArray array];
  NSTimer *frames = [NSTimer timerWithTimeInterval:1.0 / 120
                                           repeats:YES
                                             block:^(__unused NSTimer *timer) {
                                               tick.needsDisplay = YES;
                                             }];
  [NSRunLoop.mainRunLoop addTimer:frames forMode:NSRunLoopCommonModes];
  double held = 0;
  NSUInteger waits = 0;
  BOOL wasOpen = control.isAccessibilityExpanded;
  MVPressOwnMs(^{ pressBy(control, words, voiceover); }, &held, &waits, NULL);
  // a fold is heard as a triangle that turns, as read from another process: its role and its turning carried by the
  // control, its subrole by its cell
  BOOL fold = [control isKindOfClass:MVFoldButton.class], turned = control.isAccessibilityExpanded != wasOpen;
  BOOL heard = !fold || ([control.accessibilityRole isEqual:NSAccessibilityDisclosureTriangleRole] && [control.cell.accessibilitySubrole isEqual:NSAccessibilityToggleSubrole] && turned);
  double end = MVNowMs();
  [frames invalidate];
  MVPump(0.05);
  // shown: drawn otherwise in the wait than before it, lit or turned, or turned at once where it does not wait
  BOOL shown = waits ? during && ![during isEqual:before] : ground.sent > sent;
  double gap = 0, last = waitAt;
  for (NSNumber *at in tick.drawn)
    if (waits && at.doubleValue >= waitAt && at.doubleValue <= end) {
      gap = MAX(gap, at.doubleValue - last);
      last = at.doubleValue;
    }
  if (waits) gap = MAX(gap, end - last);
  // the second, a key typed 30 ms in
  __block double typedAt = -1;
  NSTimer *typed = [NSTimer timerWithTimeInterval:kKeyAtMs / 1000
                                          repeats:NO
                                            block:^(__unused NSTimer *timer) {
                                              typedAt = MVNowMs();
                                              [NSApp postEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:control.window.windowNumber context:nil characters:@"a" charactersIgnoringModifiers:@"a" isARepeat:NO keyCode:kVK_ANSI_A] atStart:NO];
                                            }];
  [NSRunLoop.mainRunLoop addTimer:typed forMode:NSRunLoopCommonModes];
  double keyed = 0;
  NSUInteger keyedWaits = 0;
  // the key's timer may fire late: the end is judged from when the key was typed, both from where the press's length is
  __block double pressAt = 0;
  double own = MVPressOwnMs(^{ pressAt = MVNowMs(); pressBy(control, words, voiceover); }, &keyed, &keyedWaits, NULL);
  // the key kept for after the press, taken here where no other window of the run gets it
  NSEvent *kept = [NSApp nextEventMatchingMask:NSEventMaskKeyDown untilDate:[NSDate dateWithTimeIntervalSinceNow:0.5] inMode:NSDefaultRunLoopMode dequeue:YES];
  [typed invalidate];
  BOOL came = [kept.characters isEqual:@"a"];
  double took = came ? MVNowMs() - typedAt : -1;
  BOOL ended = came && (!keyedWaits || keyed < typedAt - pressAt + kKeyEndsMs);
  // sent at least once: a section chosen again is not chosen anew
  BOOL acted = ground.sent > sent;
  *ok = *ok && acted && shown && heard && gap < kFrameGapMs && ended && own < kPressOwnMs;
  return [NSString stringWithFormat:@"%@%@ %@:%@ sent %lu, AppKit waited %lu times in %.1f ms, %@, %lu frames, %.1f ms apart at most; a key typed at %.1f ms ended it in %.1f ms, kept and taken %.1f ms after it came; its own work %.1f ms", NSStringFromClass(control.class), words ? [@" " stringByAppendingString:words] : @"", voiceover ? @"VoiceOver" : @"key", fold ? [NSString stringWithFormat:@" heard as %@ %@, its cell %@ %@, %@;", control.accessibilityRole, control.accessibilitySubrole, control.cell.accessibilityRole, control.cell.accessibilitySubrole, turned ? @"turned" : @"not turned"] : @"", (unsigned long)(ground.sent - sent), (unsigned long)waits, held, shown ? @"shown" : @"not shown", (unsigned long)tick.drawn.count, gap, typedAt - pressAt, keyed, took, own];
}

/// Each kind of button, as the app makes it, sending to `ground`, and after them the words VoiceOver finds a segment by.
/// The filter's scope, which stands in a view of its own, is pressed where it stands in it.
static NSArray *kinds(MVPressGround *ground) {
  SEL hit = @selector(hit:);
  NSButton *push = [NSButton buttonWithTitle:@"Done" target:ground action:hit];
  NSButton *toggle = [NSButton buttonWithTitle:@"Toggle" target:ground action:hit];
  [toggle setButtonType:NSButtonTypePushOnPushOff];
  NSButton *tab = [[MVBarButton alloc] initWithFrame:NSMakeRect(0, 0, 32, 28)];
  tab.image = [NSImage imageWithSystemSymbolName:@"gauge" accessibilityDescription:nil];
  tab.imagePosition = NSImageOnly;
  tab.bordered = NO;
  tab.accessibilityLabel = @"Tab";
  tab.target = ground;
  tab.action = hit;
  MVRowButton *row = [[MVRowButton alloc] initWithName:@"pressRow" symbol:@"play" title:@"Reports" says:@"Off"];
  __weak MVPressGround *weak = ground;
  __weak MVRowButton *sender = row;
  row.onPress = ^{
    if (sender) [weak hit:sender];
  };
  NSSegmentedControl *modes = [NSSegmentedControl segmentedControlWithLabels:@[@"Design", @"Overlay"] trackingMode:NSSegmentSwitchTrackingSelectOne target:ground action:hit];
  return @[@[@"a push button", push], @[@"a checkbox", MVCheckbox(@"Post comments", ground, hit)], @[@"a toggle", toggle],
           @[@"each of the app's own buttons", MVPlaceButton(@"Copy", @"pressCopy", ground, hit), MVPlacePrimary(@"Start", @"pressStart", ground, hit), tab, [MVSymbolButton buttonNamed:@"pressSymbol" symbol:@"folder" size:14 label:@"Show in Finder" target:ground action:hit], [MVScopeChip chipNamed:@"pressChip" words:@"Failed" tip:@"Failed" target:ground action:hit], [MVFoldButton foldNamed:@"pressFold" target:ground action:hit], row],
           @[@"a segmented control", modes, @"Overlay"]];
}

/// The sweep's rule against AppKit's disclosure triangle finds one, and not the app's fold or an outline's own.
static void checkTurningRule(void) {
  NSView *view = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 100, 100)];
  NSButton *triangle = [NSButton new], *outlines = [NSButton new];
  triangle.bezelStyle = outlines.bezelStyle = NSBezelStyleDisclosure;
  triangle.identifier = @"turning";
  outlines.identifier = NSOutlineViewDisclosureButtonKey;
  for (NSView *each in @[triangle, outlines, [MVFoldButton foldNamed:@"fold" target:view action:@selector(display)]]) [view addSubview:each];
  NSMutableOrderedSet<NSString *> *found = [NSMutableOrderedSet orderedSet];
  MVSweepTurning(view, @"made", found);
  MVCheck(@"press: the sweep finds a button turned as AppKit's disclosure triangle, and not the app's fold or an outline's own", [found.array isEqual:@[@"made: NSButton turning"]], [found.array componentsJoinedByString:@"; "]);
}

void MVCheckPressSpeed(void) {
  checkTurningRule();
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(MVOffscreenAt, MVOffscreenAt, 480, 360) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  MVPressGround *ground = [[MVPressGround alloc] initWithFrame:NSMakeRect(0, 0, 480, 360)];
  window.contentView = ground;
  MVPressTick *tick = [[MVPressTick alloc] initWithFrame:NSMakeRect(400, 280, 40, 40)];
  [ground addSubview:tick];
  [window orderFrontRegardless];
  for (NSArray *kind in kinds(ground)) {
    NSString *words = [kind.lastObject isKindOfClass:NSString.class] ? kind.lastObject : nil;
    NSArray *controls = [kind subarrayWithRange:NSMakeRange(1, kind.count - (words ? 2 : 1))];
    for (NSNumber *voiceover in @[@NO, @YES]) {
      BOOL ok = YES;
      NSMutableArray<NSString *> *said = [NSMutableArray array];
      for (NSControl *control in controls) {
        if (![control isKindOfClass:NSControl.class]) {
          ok = NO;
          [said addObject:@"one not made"];
          continue;
        }
        BOOL own = !control.superview;
        if (own) [ground addSubview:control];
        if (own) [control setFrameOrigin:NSMakePoint(20, 20)];
        if (NSIsEmptyRect(control.frame)) [control setFrameSize:control.fittingSize];
        [ground layoutSubtreeIfNeeded];
        [window displayIfNeeded];
        [said addObject:pressedTwice(control, words, voiceover.boolValue, tick, &ok)];
        if (own) [control removeFromSuperview];
      }
      MVJudgeTime([NSString stringWithFormat:@"speed: %@ on %@ shows its press, frames keep drawing through it, a key arriving ends it, and its own work takes under 16 ms", voiceover.boolValue ? @"VoiceOver's press" : @"a keyboard press", kind[0]], ok, [said componentsJoinedByString:@"; "]);
    }
  }
  [window orderOut:nil];
}
