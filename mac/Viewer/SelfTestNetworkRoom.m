// The Network window with no list in it: what stands in the middle of its room before a capture, as the first request is
// waited for, where a capture did not start and where nothing matches: a title, a sentence and what a person can do. The
// Inspector's button that starts one, and a HAR file dropped on the window.
#import "NetworkPane.h"
#import "Place.h"
#import "Recent.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"
#import <objc/runtime.h>

static NSString *wordsOf(MVNetworkPane *pane, NSString *name) {
  NSTextField *field = (NSTextField *)MVFindNamed(pane, name);
  return field.isHiddenOrHasHiddenAncestor ? @"" : field.stringValue;
}

static BOOL waits(MVNetworkPane *pane) {
  NSView *spinner = MVFindNamed(pane, @"networkRoomWaits");
  return spinner && !spinner.isHiddenOrHasHiddenAncestor;
}

/// How far the middle of what stands in the room is from the pane's own, across, and how wide it is.
static NSRect stands(MVNetworkPane *pane) {
  NSView *all = MVFindNamed(pane, @"networkRoom");
  return [all convertRect:all.bounds toView:pane];
}

static NSDictionary *off(NSArray<NSString *> *ways) {
  return @{@"op": @"network",
           @"capturing": @NO,
           @"ways": ways};
}

static void checkFresh(MVNetworkPane *pane) {
  [pane show:off(@[@"probe"])];
  [pane.home layoutIfNeeded];
  NSTextField *title = (NSTextField *)MVFindNamed(pane, @"networkRoomTitle");
  NSRect at = stands(pane);
  double middle = (NSMaxY(pane.bounds) - NSMidY(at)) / NSHeight(pane.bounds);
  MVCheck(@"room: before a capture its title, one sentence and Start stand in the middle, no wider than a person reads", [title.stringValue isEqual:MVWord(@"See this app's requests")] && title.font.pointSize == 20 && [wordsOf(pane, @"networkRoomWords") isEqual:MVWord(@"Starting restarts the app. No proxy and no certificate are needed.")] && MVStands(MVFindNamed(pane, @"networkBegin"), pane) && fabs(NSMidX(at) - NSMidX(pane.bounds)) <= 1 && NSWidth(at) <= 360 && middle > 0.35 && middle < 0.52, [NSString stringWithFormat:@"%@ | %@ | %@ at %.2f", title.stringValue, wordsOf(pane, @"networkRoomWords"), NSStringFromRect(at), middle]);
  NSButton *more = (NSButton *)MVFindNamed(pane, @"networkRoomMore");
  BOOL shut = !wordsOf(pane, @"networkRoomDetail").length;
  [more performClick:nil];
  [pane.home layoutIfNeeded];
  NSString *detail = wordsOf(pane, @"networkRoomDetail");
  MVCheck(@"room: what a capture sees and does not is a click away", shut && [detail containsString:@"Network.framework"] && MVStands(MVFindNamed(pane, @"networkRoomDetail"), pane) && more.isAccessibilityExpanded, detail);
  [more performClick:nil];
  MVCheck(@"room: and folded again", !wordsOf(pane, @"networkRoomDetail").length, wordsOf(pane, @"networkRoomDetail"));
  MVTestTurkish(YES);
  [pane show:off(@[@"probe"])];
  NSString *inTurkish = ((MVEmptyState *)[pane valueForKey:@"_card"]).detail;
  MVTestTurkish(NO);
  MVCheck(@"room: what a capture sees is said in the Mac's language", [inTurkish isEqual:[@[MVInTurkish(@"Lists each request the app makes through URLSession: method, address, status, time and size. While it is in, the app's own certificate check (pinning) is not asked."), MVInTurkish(@"Background sessions and Network.framework are not captured.")] componentsJoinedByString:@" "]], inTurkish);
  NSString *needs = @"Requests show only through an HTTP proxy you run, set on this device. This window changes no proxy: without one it counts what the app sends and receives.";
  NSMutableDictionary *lacks = [off(@[@"dart"]) mutableCopy];
  lacks[@"needs"] = needs;
  [pane show:lacks];
  MVEmptyState *room = [pane valueForKey:@"_card"];
  BOOL aside = ![room.words.stringValue containsString:needs] && [room.detail hasSuffix:needs];
  lacks[@"ways"] = @[@"bytes"];
  [pane show:lacks];
  MVCheck(@"room: what another app would need is with what a way captures, and in sight where nothing lists requests", aside && [room.words.stringValue hasSuffix:needs] && !room.detail, [NSString stringWithFormat:@"%@ | %@", room.words.stringValue, room.detail]);
  [pane show:off(@[@"probe", @"trace", @"bytes"])];
  if (@available(macOS 14.4, *)) {
    NSPopUpButton *way = [pane valueForKey:@"_way"];
    NSArray *says = [way.itemArray valueForKey:@"subtitle"];
    MVCheck(@"room: each other way says in a line what it sees, in the menu it is chosen from", MVStands(way, pane) && ![says containsObject:NSNull.null] && [NSSet setWithArray:says].count == 3, says.description);
  }
}

static void checkWaiting(MVNetworkPane *pane) {
  NSMutableDictionary *m = [MVNetworkProbing(@[]) mutableCopy];
  double now = floor(MVNow().timeIntervalSince1970) * 1000;
  m[@"since"] = @(now - 2000);
  [pane show:m];
  NSString *first = wordsOf(pane, @"networkRoomWords");
  MVCheck(@"room: a capture with no request yet waits for the first, with a sign that it does and what to do", [wordsOf(pane, @"networkRoomTitle") isEqual:MVWord(@"Waiting for the first request")] && waits(pane) && [first isEqual:MVWord(@"Use the app on the device.")], first);
  m[@"since"] = @(now - 11000);
  [pane show:m];
  NSString *late = wordsOf(pane, @"networkRoomWords");
  MVCheck(@"room: after ten seconds of none it says what this capture does not see", [late containsString:MVWord(@"Not seeing a request?")] && [late containsString:@"Network.framework"], late);
  m[@"entries"] = @[MVNetworkRequest(1, @"GET", @"https://api.test/v1/a", 200, 20)];
  [pane show:m];
  m[@"entries"] = @[];
  [pane show:m];
  MVCheck(@"room: a list cleared waits for the next request, and doubts nothing", [wordsOf(pane, @"networkRoomTitle") isEqual:MVWord(@"Waiting for the next request")] && ![wordsOf(pane, @"networkRoomWords") containsString:MVWord(@"Not seeing a request?")], wordsOf(pane, @"networkRoomTitle"));
}

/// A Flutter app captured in the app lists nothing for good, and the room named what that way does not see and no more:
/// the way beside it that lists those requests stood only in the menu a capture that runs has put away.
static void checkAnotherWay(MVNetworkPane *pane) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  NSArray *cases = @[@[@[@"probe", @"dart", @"bytes"], @"probe", @"Dart VM"], @[@[@"dart", @"probe", @"trace"], @"dart", @"In-App Capture, Trace"], @[@[@"proxy", @"trace"], @"proxy", @"Trace"], @[@[@"probe", @"bytes", @"packets"], @"probe", @""]];
  for (NSNumber *turkish in @[@NO, @YES])
    for (NSArray *one in cases) {
      MVTestTurkish(turkish.boolValue);
      [pane show:off(one[0])];
      NSMutableDictionary *m = [MVNetworkProbing(@[]) mutableCopy];
      m[@"capturing"] = one[1];
      double now = floor(MVNow().timeIntervalSince1970) * 1000;
      NSMutableArray<NSString *> *names = [NSMutableArray array];
      for (NSString *name in [one[2] componentsSeparatedByString:@", "])
        if (name.length) [names addObject:MVWord(name)];
      NSString *lead = [MVWord(@"Stop this capture to choose another way: %@.") componentsSeparatedByString:@"%@"].firstObject;
      m[@"since"] = @(now - 2000);
      [pane show:m];
      NSString *first = wordsOf(pane, @"networkRoomWords");
      m[@"since"] = @(now - 11000);
      [pane show:m];
      NSString *late = wordsOf(pane, @"networkRoomWords");
      BOOL says = names.count ? [late containsString:MVFormat(@"Stop this capture to choose another way: %@.", @[[names componentsJoinedByString:@", "]])] : ![late containsString:lead];
      if (!says || [first containsString:lead] || ![late containsString:MVWord(@"Not seeing a request?")]) [wrong addObject:[NSString stringWithFormat:@"%@: %@", one[1], late]];
    }
  MVTestTurkish(NO);
  [pane show:off(@[@"probe"])];
  MVCheck(@"room: after ten seconds of none it names the other ways that list requests, where there are any", !wrong.count, [wrong componentsJoinedByString:@" | "]);
}

static void checkRefused(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  [pane show:off(@[@"probe"])];
  [sent removeAllObjects];
  [pane choose:@"networkGo"];
  NSString *why = @"Open an app of yours to capture its requests";
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": why}];
  NSButton *begin = (NSButton *)MVFindNamed(pane, @"networkBegin");
  MVCheck(@"room: a capture that did not start says why where it was started, once, with the way to try again", [wordsOf(pane, @"networkRoomTitle") isEqual:MVWord(@"The capture did not start")] && [wordsOf(pane, @"networkRoomWords") isEqual:MVWord(why)] && [begin.title isEqual:MVWord(@"Try Again")] && pane.answer.hidden, [NSString stringWithFormat:@"%@ | %@ | %@", wordsOf(pane, @"networkRoomTitle"), wordsOf(pane, @"networkRoomWords"), begin.title]);
  [begin performClick:nil];
  MVCheck(@"room: tried again, it asks for the same capture and no longer says that it failed", sent.count == 2 && [sent[1] isEqual:sent[0]] && [begin.title isEqual:MVWord(@"Start")], sent.description);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @YES,
               @"text": @"Capture started"}];
}

static void checkNone(MVNetworkPane *pane) {
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://api.test/v1/a", 200, 20)])];
  pane.filter.words = @"trace-9f2c";
  // asked once typing stops
  MVPump(0.5);
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"since": @1793000000000,
               @"bodies": @YES,
               @"entries": @[MVNetworkRequest(1, @"GET", @"https://api.test/v1/a", 200, 20)],
               @"inside": @[@{}],
               @"sought": @{@"words": @"trace-9f2c"}}];
  NSButton *clear = (NSButton *)MVFindNamed(pane, @"networkUnfilter");
  NSString *title = wordsOf(pane, @"networkNoneTitle"), *button = clear.title;
  MVCheck(@"room: a search with no match names what was searched for, and clears it", [title isEqual:MVFormat(@"No request has “%@”", @[@"trace-9f2c"])] && [button isEqual:MVWord(@"Clear Search")] && MVStands(clear, pane), [NSString stringWithFormat:@"%@ | %@", title, button]);
  [clear performClick:nil];
  pane.filter.failedOnly = YES;
  title = wordsOf(pane, @"networkNoneTitle");
  button = clear.title;
  MVCheck(@"room: narrowed by the bar alone, it offers the whole list", [title isEqual:MVWord(@"No matching requests")] && [button isEqual:MVWord(@"Show All")], [NSString stringWithFormat:@"%@ | %@", title, button]);
  [clear performClick:nil];
  MVCheck(@"room: and the list is whole again", pane.rows.count == 1, @(pane.rows.count).stringValue);
}

/// A capture that ended with its list: a line over it says what it still takes, with the way to a new one.
static void checkEnded(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSDictionary *one = MVNetworkRequest(1, @"GET", @"https://api.test/v1/a", 200, 20);
  [pane show:MVNetworkProbing(@[one])];
  NSButton *again = (NSButton *)MVFindNamed(pane, @"networkAnew");
  BOOL none = again.isHiddenOrHasHiddenAncestor;
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"kept": @YES,
               @"bodies": @YES,
               @"ways": @[@"probe"],
               @"entries": @[one]}];
  // how many lines it takes is known a pass after its width is
  MVPump(0.05);
  [sent removeAllObjects];
  NSTextField *note = [pane valueForKey:@"_note"];
  NSRect line = [note convertRect:note.bounds toView:nil], button = [again convertRect:again.bounds toView:nil];
  MVCheck(@"room: what the ended capture still takes is one line, level with its button", NSHeight(line) < 20 && fabs(NSMidY(line) - NSMidY(button)) <= 1, [NSString stringWithFormat:@"%@ | %@", NSStringFromRect(line), NSStringFromRect(button)]);
  BOOL stands = MVStands(again, pane) && NSMinY([again convertRect:again.bounds toView:nil]) > NSMaxY([pane.rows.count ? [pane valueForKey:@"_split"] : pane convertRect:[[pane valueForKey:@"_split"] bounds] toView:nil]) - 1;
  [again performClick:nil];
  MVCheck(@"room: a capture that ended says over its list what it still takes, with Start Again beside it", none && stands && [pane.note hasPrefix:MVWord(@"This capture has ended. You can still read, compare, copy and save its requests.")] && [sent.firstObject[@"name"] isEqual:@"networkStart"], [NSString stringWithFormat:@"%d %d %@ | %@", none, stands, pane.note, sent]);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"Open an app of yours to capture its requests"}];
  MVCheck(@"room: where a list stands, a capture that did not start says why at the foot, and the list stays", [pane.answer.said isEqual:MVWord(@"Open an app of yours to capture its requests")] && MVStands(pane.answer, pane) && pane.rows.count == 1, pane.answer.said);
}

/// Words cleared just before a capture ends: the search about to be asked of it is asked of no one, and turns no wheel.
static void checkSeekEnds(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray *one = @[MVNetworkRequest(1, @"GET", @"https://api.test/v1/a", 200, 20)];
  [pane show:MVNetworkProbing(one)];
  pane.filter.words = @"trace-9f2c";
  MVPump(0.5);
  pane.filter.words = @"";
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"kept": @YES,
               @"bodies": @YES,
               @"ways": @[@"probe"],
               @"entries": one}];
  [sent removeAllObjects];
  MVPump(0.5);
  MVCheck(@"room: words cleared as the capture ends leave no search going on", !pane.filter.searching && !sent.count, sent.description);
}

/// In the Inspector the one button a person came for is the one that begins: Start with nothing captured, then the window.
static void checkSide(void) {
  MVNetworkSide *side = [[MVNetworkSide alloc] initWithFrame:NSMakeRect(0, 0, 320, 600)];
  MVAccentButton *go = (MVAccentButton *)MVFindNamed(side, @"networkGo"), *open = (MVAccentButton *)MVFindNamed(side, @"networkOpenWindow");
  [side.pane show:off(@[@"probe"])];
  BOOL starts = !go.quiet && open.quiet && !go.hidden;
  [side.pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://api.test/v1/a", 200, 20)])];
  MVCheck(@"room: the Inspector's main button is Start with nothing captured, and Open Network Window once there is", starts && go.quiet && !open.quiet, [NSString stringWithFormat:@"%d, go quiet %d, open quiet %d", starts, go.quiet, open.quiet]);
  [side.pane leaveHome];
}

static void checkDrop(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMutableArray<NSPasteboard *> *boards = [NSMutableArray array];
  id<NSDraggingDestination> root = (id<NSDraggingDestination>)pane;
  [sent removeAllObjects];
  BOOL text = [root draggingEntered:(id<NSDraggingInfo>)MVTestDropOf(@"/tmp/builds/notes.txt", boards)] == NSDragOperationNone && pane.layer.borderWidth == 0;
  id har = MVTestDropOf(@"/tmp/runs/checkout.har", boards);
  BOOL takes = [root draggingEntered:har] == NSDragOperationCopy && pane.layer.borderWidth > 0;
  // a test's window notes nothing in Open Recent: what it is handed is heard here
  NSMutableArray<NSString *> *noted = [NSMutableArray array];
  Method opened = class_getClassMethod(MVRecentFiles.class, @selector(opened:));
  IMP hears = imp_implementationWithBlock(^(__unused id recent, NSString *file) {
    [noted addObject:file];
  });
  IMP notes = method_setImplementation(opened, hears);
  BOOL done = [root performDragOperation:har];
  method_setImplementation(opened, notes);
  imp_removeBlock(hears);
  MVCheck(@"room: a HAR file dropped on the window is listed in Open Recent", [noted isEqual:@[@"/tmp/runs/checkout.har"]], [noted componentsJoinedByString:@" "]);
  MVCheck(@"room: a HAR file dropped on the window opens in it, its edge ringed while it is held, and no other file is taken", text && takes && done && pane.layer.borderWidth == 0 && [sent isEqual:(@[@{@"op": @"control", @"name": @"networkHar", @"file": @"/tmp/runs/checkout.har"}])], [NSString stringWithFormat:@"text %d takes %d done %d %@", text, takes, done, sent]);
  for (NSPasteboard *board in boards) [board releaseGlobally];
}

void MVCheckNetworkRoom(void) {
  MVNetworkSide *side = [MVNetworkSide new];
  MVNetworkPane *pane = side.pane;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    if (![message[@"op"] isEqual:@"paneWatch"]) [sent addObject:message];
  };
  [pane openWindow:YES];
  MVPump(0.05);
  checkFresh(pane);
  checkWaiting(pane);
  checkAnotherWay(pane);
  checkRefused(pane, sent);
  checkNone(pane);
  checkEnded(pane, sent);
  checkSeekEnds(pane, sent);
  checkDrop(pane, sent);
  [pane leaveHome];
  checkSide();
}
