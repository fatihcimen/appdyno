// What the Network window calls a problem: the cases the parent's own test reads, each judged alike here, painted as it
// is judged and counted where it is painted; the kinds of them in the sidebar; and a search among them.
#import "NetworkSources.h"
#import "Place.h"
#import "Poke.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestNetworkRules.h"
#import "WindowParts.h"
#import "Words.h"

static NSArray<NSDictionary *> *cases(NSString *_Nullable fixtures) {
  NSString *all = [NSString stringWithContentsOfFile:[fixtures stringByAppendingPathComponent:@"problems.jsonl"] encoding:NSUTF8StringEncoding error:NULL];
  NSMutableArray<NSDictionary *> *read = [NSMutableArray array];
  for (NSString *line in [all componentsSeparatedByString:@"\n"]) {
    NSDictionary *one = line.length ? [NSJSONSerialization JSONObjectWithData:[line dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL] : nil;
    if ([one isKindOfClass:NSDictionary.class]) [read addObject:one];
  }
  return read;
}

static void checkCases(NSString *_Nullable fixtures) {
  if (!fixtures) return MVSkip(@"problems: each request is one as the parent has it", @"no fixtures");
  NSArray<NSDictionary *> *all = cases(fixtures);
  NSMutableArray<NSString *> *judged = [NSMutableArray array], *painted = [NSMutableArray array];
  for (NSDictionary *one in all) {
    NSMutableDictionary *entry = [MVNetworkRequest(1, @"POST", @"https://a.test/graphql", 0, 5) mutableCopy];
    [entry addEntriesFromDictionary:one[@"entry"]];
    MVRow *row = MVNetworkRow(entry, 0);
    NSString *kind = !row.bad ? nil : MVNetworkInside(entry) ? @"inside"
                                                             : @"carried";
    if (kind != one[@"kind"] && ![kind isEqual:one[@"kind"]]) [judged addObject:[NSString stringWithFormat:@"%@: %@", one[@"says"], kind ?: @"none"]];
    BOOL red = [MVNetworkStatusHue(entry) isEqual:MVMarkRed()], bubble = [row.symbol isEqual:@"exclamationmark.bubble.fill"];
    if (red != [one[@"kind"] isEqual:@"carried"] || bubble != [one[@"kind"] isEqual:@"inside"]) [painted addObject:one[@"says"]];
  }
  MVCheck(@"problems: each request is one, and of the kind, as the parent has it", all.count >= 26 && !judged.count, [judged componentsJoinedByString:@"; "]);
  MVCheck(@"problems: a status is red on one refused or lost, a GraphQL answer's errors have their mark, and no other has either", all.count >= 26 && !painted.count, [painted componentsJoinedByString:@"; "]);
}

static NSDictionary *with(NSDictionary *entry, NSDictionary *more) {
  NSMutableDictionary *all = [entry mutableCopy];
  [all addEntriesFromDictionary:more];
  return all;
}

/// Sixteen requests to two hosts: 401, 500, one with no answer and 429, and a GraphQL answer with errors, whose own
/// status is `inside`.
static NSArray<NSDictionary *> *shop(NSInteger inside) {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  NSDictionary<NSNumber *, NSNumber *> *refused = @{@7: @401,
                                                    @8: @500,
                                                    @11: @429,
                                                    @15: @(inside)};
  for (NSInteger n = 1; n <= 16; n++) {
    NSString *host = n == 11 ? @"search.test" : @"api.test", *path = n == 5 || n == 15 ? @"graphql" : [NSString stringWithFormat:@"v1/%ld", (long)n];
    NSDictionary *one = MVNetworkRequest(n, @"POST", [NSString stringWithFormat:@"https://%@/%@", host, path], n == 10 ? 0 : refused[@(n)].integerValue ?
                                                                                                                                                        : 200,
                                         20);
    if (n == 10) one = with(one, @{@"error": @"The request timed out."});
    if (n == 5) one = with(one, @{@"operation": @"GetCart"});
    if (n == 15) one = with(one, @{@"operation": @"GetCart",
                                   @"graphqlErrors": @YES});
    [all addObject:one];
  }
  return all;
}

static void press(MVNetworkPane *pane, NSString *row) {
  [pane.home layoutIfNeeded];
  MVClickControl(pane.home, MVViewNamed(MVNetworkTop(pane), [@"networkSource." stringByAppendingString:row]), row);
}

/// The same sixteen in a file: counted once each, by their kind and by their host, and found among themselves.
static void checkKinds(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 700)];
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": shop(500)}];
  NSString *once = MVSourcesSaid(pane);
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": shop(200)}];
  NSString *both = MVSourcesSaid(pane);
  MVCheck(@"problems: those of each kind have a row under them, and each host how many of either", [both isEqual:@"All Requests, 16 requests | Problems, 5 requests | HTTP, network, 4 requests | GraphQL, 1 request | Hosts | api.test, 15 requests, 4 problems | search.test, 1 request, 1 problem"], both);
  MVCheck(@"problems: one refused with GraphQL errors counts once, and one kind alone has no row", [once hasPrefix:@"All Requests, 16 requests | Problems, 5 requests | Hosts"], once);
  press(pane, @"networkFailed");
  NSString *all = MVListedKeys(pane);
  press(pane, @"networkInside");
  NSString *inside = MVListedKeys(pane), *chosen = MVSourcesOf(pane).chosen;
  press(pane, @"networkCarried");
  NSString *carried = MVListedKeys(pane);
  MVCheckRowClick(@"problems: each row leaves its own in the list", [all isEqual:@"7 8 10 11 15"] && [inside isEqual:@"15"] && [chosen isEqual:@"GraphQL"] && [carried isEqual:@"7 8 10 11"], [NSString stringWithFormat:@"%@ | %@ (%@) | %@", all, inside, chosen, carried]);
  pane.filter.failedOnly = YES;
  pane.filter.words = @"GetCart";
  NSString *found = MVListedKeys(pane);
  pane.filter.words = @"sorunlar";
  NSString *turkish = MVListedKeys(pane);
  pane.filter.words = @"failed";
  NSString *failed = MVListedKeys(pane);
  pane.filter.words = @"";
  MVCheck(@"problems: a search among them finds the GraphQL one, and the word itself finds them all in either language", [found isEqual:@"15"] && [turkish isEqual:all] && [failed isEqual:all], [NSString stringWithFormat:@"%@ | %@ | %@", found, turkish, failed]);
  // in a window with no room for the sidebar the bar says which kind is on, and lets go of it
  pane.filter.narrow.fault = MVNetworkFaultInside;
  [pane.filter changed:nil];
  [pane.home setContentSize:NSMakeSize(1000, 700)];
  [pane.home layoutIfNeeded];
  NSButton *chip = MVFindControl(pane, @"networkFailed");
  NSString *kind = chip.title;
  [chip performClick:nil];
  MVCheck(@"problems: with no sidebar the bar names the kind that is on, and a press shows every request again", MVStands(chip, pane) && [kind hasPrefix:@"GraphQL"] && [chip.title hasPrefix:@"Problems"] && !pane.filter.narrow.on && pane.rows.count == 16, [NSString stringWithFormat:@"%@, then %@, %lu", kind, chip.title, (unsigned long)pane.rows.count]);
  [pane leaveHome];
}

/// The rows of the sidebar whose words are cut beside their count, in the language that stands.
static NSArray<NSString *> *cutIn(MVNetworkPane *pane) {
  [pane.home layoutIfNeeded];
  NSTableView *table = MVSourcesOf(pane).tableView;
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSInteger at = 0; at < table.numberOfRows; at++) {
    NSView<MVFitsWords> *cell = [table viewAtColumn:0 row:at makeIfNecessary:YES];
    if (cell.cut) [cut addObject:cell.shownWords];
  }
  return cut;
}

/// A capture that runs, of which the list has the latest: each kind as the parent counted it.
static void checkWhole(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 700)];
  NSMutableDictionary *told = [MVNetworkProbing(shop(200)) mutableCopy];
  told[@"total"] = @900;
  told[@"counts"] = @{@"total": @900,
                      @"failed": @40,
                      @"graphql": @3,
                      @"hosts": @{@"api.test": @[@899, @39], @"search.test": @[@1, @1]},
                      @"endpoints": @{}};
  [pane show:told];
  NSString *whole = MVSourcesSaid(pane);
  told[@"total"] = @12000;
  told[@"counts"] = @{@"total": @12000,
                      @"failed": @8000,
                      @"graphql": @2500,
                      @"hosts": @{},
                      @"endpoints": @{}};
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    [pane show:told];
    [cut addObjectsFromArray:cutIn(pane)];
  }
  MVTestTurkish(NO);
  MVCheck(@"problems: no row of them is cut beside a count of thousands, in English and Turkish", !cut.count, [cut componentsJoinedByString:@" | "]);
  told[@"total"] = @900;
  told[@"counts"] = @{@"total": @900,
                      @"failed": @40,
                      @"graphql": @3,
                      @"hosts": @{@"api.test": @[@899, @39], @"search.test": @[@1, @1]},
                      @"endpoints": @{}};
  [pane show:told];
  press(pane, @"networkInside");
  NSString *few = [[pane valueForKey:@"_scope"] valueForKeyPath:@"_few.stringValue"];
  MVCheckRowClick(@"problems: of a long capture each kind is counted of the whole, and the bar says of how many", [whole containsString:@"Problems, 40 requests | HTTP, network, 37 requests | GraphQL, 3 requests | "] && [few isEqual:@"3 of 900 match"], [NSString stringWithFormat:@"%@ ; %@", whole, few]);
  [pane leaveHome];
}

/// Words that stand past what the list is narrowed to: the scope is named, with how many hold them, and a way to those.
static void checkElsewhere(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1280, 700)];
  // a file, whose every request stands here: once the parent looked in it for the words
  [pane show:@{@"op": @"network", @"har": @"shop.har", @"entries": shop(200)}];
  NSString * (^sought)(NSString *) = ^(NSString *words) {
    pane.filter.words = words;
    MVPump(0.5);
    [pane show:@{@"op": @"network",
                 @"inside": @[@{}],
                 @"sought": @{@"words": words}}];
    return pane.note;
  };
  NSButton *widen = MVFindControl(pane, @"networkWiden"), *clear = MVFindControl(pane, @"networkUnfilter");
  pane.filter.failedOnly = YES;
  NSString *problems = sought(@"v1/12");
  BOOL one = [problems isEqual:@"No problem has “v1/12”\nIt is in 1 other request."] && [widen.title isEqual:@"Show 1 Match"] && MVStands(widen, pane) && MVStands(clear, pane);
  MVCheck(@"elsewhere: a search with nothing among the problems says so, how many others have it, and offers those", one, [NSString stringWithFormat:@"%@ | %@", problems, widen.title]);
  [widen performClick:nil];
  MVCheck(@"elsewhere: Show Matches keeps the words and drops what narrowed the list", [MVListedKeys(pane) isEqual:@"12"] && [pane.filter.words isEqual:@"v1/12"] && !pane.filter.narrow.on && [MVSourcesOf(pane).chosen isEqual:@"All Requests"], MVListedKeys(pane));
  pane.filter.narrow.chosen[@"host"] = @"search.test";
  [pane.filter changed:nil];
  NSString *host = sought(@"v1/12");
  pane.filter.narrow.mocked = YES;
  [pane.filter changed:nil];
  NSString *mix = sought(@"v1/12"), *nowhere = sought(@"nowhere");
  BOOL alone = !MVStands(widen, pane) && MVStands(clear, pane);
  MVCheck(@"elsewhere: a host's row is named, of a mix the list; words that are nowhere have Clear Search alone", [host hasPrefix:@"No request to search.test has “v1/12”\n"] && [mix hasPrefix:@"Nothing listed here has “v1/12”\n"] && [nowhere isEqual:@"No request has “nowhere”\nHeaders and bodies were searched too."] && alone, [@[host, mix, nowhere] componentsJoinedByString:@" | "]);
  MVTestTurkish(YES);
  [pane.filter.narrow clear];
  pane.filter.failedOnly = YES;
  NSString *turkish = [NSString stringWithFormat:@"%@ | %@", sought(@"v1/12"), widen.title];
  MVTestTurkish(NO);
  MVCheck(@"elsewhere: and in Turkish", [turkish isEqual:@"Sorunlarda “v1/12” yok\nBaşka 1 istekte var. | 1 Eşleşmeyi Göster"], turkish);

  // a long capture that runs, of which the list has the latest: the parent counted the others in the whole of it
  NSMutableDictionary *told = [MVNetworkProbing(shop(200)) mutableCopy];
  [told addEntriesFromDictionary:@{@"har": NSNull.null,
                                   @"total": @900,
                                   @"bodies": @YES,
                                   @"found": @[],
                                   @"inside": @[@{}],
                                   @"sought": @{@"words": @"trace-7", @"failed": @YES}}];
  [pane show:told];
  pane.filter.words = @"trace-7";
  MVPump(0.5);
  told[@"matched"] = @0;
  told[@"others"] = @42;
  [pane show:told];
  NSString *whole = [NSString stringWithFormat:@"%@ | %@", pane.note, widen.title];
  [sent removeAllObjects];
  [widen performClick:nil];
  MVPump(0.5);
  NSDictionary *asked = [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'networkFind'"]].firstObject;
  MVCheck(@"elsewhere: of a long capture they are counted by the parent, which is asked for them at the press alone", [whole isEqual:@"No problem has “trace-7”\nIt is in 42 other requests. | Show 42 Matches"] && [asked[@"words"] isEqual:@"trace-7"] && !asked[@"failed"], [NSString stringWithFormat:@"%@ | %@", whole, asked]);
  [pane.filter clear];
  // nothing went wrong, and nothing is looked for
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/x", 200, 5)])];
  pane.filter.failedOnly = YES;
  MVCheck(@"elsewhere: a list with no problem says that, and has Show All", [pane.note isEqual:@"No problems"] && [clear.title isEqual:@"Show All"] && !MVStands(widen, pane), pane.note);
  [pane leaveHome];
}

void MVCheckNetworkProblems(NSString *fixtures) {
  checkCases(fixtures);
  checkKinds();
  checkWhole();
  checkElsewhere();
}
