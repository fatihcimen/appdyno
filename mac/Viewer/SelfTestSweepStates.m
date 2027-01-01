// What a device's window shows besides a live picture, each told as the parent tells it: its state cards with the
// words the parent sends (core's mirror/need.ts), a person asked for, an approval, an agent driving, a recording, a
// measure, a note, a toast, a turned picture, and a window an agent opened that waits for a click. Each is looked at as
// the sweep looks at a surface: its words whole, its controls named, and its picture where pictures are asked for.
#import "HubParts.h"
#import "List.h"
#import "SelfTest.h"
#import "SelfTestSweepRules.h"
#import "Toast.h"
#import "WindowParts.h"
#import "Words.h"

/// What the parent tells of a state, as `statusOrder` in core's mirror/viewer-orders.ts gives it.
static NSDictionary *status(NSString *state, NSString *title, NSString *fix, NSString *_Nullable need) {
  NSMutableDictionary *said = [@{@"state": state, @"title": title, @"fix": fix} mutableCopy];
  said[@"need"] = need;
  return said;
}

static MVWindow *made(NSAppearanceName appearance, NSSize size, NSDictionary *more) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  window.poses = YES;
  NSMutableDictionary *attach = [@{@"title": @"iPhone 17 Pro Max",
                                   @"look": @{@"name": @"iPhone 17 Pro Max", @"frame": @{@"model": @"iPhone 17 Pro Max", @"platform": @"ios"}}} mutableCopy];
  [attach addEntriesFromDictionary:more];
  [window configure:attach];
  [window setPicture:CGSizeMake(1320, 2868)];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:appearance];
  [window.nsWindow setContentSize:size];
  return window;
}

/// Each state card, the longest words of each kind among them.
static void sweepCards(MVWindow *window) {
  NSDictionary *cards = @{
    @"state: connecting": status(@"connecting", @"Connecting", @"", nil),
    @"state: reconnecting": status(@"reconnecting", @"Reconnecting", @"Try 2", nil),
    @"state: locked": status(@"waiting", @"The device is locked", @"Unlock it. The passcode is typed on the device itself.", @"locked"),
    @"state: asleep": status(@"waiting", @"The screen is off", @"Wake the device. The picture comes back by itself.", @"asleep"),
    @"state: not trusted": status(@"waiting", @"The device does not trust this Mac", @"Unlock it and tap Trust, or accept the USB debugging prompt.", @"not-trusted"),
    @"state: paused": status(@"paused", @"Paused while measuring", @"The picture comes back when the measure ends.", nil),
    @"state: stopped after its tries": status(@"stopped", @"The device is locked", @"Unlock it. The passcode is typed on the device itself. Tried 10 times.", @"locked"),
    @"state: gone": status(@"waiting", @"The device went away", @"Check its cable, or its Wi-Fi. The picture comes back by itself.", @"not-connected"),
    @"state: shut down": status(@"waiting", @"It is shut down", @"Start it to see its screen, network and speed.", @"simulator-off"),
  };
  for (NSString *surface in [cards.allKeys sortedArrayUsingSelector:@selector(compare:)]) {
    [window setStatus:cards[surface]];
    MVPump(0.05);
    MVSweepLook(window.nsWindow, surface);
  }
  [window setStatus:@{@"state": @"live"}];
}

/// The strip under the device, past an agent that only works: a call of its that failed, the device taken over, and a note
/// that waits for its next call.
static void sweepStrip(MVWindow *window) {
  [window addActivity:@{@"calls": @[@{@"at": @1000,
                                      @"ms": @2001,
                                      @"ok": @NO,
                                      @"said": @"Could not tap “%@”",
                                      @"on": @"Continue",
                                      @"failure": @"Not on the screen",
                                      @"client": @"Acme Test Agent"}]}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: an agent's tap failed");
  [window showTaken:@{@"on": @YES}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: the device taken over");
  [window showTaken:@{@"on": @NO}];
  [window showNotes:@{@"notes": @[@{@"id": @"n1",
                                    @"text": @"Use the other account",
                                    @"at": @(MVNowMs())}]}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: a note left for the agent");
  [window showNotes:@{@"notes": @[]}];
}

/// What stands over a live picture, or around it: a person asked for, an agent, a recording, a toast, a measure, a note.
static void sweepOverLive(MVWindow *window) {
  [window askPerson:@{@"id": @"p1",
                      @"text": @"Sign in with the test account on the device, then press I'm Done",
                      @"needsDone": @YES,
                      @"sound": @NO}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: a person asked for");
  [window askPerson:@{}];
  [window showAgent:@{@"driving": @YES,
                      @"client": @"Acme Test Agent"}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: an agent driving");
  sweepStrip(window);
  [window showAgent:@{@"driving": @NO}];
  [window setRecording:YES];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: recording");
  [window setRecording:NO];
  [window dropOver:MVDropInstalls];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: a package held over the device");
  [window dropOver:nil];
  // a result that passes, at the picture's foot, with its one action: before a measure, whose cards stand after it
  MVToastSaved(window.nsWindow, MVFormat(@"Saved to the Desktop as %@", @[@"Phone 07.12 accessibility"]), @"/p/Desktop/Phone 07.12 accessibility");
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: a toast");
  [MVToastOf(window.nsWindow) leave];
  [window showMeasure:@{@"op": @"measure", @"line": @"Measuring launch 3 of 6"}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: measuring");
  [window showMeasure:@{@"op": @"measured",
                        @"ok": @NO,
                        @"title": @"No measure"}];
  // a note the window says itself, in the Mac's language: no source says a file it saved in a note
  [window sayNote:@"Click the screen to type"];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: a note");
}

/// The approval an agent asks for, in its sheet, put away unanswered.
static void sweepApproval(MVWindow *window) {
  [window askApproval:@{@"id": @"sweep",
                        @"client": @"Acme Test Agent",
                        @"name": @"manage_app clear",
                        @"device": @"iPhone 17 Pro Max (iOS 27.2)",
                        @"doing": @"Clear the data of dev.appdyno.fixture",
                        @"lost": @"All it keeps there is lost for good",
                        @"sound": @NO}];
  for (int tries = 0; tries < 20 && !window.nsWindow.attachedSheet; tries++) MVPump(0.05);
  NSWindow *sheet = window.nsWindow.attachedSheet;
  if (sheet) {
    sheet.appearance = window.nsWindow.appearance;
    MVSweepLook(sheet, @"sheet: an approval");
  } else MVSweepMissing(@"sheet: an approval");
  [window askApproval:@{}];
  MVPump(0.1);
}

/// The bar beside an open Inspector, at the least width a window holds both: the device's name, and what goes on.
static void sweepBeside(NSAppearanceName appearance, NSSize size) {
  MVWindow *window = made(appearance, size, @{});
  [window setStatus:@{@"state": @"live"}];
  [window showPane:MVPaneLogs];
  [window.nsWindow setContentSize:NSMakeSize(MAX(size.width, 380 + MVInspectorOpens), size.height)];
  [window showAgent:@{@"driving": @YES,
                      @"client": @"Acme Test Agent"}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: an agent driving, beside the Inspector");
  [window showAgent:@{@"driving": @NO}];
  [window showFlow:@{@"on": @YES}];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: a flow recorded, beside the Inspector");
  [window showFlow:@{@"on": @NO}];
  [window.nsWindow orderOut:nil];
}

void MVSweepStates(NSAppearanceName appearance, NSSize size) {
  // what a window says to its parent stays here: an approval put away, a note's own
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *window = made(appearance, size, @{});
  [window setStatus:@{@"state": @"live"}];
  sweepCards(window);
  sweepOverLive(window);
  sweepApproval(window);
  // a turned picture, as a device on its side sends it
  [window setPicture:CGSizeMake(2868, 1320)];
  [window.nsWindow setContentSize:size];
  MVPump(0.05);
  MVSweepLook(window.nsWindow, @"state: turned");
  [window.nsWindow orderOut:nil];
  sweepBeside(appearance, size);
  // an agent's window, which waits for a person's click before it takes any
  MVWindow *agents = made(appearance, size, @{@"input": @"click"});
  [agents setStatus:@{@"state": @"live"}];
  MVPump(0.05);
  MVSweepLook(agents.nsWindow, @"state: an agent's window before a click");
  [agents.nsWindow orderOut:nil];
  MVTapEmits(nil);
}

// who holds each is the window's own words, in a row whose other words are the device's, and judged whole as they are
void MVSweepHeld(MVHub *hub, NSArray<NSDictionary *> *devices) {
  NSMutableDictionary *sim = [devices[0] mutableCopy], *unread = [devices[1] mutableCopy], *phone = [devices[3] mutableCopy];
  sim[@"held"] = @{@"by": @"appdyno mcp"};
  unread[@"state"] = @"running";
  unread[@"unread"] = @"Acme Agent";
  phone[@"held"] = @{@"by": @"appdyno mcp",
                     @"as": @"android",
                     @"selected": @YES};
  [hub show:@{@"devices": @[sim, unread, devices[2], phone],
              @"kinds": @[@{@"kind": @"simulator"}, @{@"kind": @"emulator"}]}];
  MVPump(0.05);
  NSSet *told = [NSSet setWithObjects:sim[@"id"], unread[@"id"], phone[@"id"], nil];
  MVList *list = [hub valueForKey:@"_list"];
  NSTableView *table = [list valueForKey:@"_table"];
  for (NSInteger at = 0; at < table.numberOfRows; at++) {
    MVRowCell *cell = [table viewAtColumn:0 row:at makeIfNecessary:YES];
    NSView *beneath = [cell isKindOfClass:MVRowCell.class] ? cell.subtitle : nil;
    if ([told containsObject:list.rows[(NSUInteger)at].key ?: @""] && [beneath respondsToSelector:NSSelectorFromString(@"content")]) [beneath setValue:@NO forKey:@"content"];
  }
}
