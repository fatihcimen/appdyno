// How a person with no pointer reaches a device's screen: by keys that never hold them on it, and by VoiceOver, which
// hears the screen as a picture of its device and each change of its state once; and what a sighted person sees of a
// state: the symbol of what holds the device up.
#import "HubParts.h"
#import "Inspector.h"
#import "SelfTest.h"
#import "Style.h"
#import "Window.h"
#import "Words.h"
#import <Carbon/Carbon.h>

static NSEvent *keyOf(NSWindow *window, unsigned short code, NSString *characters, NSEventModifierFlags held) {
  return [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:held timestamp:0 windowNumber:window.windowNumber context:nil characters:characters charactersIgnoringModifiers:characters isARepeat:NO keyCode:code];
}

static NSEvent *tab(NSWindow *window, NSEventModifierFlags held) {
  return keyOf(window, kVK_Tab, @"\t", held);
}

/// Where `view` stands in the key view loop from `from`, or past its end.
static NSUInteger placeInLoop(NSView *from, NSView *view) {
  NSUInteger at = 0;
  for (NSView *stop = from; stop && at < 5000; stop = stop.nextKeyView, at++)
    if (stop == view || (at && stop == from)) return stop == view ? at : NSNotFound;
  return NSNotFound;
}

/// The first stop past the Inspector's tabs that stands in its pane.
static NSUInteger firstInPane(NSView *from, MVInspector *inspector, NSArray<NSView *> *tabs) {
  NSUInteger at = 0;
  for (NSView *stop = from.nextKeyView; stop && stop != from && at < 5000; stop = stop.nextKeyView, at++)
    if ([stop isDescendantOf:inspector] && ![tabs containsObject:stop] && ![tabs containsObject:stop.superview]) return at + 1;
  return NSNotFound;
}

/// The hub posing as the key window, a person's click given, with a device in its room whose screen has the keyboard.
static MVWindow *roomOf(MVHub *hub) {
  [hub show:@{@"devices": @[@{@"id": @"sim", @"serial": @"sim", @"kind": @"simulator", @"state": @"running", @"name": @"iPhone 17 Pro Max", @"platform": @"ios", @"detail": @""}]}];
  MVWindow *room = [[MVWindow alloc] initInRoom:hub.room];
  room.behind = YES;
  [room configure:@{@"title": @"iPhone 17 Pro Max", @"stage": @"sim"}];
  [room setPicture:CGSizeMake(1320, 2868)];
  [room setStatus:@{@"state": @"live"}];
  [room useToolbar];
  ((MVOffscreenWindow *)hub.room.window).personHere = YES;
  MVPump(0.2);
  return room;
}

/// Tab goes from the sidebar to the device's screen, then its Inspector's tabs, then its pane; ⇧Tab back.
static void checkLoop(MVHub *hub, MVWindow *room) {
  NSWindow *window = hub.room.window;
  NSView *search = [hub valueForKey:@"_search"], *list = ((MVList *)[hub valueForKey:@"_list"]).documentView, *screen = room.screenView;
  NSArray<NSView *> *tabs = [room.inspector valueForKey:@"_tabs"];
  [window makeFirstResponder:list];
  [window selectNextKeyView:nil];
  BOOL toScreen = window.firstResponder == screen;
  [window selectPreviousKeyView:nil];
  BOOL toList = window.firstResponder == list;
  // and on back from there: a table in its scroll view kept ⇧Tab to itself
  [window makeFirstResponder:list];
  [window selectPreviousKeyView:nil];
  BOOL past = window.firstResponder != list;
  NSUInteger listAt = placeInLoop(search, list), screenAt = placeInLoop(search, screen), tabAt = placeInLoop(search, tabs.firstObject), paneAt = firstInPane(search, room.inspector, tabs);
  MVCheck(@"keys: ⇧Tab leaves the sidebar's list for what stands over it", past, window.firstResponder.className);
  MVCheck(@"keys: Tab goes from the sidebar to the device's screen, then the Inspector's tabs, then its pane, and ⇧Tab back", toScreen && toList && listAt < screenAt && screenAt < tabAt && tabAt < paneAt && paneAt != NSNotFound, [NSString stringWithFormat:@"to screen %d, back to list %d; in the loop from the search: list %lu, screen %lu, first tab %lu, pane %lu", toScreen, toList, listAt, screenAt, tabAt, paneAt]);
}

/// ⌃⇥ and ⌃⇧⇥ leave the screen and send the device nothing; ⇥ is the device's while the screen has the keyboard, and
/// leaves it while it has not.
static void checkLeaving(MVHub *hub, MVWindow *room) {
  NSWindow *window = hub.room.window;
  MVView *screen = (MVView *)room.screenView;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if ([message[@"op"] isEqual:@"key"]) [sent addObject:message];
  });
  [window makeFirstResponder:screen];
  BOOL takes = screen.takesKeys;
  [screen keyDown:tab(window, 0)];
  BOOL tabSent = sent.count == 1 && [sent[0][@"usage"] isEqual:@0x2b] && window.firstResponder == screen;
  [screen keyUp:tab(window, 0)];
  [sent removeAllObjects];
  [screen keyDown:tab(window, NSEventModifierFlagControl)];
  BOOL forward = window.firstResponder != screen && !sent.count;
  [window makeFirstResponder:screen];
  [screen keyDown:tab(window, NSEventModifierFlagControl | NSEventModifierFlagShift)];
  BOOL back = window.firstResponder != screen && !sent.count;
  screen.armed = NO;
  [window makeFirstResponder:screen];
  [screen keyDown:tab(window, 0)];
  BOOL unarmed = window.firstResponder != screen && !sent.count;
  screen.armed = YES;
  MVTapEmits(nil);
  MVCheck(@"keys: ⇥ is the device's while its screen has the keyboard; ⌃⇥ and ⌃⇧⇥ leave the screen and send nothing, and ⇥ leaves it too before a click", takes && tabSent && forward && back && unarmed, [NSString stringWithFormat:@"takes %d tab %d forward %d back %d unarmed %d", takes, tabSent, forward, back, unarmed]);
}

/// The Inspector's tabs are one tab group to VoiceOver, each a radio button of the tab subrole whose value says whether it
/// is chosen; one stop of Tab's, at the tab chosen; and ← and → choose the tab beside it, and give it the keyboard.
static void checkTabs(MVWindow *room) {
  NSArray<NSButton *> *tabs = [room.inspector valueForKey:@"_tabs"];
  NSView *group = tabs.firstObject.superview;
  NSWindow *window = room.inspector.window;
  [room showPane:MVPaneLogs];
  NSInteger logs = MVTabOf(MVPaneLogs);
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSButton *one in tabs) {
    BOOL on = one.tag == logs;
    if (![one.accessibilityRole isEqual:NSAccessibilityRadioButtonRole] || ![one.accessibilitySubrole isEqual:NSAccessibilityTabButtonSubrole] || ![one.accessibilityValue isEqual:@(on)] || one.refusesFirstResponder == on) [wrong addObject:one.identifier];
  }
  NSString *left = [NSString stringWithFormat:@"%C", (unichar)NSLeftArrowFunctionKey], *right = [NSString stringWithFormat:@"%C", (unichar)NSRightArrowFunctionKey];
  BOOL took = [window makeFirstResponder:tabs[(NSUInteger)logs]];
  [room.inspector keyDown:keyOf(window, kVK_RightArrow, right, NSEventModifierFlagFunction)];
  BOOL onward = MVTabOf(room.inspector.chosen) == logs + 1 && window.firstResponder == tabs[(NSUInteger)logs + 1] && [tabs[(NSUInteger)logs + 1].accessibilityValue isEqual:@YES];
  [room.inspector keyDown:keyOf(window, kVK_LeftArrow, left, NSEventModifierFlagFunction)];
  BOOL back = MVTabOf(room.inspector.chosen) == logs && window.firstResponder == tabs[(NSUInteger)logs];
  MVCheck(@"keys: the Inspector's tabs are one tab group to VoiceOver, each a tab of it that says whether it is chosen, one stop of Tab's, and ← and → move among them", [group.accessibilityRole isEqual:NSAccessibilityTabGroupRole] && [group.accessibilityTabs isEqual:tabs] && !wrong.count && took && onward && back, [NSString stringWithFormat:@"group %@, wrong %@, took %d onward %d back %d", group.accessibilityRole, [wrong componentsJoinedByString:@" "], took, onward, back]);
}

static NSString *spoken(NSView *view) {
  return [NSString stringWithFormat:@"%@ | %@ | %@ | %@", view.accessibilityRole, view.accessibilityLabel, view.accessibilityValue, view.accessibilityHelp];
}

/// VoiceOver hears the screen as a picture named for its device, its value how the device is and its help how a click
/// reaches it, in the window's language.
static void checkSpoken(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"iPhone 17 Pro Max", @"input": @"click"}];
  [window setStatus:@{@"state": @"live"}];
  NSView *screen = window.screenView;
  NSString *english = spoken(screen);
  MVTestTurkish(YES);
  [window setStatus:@{@"state": @"waiting", @"title": @"The device is locked", @"fix": @"Unlock it. The passcode is typed on the device itself.", @"need": @"locked"}];
  NSString *turkish = spoken(screen);
  MVTestTurkish(NO);
  [window.nsWindow orderOut:nil];
  MVCheck(@"voiceover: the device's screen is one picture, named for its device, its value how the device is and its help how a click reaches it, in Turkish too", screen.isAccessibilityElement && [english isEqual:@"AXImage | Screen of iPhone 17 Pro Max | Live | Click to control"] && [turkish isEqual:@"AXImage | iPhone 17 Pro Max ekranı | Cihaz kilitli | Denetlemek için tıklayın"], [@[english, turkish] componentsJoinedByString:@" / "]);
}

/// Each change of the device's state is said once it holds a second: a flap is said as it ends, and one that ends where it
/// began is not said at all.
static void checkStatesSaid(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"iPhone 17 Pro Max"}];
  [window setStatus:@{@"state": @"live"}];
  MVPump(1.2);
  NSString *mark = @"nothing said since";
  MVAnnounce(mark);
  NSDictionary *reconnecting = @{@"state": @"reconnecting", @"title": @"Reconnecting", @"fix": @"Try 2"}, *connecting = @{@"state": @"connecting", @"title": @"Connecting"};
  [window setStatus:reconnecting];
  MVPump(0.2);
  [window setStatus:connecting];
  MVPump(0.2);
  [window setStatus:reconnecting];
  MVPump(0.4);
  NSString *during = MVLastAnnounced();
  MVPumpUntil(2, ^BOOL {
    return ![MVLastAnnounced() isEqual:mark];
  });
  NSString *ended = MVLastAnnounced();
  MVAnnounce(mark);
  [window setStatus:connecting];
  MVPump(0.2);
  [window setStatus:reconnecting];
  MVPump(1.5);
  NSString *back = MVLastAnnounced();
  [window setStatus:@{@"state": @"live"}];
  MVPumpUntil(2, ^BOOL {
    return ![MVLastAnnounced() isEqual:mark];
  });
  NSString *live = MVLastAnnounced();
  [window.nsWindow orderOut:nil];
  MVCheck(@"voiceover: a change of the device's state is said once it holds a second, a flap as it ends, one back where it was not at all, and live again once a wait was said", [during isEqual:mark] && [ended isEqual:@"Reconnecting. Try 2"] && [back isEqual:mark] && [live isEqual:@"Live"], [@[during ?: @"-", ended ?: @"-", back ?: @"-", live ?: @"-"] componentsJoinedByString:@" | "]);
}

/// The card over the screen and the capsule show what holds the device up, where it says.
static void checkNeeds(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"iPhone 17 Pro Max"}];
  NSDictionary<NSString *, NSString *> *needs = @{@"locked": @"lock.fill", @"asleep": @"moon.zzz.fill", @"not-connected": @"cable.connector.slash", @"not-trusted": @"hand.raised.fill", @"simulator-off": @"power"};
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *need in needs) {
    [window setStatus:@{@"state": @"waiting", @"title": need, @"need": need}];
    NSView *frame = window.nsWindow.contentView.superview;
    NSString *capsule = [[[window valueForKey:@"_bar"] valueForKey:@"capsule"] valueForKey:@"_symbol"];
    if (!MVViewNamed(frame, needs[need]) || ![capsule isEqual:needs[need]]) [wrong addObject:[NSString stringWithFormat:@"%@: card %d, capsule %@", need, MVViewNamed(frame, needs[need]) != nil, capsule]];
  }
  [window setStatus:@{@"state": @"paused", @"title": @"Paused while measuring"}];
  BOOL paused = MVViewNamed(window.nsWindow.contentView.superview, @"pause.circle") != nil;
  [window.nsWindow orderOut:nil];
  MVCheck(@"state: the card over the screen and the capsule show what holds the device up, a lock, a moon, a cable, a hand or the power symbol, and a pause only where it is paused", !wrong.count && paused, [wrong componentsJoinedByString:@"; "]);
}

void MVCheckReach(void) {
  MVHub *hub = MVOpenHub(YES);
  MVWindow *room = roomOf(hub);
  checkLoop(hub, room);
  checkLeaving(hub, room);
  checkTabs(room);
  [room leave];
  ((MVOffscreenWindow *)hub.room.window).poses = ((MVOffscreenWindow *)hub.room.window).personHere = NO;
  [hub.room.window orderOut:nil];
  checkSpoken();
  checkStatesSaid();
  checkNeeds();
}
