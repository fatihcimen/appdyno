// The hub's tips, on a hub kept behind that shows them for this test alone, on days the test sets: a tip waits for what
// it is for, comes once and one a day, stands under the search and is said to VoiceOver, takes neither the keyboard nor
// the first responder, waits out a sheet and typing for a calm moment, and Esc or its button puts it away for good.
#import "FirstRun.h"
#import "HubParts.h"
#import "SelfTest.h"
#import "Words.h"

static NSArray<NSDictionary *> *devices(NSUInteger count) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSUInteger i = 0; i < count; i++) {
    NSString *id = [NSString stringWithFormat:@"Sim %lu", (unsigned long)i];
    [all addObject:@{@"id": id, @"serial": id, @"kind": @"simulator", @"state": @"stopped", @"name": id, @"platform": @"ios", @"detail": @""}];
  }
  return all;
}

/// Whether a tip's view is anywhere in the window, made, shown or not.
static BOOL tipMade(NSWindow *window) {
  NSMutableArray<NSView *> *left = [NSMutableArray arrayWithObject:window.contentView];
  for (NSUInteger at = 0; at < left.count; at++) {
    if ([left[at] isKindOfClass:NSClassFromString(@"MVTipView")]) return YES;
    [left addObjectsFromArray:left[at].subviews];
  }
  return NO;
}

/// A key as the keyboard sends it to the hub's window, at `when` in the system's uptime.
static NSEvent *key(MVHub *hub, unsigned short code, NSString *characters, NSTimeInterval when) {
  return [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:when windowNumber:hub.room.window.windowNumber context:nil characters:characters charactersIgnoringModifiers:characters isARepeat:NO keyCode:code];
}

static NSDate *day(NSInteger days) {
  return [NSDate dateWithTimeIntervalSince1970:1.9e9 + days * 86400];
}

void MVCheckTips(void) {
  MVResetFirstRun();
  MVFirstRunToday(day(0));
  MVTipsBehind(YES);
  MVHub *hub = MVOpenHub(NO);
  NSWindow *window = hub.room.window;
  [hub show:@{@"devices": devices(1)}];
  MVPump(0.1);
  MVCheck(@"tips: none where there is nothing it is for: one device has none to choose between", !hub.tipShown, hub.tipShown);
  NSResponder *before = window.firstResponder;
  [hub show:@{@"devices": devices(2)}];
  // a tip is never urgent: the list's own pass, which a person sees first, builds none
  BOOL inPass = hub.tipShown || tipMade(window);
  MVPump(0.2);
  MVCheck(@"tips: the first list's pass builds no tip, which comes after it", !inPass && hub.tipShown, nil);
  NSButton *close = MVFindControl(window.contentView, @"tipClose");
  NSString *said = MVWord(@"Press ⌘1 to ⌘8 to choose one of the first eight devices in the sidebar.");
  MVCheck(@"tips: two devices, and the tip of ⌘1 to ⌘8 stands, said to VoiceOver", [hub.tipShown isEqual:@"numbers"] && [MVLastAnnounced() containsString:said] && close && !close.isHiddenOrHasHiddenAncestor, MVLastAnnounced());
  MVCheck(@"tips: it takes neither the keyboard nor the first responder", window.firstResponder == before && close.refusesFirstResponder, nil);
  BOOL taken = [hub tipHeardKey:key(hub, 53, @"\x1b", 0)];
  MVCheck(@"tips: Esc puts it away, seen for good", taken && !hub.tipShown && !MVTipMayShow(@"numbers"), hub.tipShown);
  MVCheck(@"tips: and another key passes on to the window", ![hub tipHeardKey:key(hub, 0, @"a", 0)], nil);
  [hub show:@{@"devices": devices(8)}];
  MVPump(0.2);
  MVCheck(@"tips: no more than one a day", !hub.tipShown, hub.tipShown);
  MVFirstRunToday(day(1));
  // a person types: the tip that fits waits until a moment after the last key
  [hub tipHeardKey:key(hub, 0, @"a", NSProcessInfo.processInfo.systemUptime)];
  [hub show:@{@"devices": devices(8)}];
  MVPump(0.2);
  BOOL waited = !hub.tipShown;
  BOOL came = MVPumpUntil(6, ^BOOL {
    return hub.tipShown != nil;
  });
  MVCheck(@"tips: a person typing, the tip of ⌥⌘F waits for a calm moment, then stands", waited && came && [hub.tipShown isEqual:@"search"], hub.tipShown);
  NSDictionary *clicked = MVClickControl(window, MVFindControl(window.contentView, @"tipClose"), @"tipClose");
  MVPump(0.1);
  MVCheck(@"tips: its close button is a real click, which puts it away for good, the first responder as it was", [clicked[@"isIt"] boolValue] && !hub.tipShown && !MVTipMayShow(@"search") && window.firstResponder == before, clicked.description);
  MVFirstRunToday(day(2));
  [hub show:@{@"devices": devices(2),
              @"kinds": @[@{@"kind": @"simulator"}]}];
  [hub poke:@{@"ask": @"simulator"}];
  BOOL sheet = MVPumpUntil(5, ^BOOL {
    return window.attachedSheet != nil;
  });
  [hub showClients:@{@"run": @{@"name": @"test", @"code": @0, @"file": @"/tmp/report.html"}}];
  MVPump(0.2);
  BOOL held = sheet && !hub.tipShown;
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  came = MVPumpUntil(6, ^BOOL {
    return hub.tipShown != nil;
  });
  MVCheck(@"tips: a report written, the tip of Open… waits out a sheet, then stands", held && came && [hub.tipShown isEqual:@"open"], [NSString stringWithFormat:@"sheet %d, held %d, %@", sheet, held, hub.tipShown]);
  // VoiceOver meets its close button's cell, which carries its role, its words and its press as read from another process
  close = MVFindControl(window.contentView, @"tipClose");
  NSCell *heard = close.cell;
  BOOL named = [heard.accessibilityRole isEqual:NSAccessibilityButtonRole] && [heard.accessibilityLabel isEqual:MVWord(@"Close Tip")];
  NSString *both = [NSString stringWithFormat:@"its cell %@ “%@”, the control %@ “%@”", heard.accessibilityRole, heard.accessibilityLabel, close.accessibilityRole, close.accessibilityLabel];
  [heard accessibilityPerformPress];
  MVCheck(@"tips: VoiceOver hears its close button as a button named Close Tip, and its press puts it away for good", named && !hub.tipShown && !MVTipMayShow(@"open"), [NSString stringWithFormat:@"%@; shown after its press: %@", both, hub.tipShown]);
  if (hub.tipShown) [hub closeTip:nil];
  MVFirstRunToday(day(3));
  [hub show:@{@"devices": devices(8)}];
  MVPump(0.2);
  MVCheck(@"tips: each seen comes never again", !hub.tipShown, hub.tipShown);
  MVTipsBehind(NO);
  MVFirstRunToday(nil);
  MVResetFirstRun();
  [window orderOut:nil];
}
