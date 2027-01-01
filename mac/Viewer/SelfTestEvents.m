// The Inspector's Events: everything the timeline holds in one list, the newest first, narrowed by what it is and by words,
// and what is chosen in it looked at on the timeline, as what is chosen there is chosen here.
#import "Activity.h"
#import "PaneHead.h"
#import "Place.h"
#import "Poke.h"
#import "SelfTestTimeline.h"
#import "Timeline.h"
#import "WindowParts.h"
#import "Words.h"

/// Ahead of what `MVTellTimeline` tells: the last of it, 20 s before.
static const double kAt = 1700000000000;

static MVOutline *listOf(MVActivityPane *pane) {
  return pane.eventList;
}

/// Each row as it is drawn, its title and the line beneath it.
static NSArray<NSString *> *rowsOf(MVActivityPane *pane) {
  return pane.rowsSeen;
}

static NSString *headOf(MVActivityPane *pane) {
  return pane.head.line.stringValue;
}

static NSView *_Nullable partNamed(NSView *view, NSString *name) {
  if ([view.identifier isEqual:name]) return view;
  for (NSView *part in view.subviews) {
    NSView *found = partNamed(part, name);
    if (found) return found;
  }
  return nil;
}

static void choose(MVActivityPane *pane, NSInteger row) {
  [pane chooseRow:row];
  MVPump(0.05);
}

/// What is said of more, where a list holds thousands.
static NSDictionary *thousands(NSUInteger count) {
  NSMutableArray *calls = [NSMutableArray array];
  for (NSUInteger at = 0; at < count; at++) [calls addObject:@{@"at": @(kAt - 1000000 + (double)at * 200),
                                                               @"ms": @40,
                                                               @"ok": @(at % 50 != 0),
                                                               @"said": @"Tapped Basket"}];
  return @{@"calls": calls};
}

/// All of it by time, what each row says, and the choice of what is listed.
static void checkList(MVActivityPane *pane) {
  NSArray<NSString *> *rows = rowsOf(pane);
  NSString *all = [rows componentsJoinedByString:@" | "];
  MVCheck(@"events: each thing that happened is a row, the newest first", rows.count == 18 && [rows.firstObject hasPrefix:@"GET /v1/orders/42\n200 · 120 ms"] && [rows.lastObject hasPrefix:@"Launched Shop\nAcme Agent · 1"], all);
  MVCheck(@"events: a person's own touch, a step that failed and a line of the log each say what they are", [all containsString:@"You tapped\nIn this window"] && [all containsString:@"Could not tap “Pay”\nNot on the screen"] && [all containsString:@"Checkout: the card was declined\nError"], all);
  MVCheck(@"events: the line over them counts what failed", [headOf(pane) isEqual:@"18 events · 2 problems"], headOf(pane));
  [pane showProblems];
  rows = rowsOf(pane);
  MVCheck(@"events: only what failed", rows.count == 2 && [rows[0] hasPrefix:@"POST /v1/checkout\n500"] && [rows[1] hasPrefix:@"Could not tap"], [rows componentsJoinedByString:@" | "]);
  [pane showClient];
  rows = rowsOf(pane);
  MVCheck(@"events: an AI client's own work is listed by its runs", listOf(pane).hidden, [rows componentsJoinedByString:@" | "]);
}

/// Narrowed by words, and nothing found.
static void checkSearch(MVActivityPane *pane) {
  [pane showAll];
  NSSearchField *search = [pane valueForKey:@"_search"];
  search.stringValue = @"checkout";
  [search sendAction:search.action to:search.target];
  NSUInteger found = pane.lines;
  search.stringValue = @"no such thing";
  [search sendAction:search.action to:search.target];
  NSString *said = [[MVWindowParts(pane.window) valueForKey:@"text"] componentsJoinedByString:@" | "];
  MVCheck(@"events: a search finds each by its words, and says where there is none", found == 5 && pane.lines == 0 && [said containsString:@"Nothing matches “no such thing”"], [NSString stringWithFormat:@"%lu found, then %@", (unsigned long)found, said]);
  search.stringValue = @"";
  [search sendAction:search.action to:search.target];
}

/// One chosen here is looked at on the timeline, one chosen there is chosen here, and live again none is.
static void checkTogether(MVWindow *window, MVActivityPane *pane) {
  MVTimeline *line = window.timeline;
  __block NSInteger opened = -1;
  void (^was)(NSInteger) = line.onRequest;
  line.onRequest = ^(NSInteger request) {
    opened = request;
  };
  choose(pane, 1);
  NSString *says = line.says;
  NSButton *open = (NSButton *)partNamed(pane, @"eventRequest");
  BOOL offered = !open.hidden;
  [open performClick:nil];
  MVCheck(@"events: one chosen is looked at on the timeline, and a request offers to be opened", [says containsString:@"POST /v1/checkout · 201"] && offered && opened == 5, [NSString stringWithFormat:@"%@, offered %d, opened %ld", says, offered, (long)opened]);
  [line stepBy:-1 problems:YES];
  MVPump(0.05);
  MVCheck(@"events: one gone to on the timeline is chosen here, in sight", [listOf(pane).selected.title isEqual:@"POST /v1/checkout"] && [listOf(pane).selected.detail hasPrefix:@"500"], listOf(pane).selected.detail);
  [line goLive];
  MVPump(0.05);
  MVCheck(@"events: the device live again, none is chosen", !listOf(pane).selected && open.hidden, listOf(pane).selected.title);
  line.onRequest = was;
}

/// A row's own menu, by a right click on it: what it offers, and what its Copy puts on the pasteboard.
static NSArray<NSString *> *menuOn(MVActivityPane *pane, NSInteger row, NSString **copied) {
  NSOutlineView *table = listOf(pane).outlineView;
  NSRect at = [table convertRect:[table rectOfRow:row] toView:nil];
  NSEvent *right = [NSEvent mouseEventWithType:NSEventTypeRightMouseDown location:NSMakePoint(NSMidX(at), NSMidY(at)) modifierFlags:0 timestamp:0 windowNumber:table.window.windowNumber context:nil eventNumber:0 clickCount:1 pressure:1];
  NSMenu *menu = [table menuForEvent:right];
  [menu.delegate menuNeedsUpdate:menu];
  NSArray<NSString *> *offered = [menu.itemArray valueForKey:@"title"];
  [MVPlaceBoard() clearContents];
  if (menu.numberOfItems) [menu performActionForItemAtIndex:menu.numberOfItems - 1];
  *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  [table didCloseMenu:menu withEvent:right];
  return offered;
}

/// What a row's menu does, ⌘C on the one chosen, and Esc, which goes back to the device as it is.
static void checkActs(MVWindow *window, MVActivityPane *pane) {
  NSString *copied;
  NSArray<NSString *> *onRequest = menuOn(pane, 0, &copied);
  MVCheck(@"events: a request's menu opens it and copies it as its row says it", [onRequest isEqual:@[@"Open Request", @"Copy Event"]] && [copied hasPrefix:@"GET /v1/orders/42 · 200 · 120 ms · "], [NSString stringWithFormat:@"%@: %@", [onRequest componentsJoinedByString:@", "], copied]);
  NSArray<NSString *> *onTouch = menuOn(pane, 2, &copied);
  MVCheck(@"events: and one that is no request is copied alone", [onTouch isEqual:@[@"Copy Event"]] && [copied hasPrefix:@"You tapped · In this window · "], [NSString stringWithFormat:@"%@: %@", [onTouch componentsJoinedByString:@", "], copied]);
  choose(pane, 1);
  [MVPlaceBoard() clearContents];
  [listOf(pane).outlineView tryToPerform:@selector(copy:) with:nil];
  copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString];
  MVCheck(@"events: Edit › Copy copies the one chosen", [copied hasPrefix:@"POST /v1/checkout · 201 · 96 ms · "], copied);
  BOOL past = window.timeline.moment != MVLiveMoment;
  [window.nsWindow makeFirstResponder:listOf(pane).outlineView];
  [window.nsWindow sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.nsWindow.windowNumber context:nil characters:@"\e" charactersIgnoringModifiers:@"\e" isARepeat:NO keyCode:53]];
  MVPump(0.05);
  MVCheck(@"events: Esc in the list brings the device back live", past && window.timeline.moment == MVLiveMoment && !listOf(pane).selected, window.timeline.says);
}

/// What comes while it is read, and what comes while it is not.
static void checkComing(MVWindow *window, MVActivityPane *pane) {
  MVTimeline *line = window.timeline;
  NSDictionary *asked = @{@"id": @7,
                          @"at": @"2023-11-14T22:13:19.000Z",
                          @"method": @"GET",
                          @"url": @"https://api.shop.test/v1/late",
                          @"inFlight": @YES};
  void (^network)(NSDictionary *) = ^(NSDictionary *entry) {
    [line take:@"network"
        message:@{@"capturing": @"probe",
                  @"since": @(kAt - 170000),
                  @"entries": @[entry]}];
    MVPump(0.35);
  };
  network(asked);
  NSString *waits = rowsOf(pane).firstObject;
  choose(pane, 0);
  NSMutableDictionary *answered = [asked mutableCopy];
  [answered removeObjectForKey:@"inFlight"];
  [answered addEntriesFromDictionary:@{@"status": @503,
                                       @"ms": @900}];
  network(answered);
  NSString *ended = rowsOf(pane).firstObject;
  MVCheck(@"events: a request stands from its start, and the same row says how it ended, chosen still", [waits hasPrefix:@"GET /v1/late\nWaiting for an answer"] && [ended hasPrefix:@"GET /v1/late\n503"] && [listOf(pane).selected.detail hasPrefix:@"503"], [NSString stringWithFormat:@"%@ then %@", waits, ended]);
  [line goLive];
  [window showPane:MVPaneLogs];
  MVPump(0.05);
  [line take:@"timeline"
      message:@{@"mine": @[@{@"id": @9,
                             @"at": @(kAt - 10),
                             @"ms": @90,
                             @"said": @"You tapped"}]}];
  MVPump(0.35);
  NSUInteger unseen = listOf(pane).outlineView.numberOfRows > 0 ? listOf(pane).rows.count : 0;
  [window showPane:MVPaneActivity];
  MVPump(0.05);
  MVCheck(@"events: nothing is listed while another pane shows, and all of it as this one does again", unseen == 19 && listOf(pane).rows.count == 20, [NSString stringWithFormat:@"%lu then %lu", (unsigned long)unseen, (unsigned long)listOf(pane).rows.count]);
}

/// A call is told as it ends, after what came while it ran: each of a pass stands where its time is, not where it came.
static void checkPlaces(MVWindow *window, MVActivityPane *pane) {
  NSArray<NSString *> *was = rowsOf(pane);
  [window.timeline take:@"activity"
                message:@{@"calls": @[@{@"at": @(kAt - 500),
                                        @"ms": @400,
                                        @"ok": @YES,
                                        @"said": @"Opened a link"},
                                      @{@"at": @(kAt - 900000),
                                        @"ms": @40,
                                        @"ok": @YES,
                                        @"said": @"Launched an app"}]}];
  MVPump(0.35);
  NSArray<NSString *> *rows = rowsOf(pane);
  NSMutableArray<NSNumber *> *tops = [NSMutableArray array];
  for (NSInteger row = 0; row < listOf(pane).outlineView.numberOfRows; row++) [tops addObject:@(NSMinY([listOf(pane).outlineView rowViewAtRow:row makeIfNecessary:YES].frame))];
  BOOL inTurn = [tops isEqual:[tops sortedArrayUsingSelector:@selector(compare:)]];
  MVCheck(@"events: one told late stands where its time is, and the oldest at the foot", rows.count == was.count + 2 && [rows[0] isEqual:was[0]] && [rows[1] hasPrefix:@"Opened a link"] && [rows.lastObject hasPrefix:@"Launched an app"] && inTurn, [rows componentsJoinedByString:@" | "]);
}

/// Thousands, and one more: no pass of the main thread is a hitch.
static void checkMany(MVWindow *window, MVActivityPane *pane) {
  MVTimeline *line = window.timeline;
  [line take:@"activity" message:thousands(3000)];
  MVPumpUntil(2, ^BOOL {
    return listOf(pane).rows.count > 3000;
  });
  double at = kAt - 5;
  NSUInteger came = listOf(pane).rows.count;
  double longest = MVLongestPassMs(NULL, ^{}, ^{
    for (int more = 0; more < 5; more++) {
      [line take:@"timeline"
          message:@{@"mine": @[@{@"id": @(20 + more),
                                 @"at": @(at + more),
                                 @"ms": @1,
                                 @"said": @"You tapped"}]}];
      MVPump(0.25);
      // a Mac with its cores taken lists it later
      MVPumpUntil(2, ^BOOL {
        return listOf(pane).rows.count > came + (NSUInteger)more;
      });
    }
  });
  NSUInteger more = listOf(pane).rows.count - came;
  MVCheck(@"events: each that comes among thousands is listed", more == 5, [NSString stringWithFormat:@"%lu came", (unsigned long)more]);
  MVJudgeTime(@"speed: one that comes to the Events over 3,000 is listed and drawn", longest < 50, [NSString stringWithFormat:@"%.1f ms, the longest pass (budget 50 ms)", longest]);
}

void MVCheckEvents(void) {
  @autoreleasepool {
    MVWindow *window = [MVWindow new];
    window.behind = YES;
    [window configure:@{@"title": @"events",
                        @"look": @{@"controls": @[@"home"]}}];
    [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
    [window setStatus:@{@"state": @"live"}];
    MVCheck(@"events: the Inspector begins with them", window.inspector.chosen == MVPaneActivity, nil);
    [window showPane:MVPaneActivity];
    MVTellTimeline(window);
    MVPump(0.5);
    [window.nsWindow layoutIfNeeded];
    MVActivityPane *pane = window.inspector.activity;
    checkList(pane);
    checkSearch(pane);
    checkTogether(window, pane);
    checkActs(window, pane);
    checkComing(window, pane);
    checkPlaces(window, pane);
    checkMany(window, pane);
    [window leave];
  }
}
