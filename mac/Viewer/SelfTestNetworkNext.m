// The Network window's list as its source changes: another capture, a HAR over one, the capture again as the file closes,
// and what was kept of one that ended. Each numbers its requests from the start, so a number is a request of its own
// source alone; and what a person looks for is looked for in the source that stands there now.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static const long long kSince = 1793000900000;

static MVNetworkTable *listOf(MVNetworkPane *pane) {
  return [pane valueForKey:@"_list"];
}

static NSString *chosenIn(MVNetworkPane *pane) {
  return [listOf(pane).selectedKeys componentsJoinedByString:@" "];
}

/// Requests of those numbers, to a path of that name.
static NSArray<NSDictionary *> *requests(NSInteger first, NSInteger count, NSString *path) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSInteger i = first; i < first + count; i++) [all addObject:MVNetworkRequest(i, @"GET", [NSString stringWithFormat:@"https://a.test/%@/%ld", path, (long)i], 200, 9)];
  return all;
}

/// A capture that runs, told with those requests, or as it is told as it begins, with none yet.
static NSDictionary *running(long long since, NSArray<NSDictionary *> *_Nullable entries, NSDictionary *more) {
  NSMutableDictionary *m = [@{@"op": @"network",
                              @"capturing": @"probe",
                              @"since": @(since),
                              @"bodies": @YES} mutableCopy];
  if (entries) m[@"entries"] = entries;
  [m addEntriesFromDictionary:more];
  return m;
}

/// One this window stopped, kept with its bodies: the latest of what it held.
static NSDictionary *kept(NSArray<NSDictionary *> *entries, NSInteger total) {
  return @{@"op": @"network",
           @"capturing": @NO,
           @"was": @"probe",
           @"kept": @YES,
           @"bodies": @YES,
           @"ways": @[@"probe"],
           @"entries": entries,
           @"total": @(total)};
}

static NSDictionary *fileOf(NSArray<NSDictionary *> *entries) {
  return @{@"op": @"network", @"har": @"shop.har", @"entries": entries};
}

static NSArray<NSDictionary *> *asked(NSMutableArray<NSDictionary *> *sent, NSString *name) {
  return [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == %@", name]];
}

/// The third request of a capture chosen and read, its parts with it.
static void readThird(MVNetworkPane *pane, long long since) {
  [pane show:running(since, requests(1, 4, @"old"), @{})];
  MVChooseRowForSetUp(listOf(pane), @"GET /old/3");
  [pane show:@{@"op": @"network",
               @"detail": @{@"id": @3,
                            @"kept": @YES,
                            @"request": requests(3, 1, @"old")[0],
                            @"requestHeaders": @[],
                            @"responseHeaders": @[],
                            @"responseBody": @"{\"of\":\"old\"}"}}];
}

/// A request chosen and read in one source is none of the next: nothing is chosen there, and the one of its number is
/// asked for and shown as it is.
static void checkChosen(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSArray<NSDictionary *> *next = requests(1, 4, @"new");
  NSDictionary<NSString *, NSArray<NSDictionary *> *> *ways = @{
    @"its end and the next told": @[kept(requests(1, 4, @"old"), 4), running(kSince + 60000, nil, @{}), running(kSince + 60000, next, @{})],
    @"the next told at once": @[running(kSince + 60000, next, @{})],
    @"a file over it": @[fileOf(next)],
  };
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSString *how in ways) {
    readThird(pane, kSince);
    for (NSDictionary *m in ways[how]) [pane show:m];
    NSString *chosen = chosenIn(pane), *open = pane.detail;
    [sent removeAllObjects];
    MVChooseRowForSetUp(listOf(pane), @"GET /new/3");
    NSString *card = pane.detail;
    if (chosen.length || open.length || asked(sent, @"networkDetail").count != 1 || ![card containsString:@"/new/3"] || [card containsString:@"old"]) [wrong addObject:[NSString stringWithFormat:@"%@: chosen %@, asked %lu, %@", how, chosen, asked(sent, @"networkDetail").count, card]];
  }
  MVCheck(@"next: a request read in one capture is not chosen in the next, nor in a file, where the one of its number is asked for and shown", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  // the file closes over a capture that runs, which is told before it is read
  [pane show:fileOf(requests(1, 4, @"old"))];
  MVChooseRowForSetUp(listOf(pane), @"GET /old/3");
  [pane show:running(kSince, nil, @{})];
  MVCheck(@"next: as a file closes over a capture that runs, none of its requests stands as the capture's", !pane.rows.count && !chosenIn(pane).length && !pane.detail.length, [[pane.rows valueForKey:@"title"] componentsJoinedByString:@" "]);
  // one the filter hid is chosen again as the filter lets it back, in its own capture alone
  readThird(pane, kSince);
  pane.filter.words = @"nowhere";
  [pane show:running(kSince + 60000, next, @{})];
  pane.filter.words = @"";
  MVCheck(@"next: a request the filter hid is not chosen in the capture after its own", !chosenIn(pane).length && pane.rows.count == 4, chosenIn(pane));
}

/// What a person looks for as a capture is stopped is looked for in what was kept of it, all of it, and past the latest
/// the list has.
static void checkSearch(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVFilterField *filter = pane.filter;
  NSArray<NSDictionary *> *latest = requests(50, 200, @"item"), *early = requests(12, 1, @"item");
  [pane show:running(kSince + 120000, latest, @{@"total": @250})];
  filter.words = @"trace-12";
  MVPump(0.5);
  [pane show:running(kSince + 120000, latest, @{@"total": @250,
                                                @"found": @[],
                                                @"inside": @[@{}],
                                                @"searching": @YES,
                                                @"sought": @{@"words": @"trace-12"}})];
  BOOL before = filter.searching;
  [sent removeAllObjects];
  [pane show:kept(latest, 250)];
  MVPump(0.5);
  NSArray<NSDictionary *> *again = asked(sent, @"networkFind");
  NSDictionary *answer = @{@"op": @"network",
                           @"inside": @[@{@"12": @"gotHeaders"}],
                           @"found": early,
                           @"matched": @1,
                           @"sought": @{@"words": @"trace-12"}};
  [pane show:answer];
  NSString *rows = [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
  MVCheck(@"next: a search under way as its capture is stopped goes on in what was kept, and ends", before && again.count == 1 && [again[0][@"words"] isEqual:@"trace-12"] && !filter.searching, [NSString stringWithFormat:@"%@ | %d", again, filter.searching]);
  MVCheck(@"next: it finds a request the list of the latest has not, and counts it of the whole", [rows isEqual:@"12"] && [pane.note hasPrefix:MVFormat(@"%@ of %@ match", @[@"1", @"250"])], [NSString stringWithFormat:@"%@ | %@", rows, pane.note]);
  filter.words = @"";
  MVCheck(@"next: with the search cleared the list is the latest again", pane.rows.count == 200 && [pane.rows.firstObject.key isEqual:@"50"], [NSString stringWithFormat:@"%lu from %@", pane.rows.count, pane.rows.firstObject.key]);
  // what failed before the latest is asked for too
  NSButton *failed = MVFindControl(pane, @"networkFailed");
  [sent removeAllObjects];
  [failed performClick:nil];
  MVPump(0.5);
  [pane show:@{@"op": @"network",
               @"inside": @[],
               @"found": @[MVNetworkRequest(7, @"GET", @"https://a.test/item/7", 500, 9)],
               @"matched": @1,
               @"sought": @{@"words": @"", @"failed": @YES}}];
  rows = [[pane.rows valueForKey:@"key"] componentsJoinedByString:@" "];
  MVCheck(@"next: Failed over a capture that was stopped lists what failed before the latest too", [asked(sent, @"networkFind").firstObject[@"failed"] isEqual:@YES] && [rows isEqual:@"7"] && !filter.searching, [NSString stringWithFormat:@"%@ | %@", asked(sent, @"networkFind"), rows]);
  [failed performClick:nil];
  // ended by an agent in the moment before it is asked: there is nothing to ask, and nothing to wait for
  [pane show:running(kSince + 180000, latest, @{@"total": @250})];
  filter.words = @"trace-12";
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"ways": @[@"probe"]}];
  [sent removeAllObjects];
  MVPump(0.5);
  MVCheck(@"next: words typed as an agent ends the capture are not looked for without end", !filter.searching && !asked(sent, @"networkFind").count, asked(sent, @"networkFind").description);
  filter.words = @"";
}

/// An end told by itself leaves the list, and all that is counted of it.
static void checkCounts(MVNetworkPane *pane) {
  [pane show:running(kSince + 240000, requests(2800, 200, @"item"), @{@"total": @3000,
                                                                      @"counts": @{@"total": @3000, @"failed": @40, @"hosts": @{}, @"endpoints": @{}}})];
  NSString *was = pane.note;
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"was": @"probe",
               @"ways": @[@"probe"]}];
  MVCheck(@"next: a capture an agent ended still says how many it held, and how many of them stand here", [was hasPrefix:MVFormat(@"Latest %@ of %@ requests", @[@"200", @"3,000"])] || [was hasPrefix:MVFormat(@"Showing the latest %@ of %@ requests", @[@"200", @"3,000"])] ? [pane.note hasPrefix:was] && [[pane valueForKey:@"_total"] isEqual:@3000] : NO, [NSString stringWithFormat:@"%@ | %@", was, pane.note]);
}

/// Hide This Host from a request's own window, once the list has the request no more.
static void checkHidden(MVNetworkPane *pane) {
  long long since = kSince + 300000;
  [pane show:running(since, @[MVNetworkRequest(3, @"GET", @"http://localhost:8080/menu", 200, 9)], @{})];
  [pane act:@"networkRequestWindow" on:@"3"];
  [pane show:running(since, @[MVNetworkRequest(203, @"GET", @"http://localhost:8080/cart", 200, 9)], @{@"total": @204})];
  [pane act:@"networkHideHost" on:@"3" in:pane.requestWindows[@"3"]];
  NSOrderedSet<NSString *> *hidden = pane.filter.narrow.hidden;
  MVCheck(@"next: a host hidden from a request's own window is hidden by its port too, as its column says it", [hidden.array isEqual:@[@"localhost:8080"]] && !pane.rows.count, [NSString stringWithFormat:@"%@ | %lu rows", hidden.array, pane.rows.count]);
  [pane.filter.narrow.hidden removeAllObjects];
  [pane.filter changed:nil];
  [pane closeRequests];
}

/// What was typed to send a request again goes with its capture: the one of its number in the next is edited as it is.
static void checkTyped(MVNetworkPane *pane) {
  void (^edit)(NSString *) = ^(NSString *path) {
    [pane show:@{@"op": @"network",
                 @"repeat": @{@"id": @3,
                              @"at": @"request",
                              @"method": @"GET",
                              @"url": [@"https://a.test/" stringByAppendingString:path],
                              @"headers": @[],
                              @"size": @0,
                              @"until": @0}}];
  };
  readThird(pane, kSince);
  edit(@"old/3");
  MVTypeIn((NSTextField *)MVFindNamed(pane, @"networkHeldUrl"), @"https://a.test/old/3?typed=1");
  [pane show:running(kSince + 60000, requests(1, 4, @"new"), @{})];
  MVChooseRowForSetUp(listOf(pane), @"GET /new/3");
  NSView *left = MVFindNamed(pane, @"networkHeldUrl");
  BOOL closed = !left || !MVStands(left, pane);
  edit(@"new/3");
  NSString *address = ((NSTextField *)MVFindNamed(pane, @"networkHeldUrl")).stringValue;
  MVCheck(@"next: what was typed into Edit and Repeat in one capture is not in the editor of the next one's request", closed && [address isEqual:@"https://a.test/new/3"], address);
}

/// A request paused while a window of its own shows it, another chosen in the list; and one opened as it is paused.
static void checkPaused(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  long long since = kSince + 360000;
  NSISO8601DateFormatter *iso = [NSISO8601DateFormatter new];
  iso.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
  NSMutableDictionary *paused = [requests(3, 1, @"item")[0] mutableCopy];
  [paused removeObjectForKey:@"status"];
  paused[@"inFlight"] = @YES;
  paused[@"holding"] = @{@"at": @"request", @"until": [iso stringFromDate:[NSDate dateWithTimeIntervalSinceNow:25]], @"key": @"9-3"};
  NSArray<NSDictionary *> *last = requests(4, 1, @"item"), *all = [@[paused] arrayByAddingObjectsFromArray:last];
  NSDictionary *form = @{@"op": @"network",
                         @"held": @{@"id": @3,
                                    @"at": @"request",
                                    @"method": @"GET",
                                    @"url": @"https://a.test/item/3",
                                    @"headers": @[],
                                    @"size": @0,
                                    @"until": @0}};
  BOOL (^ready)(void) = ^BOOL {
    [pane show:form];
    NSButton *send = MVFindControl(pane.requestWindows[@"3"].contentView, @"networkRelease");
    return send.enabled;
  };
  [pane show:running(since, requests(3, 2, @"item"), @{})];
  MVChooseRowForSetUp(listOf(pane), @"GET /item/4");
  [pane act:@"networkRequestWindow" on:@"3"];
  [sent removeAllObjects];
  [pane show:running(since, all, @{})];
  [pane show:running(since, all, @{})];
  NSUInteger asks = asked(sent, @"networkHeld").count;
  BOOL edits = ready();
  MVCheck(@"next: a request paused while its own window shows it has its parts asked for once, and can be sent there", asks == 1 && edits, [NSString stringWithFormat:@"asked %lu, ready %d", asks, edits]);
  [pane closeRequests];
  MVChooseRowForSetUp(listOf(pane), @"GET /item/3");
  [pane show:form];
  [sent removeAllObjects];
  [pane act:@"networkRequestWindow" on:@"3"];
  asks = asked(sent, @"networkHeld").count;
  edits = ready();
  MVCheck(@"next: and so has one opened in a window as it is paused", asks == 1 && edits, [NSString stringWithFormat:@"asked %lu, ready %d", asks, edits]);
  // a window keeps its field as it closes, and its request was held a second longer for each that went by
  NSView *open = pane.requestWindows[@"3"].contentView;
  [open.window makeFirstResponder:MVFindNamed(open, @"networkHeldUrl")];
  MVPump(0.1);
  [sent removeAllObjects];
  [pane closeRequests];
  MVPump(2.4);
  NSUInteger longer = asked(sent, @"networkHoldLonger").count;
  MVCheck(@"next: closed while a person typed in it, the window holds the request no longer", longer <= 1, [NSString stringWithFormat:@"asked %lu times", longer]);
}

/// Real values shown: the address stays whole on the card and in a window of its own as the list is told again, and is
/// copied as it shows.
static void checkAddress(MVNetworkPane *pane) {
  NSDictionary * (^told)(NSString *) = ^(NSString *token) {
    return MVNetworkRequest(3, @"GET", [@"https://a.test/login?token=" stringByAppendingString:token], 200, 9);
  };
  NSDictionary *list = running(kSince + 420000, @[told(@"•••")], @{});
  [pane show:list];
  MVChooseRowForSetUp(listOf(pane), @"GET /login");
  [pane act:@"networkRequestWindow" on:@"3"];
  NSView *window = pane.requestWindows[@"3"].contentView;
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSString *token in @[@"abc", @"•••"]) {
    [pane choose:@"networkReal"];
    [pane show:@{@"op": @"network",
                 @"detail": @{@"id": @3, @"kept": @YES, @"request": told(token), @"requestHeaders": @[], @"responseHeaders": @[]}}];
    [pane show:list];
    [pane act:@"networkCopyUrl" on:@"3"];
    NSString *copied = [MVPlaceBoard() stringForType:NSPasteboardTypeString], *address = ((NSTextField *)MVFindNamed(window, @"networkAddress")).stringValue;
    if (![copied isEqual:told(token)[@"url"]] || ![address containsString:[@"token=" stringByAppendingString:token]]) [said addObject:[NSString stringWithFormat:@"%@: copied %@, shown %@", token, copied, address]];
  }
  MVCheck(@"next: with real values shown an address stays whole and is copied so, and hidden again it is copied as it is hidden", !said.count && !pane.real, [said componentsJoinedByString:@" | "]);
  [pane closeRequests];
}

void MVCheckNetworkNext(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  checkChosen(pane, sent);
  checkSearch(pane, sent);
  checkCounts(pane);
  checkHidden(pane);
  checkTyped(pane);
  checkPaused(pane, sent);
  checkAddress(pane);
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
}
