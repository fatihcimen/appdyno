// Settings' text size chosen with Network panes open: four windows of 5,000 requests each take it in passes of their own,
// none of them felt, and each ends at it; a pane in no window, closed, or in an Inspector showing another, keeps it, doing
// nothing, until it is shown, and a request opened as it opens, or as rows come to it, finds it taken. Each way a part of
// it comes into sight again has its check: the summary chosen again, the window opened, the list as rows come or the
// rules close, the card opened, the tree switched on, a request's own window opened again, a window uncovered.
#import "Choices.h"
#import "Inspector.h"
#import "List.h"
#import "Network.h"
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Window.h"

static NSDictionary *asked(NSInteger number) {
  return @{@"id": @(number),
           @"method": @"GET",
           @"url": [NSString stringWithFormat:@"https://api.test/v1/items/%ld", (long)number],
           @"status": @200,
           @"ms": @(number % 300)};
}

/// `count` requests, numbered from 10,000.
static NSArray<NSDictionary *> *requests(NSInteger count) {
  NSMutableArray<NSDictionary *> *many = [NSMutableArray array];
  for (NSInteger i = 0; i < count; i++) [many addObject:asked(10000 + i)];
  return many;
}

/// Each pane the checks made, kept weakly: all are to be gone before the check that comes next.
static NSHashTable<MVNetworkPane *> *gMade;

/// How many of them are still alive, read in a pool of its own, which would hold them past the read.
static NSUInteger alive(void) {
  @autoreleasepool {
    return gMade.allObjects.count;
  }
}

/// A pane of `count` requests, in a window of its own behind or in none.
static MVNetworkPane *filled(NSInteger count, BOOL shown) {
  MVNetworkPane *pane = [MVNetworkPane new];
  [gMade addObject:pane];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  if (shown) [pane openWindow:YES];
  [pane show:MVNetworkProbing(requests(count))];
  MVPumpUntil(5, ^BOOL {
    return pane.rows.count >= (NSUInteger)count;
  });
  return pane;
}

/// What the pane's list stands at: the height of its rows.
static CGFloat rowOf(MVNetworkPane *pane) {
  return ((MVNetworkTable *)[pane valueForKey:@"_list"]).tableView.rowHeight;
}

/// Request `number` whole, as the capture keeps it: a JSON body came back.
static NSDictionary *whole(NSInteger number) {
  NSString *body = @"{\"data\":{\"user\":{\"name\":\"Grace\"}},\"items\":[1,2]}";
  return @{@"id": @(number),
           @"request": asked(number),
           @"kept": @YES,
           @"responseHeaders": @[@{@"name": @"Content-Type", @"value": @"application/json"}],
           @"responseBody": body,
           @"responseBodySize": @(body.length)};
}

/// What a request's card stands at on a JSON body: the height of its tree's rows.
static CGFloat bodyOf(NSView *card) {
  return ((NSOutlineView *)MVViewNamed(card, @"networkTreeRows")).rowHeight;
}

static void taken(void) {
  MVPumpUntil(3, ^BOOL {
    return !MVPassesDue();
  });
}

/// The size chosen while the Inspector shows Logs: the Network pane's summary takes it as Network is chosen again.
static void checkChosenAgain(void) {
  MVTapEmits(^(__unused NSDictionary *message){});
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"sized",
                      @"look": @{@"controls": @[@"home"]}}];
  [window showPane:MVPaneNetwork];
  taken();
  MVNetworkPane *pane = window.inspector.network;
  [pane show:@{@"op": @"network",
               @"capturing": @"probe",
               @"ways": @[@"probe"],
               @"entries": @[asked(1), asked(2), asked(3)]}];
  taken();
  NSTableView *summary = ((MVList *)[pane.side valueForKey:@"_latest"]).documentView;
  CGFloat small = summary.rowHeight;
  [window showPane:MVPaneLogs];
  MVSetPaneText(MVPaneTextLarge);
  taken();
  CGFloat kept = summary.rowHeight;
  [window showPane:MVPaneNetwork];
  taken();
  CGFloat chosen = summary.rowHeight;
  MVCheck(@"network: a text size chosen while the Inspector shows another pane reaches the Network pane's summary as it is chosen again", kept == small && chosen > small, [NSString stringWithFormat:@"a row %.0f pt at Small, %.0f while Logs showed, %.0f chosen again", small, kept, chosen]);
  MVSetPaneText(MVPaneTextSmall);
  taken();
  MVTapEmits(nil);
  // a device's own window closed ends the process
  [window.nsWindow orderOut:nil];
}

/// Small chosen with the window closed on a list at Large, then a request opened as the window opens, in one pass, as a
/// row of its summary opens it: the list takes Small before its columns give the card its room.
static void checkOpenedOn(void) {
  MVNetworkPane *pane = filled(50, YES);
  CGFloat small = rowOf(pane);
  MVSetPaneText(MVPaneTextLarge);
  taken();
  [pane openWindow:NO];
  MVSetPaneText(MVPaneTextSmall);
  taken();
  CGFloat kept = rowOf(pane);
  [pane openWindow:YES];
  [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKey:@"10007"];
  CGFloat room = NSWidth(((NSView *)[pane valueForKey:@"_detailView"]).frame), now = rowOf(pane);
  MVCheck(@"network: a request opened as its window opens, on a text size chosen while it was closed, stands at that size and the card has its room", kept > small && now == small && room >= 400, [NSString stringWithFormat:@"a row %.0f pt at Small, %.0f kept closed, %.0f opened; the card %.0f wide", small, kept, now, room]);
  [pane leaveHome];
}

/// Small chosen while an open window's list stood empty at Large, then its rows shown and one opened in one pass: the
/// list takes Small before its columns give the card its room.
static void checkEmptied(void) {
  MVNetworkPane *pane = filled(50, YES);
  CGFloat small = rowOf(pane);
  MVSetPaneText(MVPaneTextLarge);
  taken();
  [pane show:MVNetworkProbing(@[])];
  MVSetPaneText(MVPaneTextSmall);
  taken();
  CGFloat kept = rowOf(pane);
  [pane show:MVNetworkProbing(requests(50))];
  [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKey:@"10007"];
  CGFloat room = NSWidth(((NSView *)[pane valueForKey:@"_detailView"]).frame), now = rowOf(pane);
  MVCheck(@"network: a request opened as rows come to a list left empty at a text size since changed, stands at that size and the card has its room", kept > small && now == small && room >= 400, [NSString stringWithFormat:@"a row %.0f pt at Small, %.0f kept while empty, %.0f opened; the card %.0f wide", small, kept, now, room]);
  [pane leaveHome];
}

/// Large chosen while a request's card stood closed on its JSON body: opened again, the card stands at that size at
/// once, its body's text and its tree alike.
static void checkCardAndTree(void) {
  MVNetworkPane *pane = filled(3, YES);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKey:@"10001"];
  [pane show:@{@"op": @"network", @"detail": whole(10001)}];
  NSView *card = [pane valueForKey:@"_detailView"];
  MVNetworkChooseTab((MVNetworkDetailView *)card, @"networkResponse");
  CGFloat (^tree)(void) = ^{
    return bodyOf(card);
  };
  CGFloat (^text)(void) = ^{
    NSTextStorage *words = MVFindText(card, @"networkBodyText").textStorage;
    return words.length ? [(NSFont *)[words attribute:NSFontAttributeName atIndex:0 effectiveRange:NULL] pointSize] : 0;
  };
  for (NSString *mode in @[@"networkText", @"networkTree"]) {
    CGFloat (^sized)(void) = [mode isEqual:@"networkTree"] ? tree : text;
    [list selectKey:@"10001"];
    [MVFindControl(card, mode) performClick:nil];
    CGFloat small = sized();
    [list selectKey:nil];
    MVSetPaneText(MVPaneTextLarge);
    taken();
    CGFloat kept = sized();
    [list selectKey:@"10001"];
    CGFloat opened = sized();
    MVCheck([NSString stringWithFormat:@"network: a request's card opened again on a text size chosen while it stood closed stands at that size at once, %@", mode], small > 0 && kept == small && opened > small, [NSString stringWithFormat:@"%.1f pt at Small, %.1f kept closed, %.1f opened", small, kept, opened]);
    MVSetPaneText(MVPaneTextSmall);
    taken();
  }
  [pane leaveHome];
}

/// The rows of a card's own tables at a text size chosen, each laid out as tall as its words at once: a row left as it
/// was cuts them. Chosen as their tab shows, as another does, and as
/// a body's text stands in place of its tree.
static void checkRowsLaid(void) {
  MVNetworkPane *pane = filled(3, YES);
  [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKey:@"10001"];
  [pane show:@{@"op": @"network", @"detail": whole(10001)}];
  MVNetworkDetailView *card = [pane valueForKey:@"_detailView"];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL all = YES;
  for (NSArray<NSString *> *one in @[@[@"networkResponse", @"networkTreeRows", @"networkTree"], @[@"networkHeaders", @"networkHeaderRows"]])
    for (NSString *shows in @[one[0], @"networkTiming", @"networkText"]) {
      double (^laid)(MVPaneText) = ^(MVPaneText size) {
        BOOL text = [shows isEqual:@"networkText"];
        MVNetworkChooseTab(card, text ? @"networkResponse" : shows);
        if (text) [MVFindControl(card, shows) performClick:nil];
        MVSetPaneText(size);
        taken();
        MVNetworkChooseTab(card, one[0]);
        if (one.count > 2) [MVFindControl(card, one[2]) performClick:nil];
        [pane.home layoutIfNeeded];
        NSTableView *rows = (NSTableView *)MVViewNamed(card, one[1]);
        double high = NSHeight([rows rectOfRow:1]);
        return NSHeight([rows rowViewAtRow:1 makeIfNecessary:YES].frame) == high ? high : -high;
      };
      double small = laid(MVPaneTextSmall), large = laid(MVPaneTextLarge), again = laid(MVPaneTextSmall);
      all = all && small > 0 && large > small * 1.6 && again == small;
      [said addObject:[NSString stringWithFormat:@"%@ over %@ %.0f, %.0f, %.0f", one[0], shows, small, large, again]];
    }
  MVNetworkChooseTab(card, @"networkResponse");
  [MVFindControl(card, @"networkTree") performClick:nil];
  MVCheck(@"network: the rows of a request's card stand as tall as their words at once at a text size chosen, whichever tab showed as it was", all, [said componentsJoinedByString:@"; "]);
  [pane leaveHome];
}

/// The list's rows at a text size chosen and at the one before it again, each laid out as tall as a line of it: the list
/// asks each row's height of its own, as a group's is another.
static void checkListLaid(void) {
  MVNetworkPane *pane = filled(50, YES);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSTableView *rows = list.tableView;
  // narrow, with a card beside it: the list then has fewer columns at a larger text
  [pane.home setContentSize:NSMakeSize(900, 700)];
  [list selectKey:@"10007"];
  [pane show:@{@"op": @"network", @"detail": whole(10007)}];
  NSMutableArray<NSNumber *> *laid = [NSMutableArray array], *said = [NSMutableArray array];
  for (NSNumber *size in @[@(MVPaneTextSmall), @(MVPaneTextMedium), @(MVPaneTextSmall), @(MVPaneTextLarge), @(MVPaneTextSmall)]) {
    MVSetPaneText((MVPaneText)size.integerValue);
    taken();
    [laid addObject:@(NSHeight([rows rectOfRow:3]) - rows.intercellSpacing.height)];
    [said addObject:@(rows.rowHeight)];
  }
  // and wide enough for both at Small alone: at a larger text the card goes under the list, whose columns then all show
  NSSplitView *split = [pane valueForKey:@"_split"];
  BOOL beside = split.vertical;
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *size in @[@(MVPaneTextMedium), @(MVPaneTextLarge)]) {
    MVSetPaneText((MVPaneText)size.integerValue);
    taken();
    [pane.home layoutIfNeeded];
    double shown = NSMaxX([rows rectOfColumn:[rows columnWithIdentifier:@"ms"]]), wide = NSWidth(rows.enclosingScrollView.contentView.bounds);
    if (split.vertical || shown > wide) [cut addObject:[NSString stringWithFormat:@"%@: beside %d, Duration ends at %.0f of %.0f", size, split.vertical, shown, wide]];
  }
  MVSetPaneText(MVPaneTextSmall);
  taken();
  MVCheck(@"network: a larger text puts the card under the list where the window has no room for both at it, with Duration in sight, and a smaller one back beside it", beside && split.vertical && !cut.count, [NSString stringWithFormat:@"%d, %d; %@", beside, split.vertical, [cut componentsJoinedByString:@"; "]]);
  MVCheck(@"network: the list's rows are laid out as tall as a line of the text size chosen, and again of the one before it", [laid isEqual:said] && laid[1].doubleValue > laid[0].doubleValue, [NSString stringWithFormat:@"%@ of %@", [laid componentsJoinedByString:@", "], [said componentsJoinedByString:@", "]]);
  [pane leaveHome];
}

/// What a card says where a tab has nothing to show, as while its request is read, at the size chosen for text.
static void checkNothing(void) {
  MVNetworkPane *pane = filled(3, YES);
  [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKey:@"10001"];
  MVEmptyState *none = [[pane valueForKey:@"_detailView"] valueForKey:@"_none"];
  NSTextField *says = none.title;
  BOOL stands = !says.isHiddenOrHasHiddenAncestor;
  double small = says.font.pointSize;
  MVSetPaneText(MVPaneTextLarge);
  taken();
  double large = says.font.pointSize, made = [(MVEmptyState *)[[MVNetworkDetailView new] valueForKey:@"_none"] title].font.pointSize;
  MVSetPaneText(MVPaneTextSmall);
  taken();
  MVCheck(@"network: what a request's card says where a tab has nothing to show takes the text size chosen", stands && large == small * 2 && made == large && says.font.pointSize == small, [NSString stringWithFormat:@"%d: %.0f pt at Small, %.0f at Large, %.0f on a card made at it, %.0f again", stands, small, large, made, says.font.pointSize]);
  [pane leaveHome];
}

/// The requests chosen stay so as the list takes a text size: a card stood with no row chosen beside it.
static void checkChosenKept(void) {
  MVNetworkPane *pane = filled(50, YES);
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKeys:@[@"10007", @"10003"]];
  CGFloat small = rowOf(pane);
  MVSetPaneText(MVPaneTextLarge);
  taken();
  NSSet<NSString *> *kept = [NSSet setWithArray:list.selectedKeys], *both = [NSSet setWithArray:@[@"10007", @"10003"]];
  MVCheck(@"network: the requests chosen stay chosen as the list takes a text size", rowOf(pane) > small && [kept isEqual:both] && [list.selected.key isEqual:@"10003"], [NSString stringWithFormat:@"a row %.0f pt, then %.0f; chosen after: %@", small, rowOf(pane), [list.selectedKeys componentsJoinedByString:@", "]]);
  MVSetPaneText(MVPaneTextSmall);
  taken();
  [pane leaveHome];
}

/// Large chosen while the rules stand in the card's place: the list beside them takes it at once, and the card, out of
/// sight until then, as they close.
static void checkRulesClosed(void) {
  MVNetworkPane *pane = filled(50, YES);
  [(MVNetworkTable *)[pane valueForKey:@"_list"] selectKey:@"10001"];
  [pane show:@{@"op": @"network", @"detail": whole(10001)}];
  NSView *card = [pane valueForKey:@"_detailView"];
  CGFloat small = rowOf(pane), words = bodyOf(card);
  [pane openRules];
  MVSetPaneText(MVPaneTextLarge);
  taken();
  CGFloat beside = rowOf(pane), kept = bodyOf(card);
  [pane closeRules];
  CGFloat now = bodyOf(card);
  MVCheck(@"network: a text size chosen while the rules stand in the card's place is the list's beside them at once, and the card's as they close", beside > small && rowOf(pane) == beside && words > 0 && kept == words && now > words && MVStands(card, pane), [NSString stringWithFormat:@"a row %.0f pt at Small, %.0f beside the rules, %.0f closed; the card's rows %.1f, %.1f kept, %.1f closed", small, beside, rowOf(pane), words, kept, now]);
  MVSetPaneText(MVPaneTextSmall);
  taken();
  [pane leaveHome];
}

/// Large chosen while a request's own window stood ordered out, as one in the Dock: opened again, its card stands at that
/// size at once.
static void checkRequestWindow(void) {
  MVNetworkPane *pane = filled(3, YES);
  [pane openRequest:@"10001"];
  [pane show:@{@"op": @"network", @"detail": whole(10001)}];
  id own = ((NSDictionary *)[pane valueForKey:@"_windows"])[@"10001"];
  NSView *card = [own valueForKey:@"card"];
  CGFloat small = bodyOf(card);
  [(NSWindow *)[own valueForKey:@"window"] orderOut:nil];
  MVSetPaneText(MVPaneTextLarge);
  taken();
  CGFloat kept = bodyOf(card);
  [pane openRequest:@"10001"];
  CGFloat opened = bodyOf(card);
  MVCheck(@"network: a request's own window opened again on a text size chosen while it stood ordered out, its card stands at that size at once", small > 0 && kept == small && opened > small, [NSString stringWithFormat:@"its rows %.1f pt at Small, %.1f kept ordered out, %.1f opened", small, kept, opened]);
  MVSetPaneText(MVPaneTextSmall);
  taken();
  [pane leaveHome];
}

/// Large chosen while a Network window stood unseen, then seen again with no opening of its own, as one uncovered or shown
/// with the app: AppKit tells of it by the window's occlusion, told here, as a window kept off every screen is covered by
/// none. Its list takes the size a pass after.
static void checkUncovered(void) {
  MVNetworkPane *pane = filled(50, YES);
  CGFloat small = rowOf(pane);
  [pane.home orderOut:nil];
  MVSetPaneText(MVPaneTextLarge);
  taken();
  CGFloat kept = rowOf(pane);
  [pane.home orderBack:nil];
  [NSNotificationCenter.defaultCenter postNotificationName:NSWindowDidChangeOcclusionStateNotification object:pane.home];
  taken();
  CGFloat now = rowOf(pane);
  MVCheck(@"network: a window seen again, uncovered, takes a text size chosen while it stood unseen", kept == small && now > small, [NSString stringWithFormat:@"a row %.0f pt at Small, %.0f kept unseen, %.0f seen again", small, kept, now]);
  MVSetPaneText(MVPaneTextSmall);
  taken();
  [pane leaveHome];
}

void MVCheckNetworkSized(void) {
  gMade = [NSHashTable weakObjectsHashTable];
  @autoreleasepool {
    checkChosenAgain();
    checkOpenedOn();
    MVCheckSizedOrder();
    checkEmptied();
    checkCardAndTree();
    checkChosenKept();
    checkNothing();
    checkRowsLaid();
    checkListLaid();
    checkRulesClosed();
    checkRequestWindow();
    checkUncovered();
    MVSetPaneText(MVPaneTextSmall);
    MVNetworkPane *bare = filled(50, NO);
    CGFloat small = rowOf(bare);
    MVSetPaneText(MVPaneTextLarge);
    taken();
    CGFloat kept = rowOf(bare);
    [bare openWindow:YES];
    taken();
    CGFloat shown = rowOf(bare);
    MVCheck(@"network: a pane in no window keeps a text size chosen, and takes it as it is shown", kept == small && shown > small, [NSString stringWithFormat:@"a row %.0f pt at Small, %.0f in no window at Large, %.0f shown", small, kept, shown]);
    [bare leaveHome];
    MVSetPaneText(MVPaneTextSmall);
    taken();
    NSMutableArray<MVNetworkPane *> *panes = [NSMutableArray array];
    for (int i = 0; i < 4; i++) [panes addObject:filled(5000, YES)];
    NSString *said = nil;
    double held = MVLongestHold(1.5, ^{ MVSetPaneText(MVPaneTextLarge); }, &said);
    taken();
    NSMutableArray<NSString *> *rows = [NSMutableArray array];
    BOOL all = YES;
    for (MVNetworkPane *pane in panes) {
      all = all && rowOf(pane) == shown;
      [rows addObject:[NSString stringWithFormat:@"%.0f", rowOf(pane)]];
    }
    MVCheck(@"network: Settings' Large reaches each of four Network windows of 5,000 requests", all, [NSString stringWithFormat:@"rows %@ pt, %.0f at Large", [rows componentsJoinedByString:@", "], shown]);
    MVJudgeTime(@"speed: four Network windows of 5,000 requests take Settings' text size a pass each, none felt", held < kStallMs, [NSString stringWithFormat:@"%.1f ms, its longest pass (at most %.0f ms): %@", held, kStallMs, said]);
    MVSetPaneText(MVPaneTextSmall);
    taken();
    for (MVNetworkPane *pane in panes) [pane leaveHome];
  }
  // what they let go of goes before the next check, a pass at a time: left to the run's pool, four windows of 5,000
  // requests made the Views pane's next read 30 ms slower and a grid's scroll 3
  for (int i = 0; i < 60 && alive(); i++) {
    @autoreleasepool {
      MVPump(0.05);
    }
  }
  MVCheck(@"network: every Network pane the text size checks made, four of 5,000 requests among them, is freed as it lets go", !alive(), [NSString stringWithFormat:@"%lu still alive", (unsigned long)alive()]);
}
