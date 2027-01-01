// A request sent again several times: what is asked for, what is said as the answers come, Stop, and one of them chosen.
#import "NetworkPane.h"
#import "NetworkRuns.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSMutableArray<NSDictionary *> *gSent;
static NSMutableArray<NSString *> *gChosen;

/// A part of the popover that shows.
static NSView *_Nullable part(NSView *from, NSString *named) {
  __block NSView *found = nil;
  MVPumpUntil(1, ^BOOL {
    for (NSWindow *window in NSApp.windows)
      if (!found && window.isVisible && window != from.window) found = MVFindNamed(window.contentView, named);
    return found != nil;
  });
  return found;
}

static NSString *said(NSView *from, NSString *named) {
  NSTextField *field = (NSTextField *)part(from, named);
  return field && !field.isHiddenOrHasHiddenAncestor ? field.stringValue : @"";
}

static void choose(NSView *from, NSString *named, NSInteger tag) {
  NSPopUpButton *menu = (NSPopUpButton *)part(from, named);
  [menu selectItemWithTag:tag];
}

static void press(NSView *from, NSString *named) {
  [(NSButton *)part(from, named) performClick:nil];
}

static NSDictionary *run(NSInteger number, NSInteger status, double ms, BOOL unlike) {
  NSMutableDictionary *one = [@{@"id": @(number),
                                @"status": @(status),
                                @"ms": @(ms)} mutableCopy];
  if (unlike) one[@"unlike"] = @YES;
  return one;
}

static NSDictionary *told(NSInteger times, NSArray *done, NSInteger kinds, NSDictionary *more) {
  NSMutableDictionary *runs = [@{@"id": @4,
                                 @"times": @(times),
                                 @"atOnce": @2,
                                 @"done": done,
                                 @"kinds": @(kinds)} mutableCopy];
  [runs addEntriesFromDictionary:more];
  return runs;
}

static void checkAsks(MVNetworkRuns *runs, NSView *from) {
  [runs openOn:@{@"id": @"4",
                 @"method": @"GET",
                 @"url": @"https://api.test/orders?page=1"}
            at:from];
  NSPopUpButton *times = (NSPopUpButton *)part(from, @"networkRunsTimes");
  MVCheck(@"a request repeated several times is asked for in a popover, 50 times at the most, with what sends it", times.itemArray.lastObject.tag == 50 && [said(from, @"networkRunsNote") length] && !said(from, @"networkRunsSum").length, nil);
  choose(from, @"networkRunsTimes", 20);
  choose(from, @"networkRunsAtOnce", 2);
  press(from, @"networkRunsGo");
  MVCheck(@"Repeat sends how often and how many at once, and nothing before it", [gSent isEqual:@[@{@"op": @"control",
                                                                                                    @"name": @"networkRepeatMany",
                                                                                                    @"id": @4,
                                                                                                    @"times": @20,
                                                                                                    @"atOnce": @2}]],
          nil);
}

static void checkGoes(MVNetworkRuns *runs, NSView *from) {
  [runs show:told(20, @[run(11, 200, 90, NO), run(12, 200, 110, NO)], 1, @{})];
  NSButton *go = (NSButton *)part(from, @"networkRunsGo");
  MVCheck(@"while it goes the button is Stop, and how often is not chosen", [go.title isEqual:MVWord(@"Stop")] && !((NSControl *)part(from, @"networkRunsTimes")).enabled, nil);
  MVCheck(@"it says how many came, each in a row of its own", [said(from, @"networkRunsSum") isEqual:MVFormat(@"%@ of %@ done", @[@"2", @"20"])] && ((NSTableView *)part(from, @"networkRunsList")).numberOfRows == 2, nil);
  [gSent removeAllObjects];
  press(from, @"networkRunsGo");
  MVCheck(@"Stop lets no more go", [gSent isEqual:@[@{@"op": @"control",
                                                      @"name": @"networkRepeatStop"}]],
          nil);
  // asked for of another meanwhile, it shows the one that goes
  [runs openOn:@{@"id": @"9",
                 @"method": @"GET",
                 @"url": @"https://api.test/other"}
            at:from];
  MVCheck(@"asked for on another request while one goes, it shows the one that goes", [said(from, @"networkRunsName") containsString:@"/orders"], nil);
}

static void checkEnds(MVNetworkRuns *runs, NSView *from) {
  NSArray *done = @[run(11, 200, 90, NO), run(12, 200, 110, NO), run(13, 503, 400, YES), @{@"id": @14,
                                                                                           @"ms": @30000,
                                                                                           @"error": @"no answer in 30 s",
                                                                                           @"unlike": @YES}];
  [runs show:told(20, done, 3, @{@"stopped": @YES,
                                 @"over": @YES,
                                 @"differ": @[@"$.at", @"$.items[0].price"]})];
  MVCheck(@"stopped, it says after how many", [said(from, @"networkRunsSum") isEqual:MVFormat(@"Stopped after %@ of %@", @[@"4", @"20"])], nil);
  NSString *how = said(from, @"networkRunsHow");
  MVCheck(@"it counts the answers by how they ended", [how containsString:@"2 × 200"] && [how containsString:@"1 × 503"] && [how containsString:[@"1 × " stringByAppendingString:MVWord(@"No answer")]], how);
  NSString *took = said(from, @"networkRunsTook");
  MVCheck(@"it says the fastest, the middle and the slowest answer, and none of what had no answer", [took containsString:@"90"] && [took containsString:@"110"] && [took containsString:@"400"] && ![took containsString:@"30"], took);
  NSString *differ = said(from, @"networkRunsDiffer");
  MVCheck(@"it says how the answers differed, and where", [differ containsString:MVFormat(@"%@ different answers", @[@"3"])] && [differ containsString:@"$.items[0].price"], differ);
  MVCheck(@"over, it can be sent again", [((NSButton *)part(from, @"networkRunsGo")).title isEqual:MVWord(@"Repeat")], nil);
  NSTableView *list = (NSTableView *)part(from, @"networkRunsList");
  [list selectRowIndexes:[NSIndexSet indexSetWithIndex:2] byExtendingSelection:NO];
  MVCheck(@"one of them chosen opens on its request", [gChosen isEqual:@[@"13"]], nil);
  NSView *cell = [list viewAtColumn:0 row:2 makeIfNecessary:YES];
  NSString *heard = [cell.accessibilityValue description];
  MVCheck(@"a row says to a screen reader how it ended and that it is not like the first", [heard containsString:@"503"] && [heard containsString:MVWord(@"different")], heard);
  [runs show:told(2, @[run(11, 200, 90, NO), run(12, 200, 110, NO)], 1, @{@"over": @YES})];
  MVCheck(@"alike, it says so", [said(from, @"networkRunsDiffer") isEqual:MVWord(@"All answers are the same")], nil);
  [runs show:told(2, @[run(11, 200, 90, NO), run(12, 200, 110, NO)], 1, @{@"over": @YES,
                                                                          @"unread": @YES})];
  MVCheck(@"with no body kept to compare it does not say that they are the same", [said(from, @"networkRunsDiffer") isEqual:MVWord(@"Same status and size. Their content was not kept to compare.")], nil);
  [runs show:told(2, @[], 0, @{@"over": @YES,
                               @"why": @"request 4's body was not kept whole"})];
  MVCheck(@"why it could not be sent is said in the form", [said(from, @"networkRunsWhy") containsString:@"not kept whole"], nil);
}

void MVCheckNetworkRuns(void) {
  gSent = [NSMutableArray array];
  gChosen = [NSMutableArray array];
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(200, 200, 900, 600) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  NSView *from = [[NSView alloc] initWithFrame:NSMakeRect(300, 500, 200, 40)];
  [window.contentView addSubview:from];
  [window orderFront:nil];
  MVNetworkRuns *runs = [[MVNetworkRuns alloc] init];
  runs.onSend = ^(NSDictionary *control) {
    [gSent addObject:control];
  };
  runs.onChoose = ^(NSString *key) {
    [gChosen addObject:key];
  };
  // asked by the parent, with its own count, before one that may change something is sent
  NSString *asked = @"It goes 8 times, and its server acts on each: an order, a payment or a message may go that often.";
  MVTestTurkish(YES);
  NSString *turkish = MVSentence(asked);
  MVTestTurkish(NO);
  MVCheck(@"what it asks of a person before several are sent is asked in Turkish too", [turkish isEqual:@"8 kez gider ve sunucusu her birini işler: bir sipariş, bir ödeme ya da bir mesaj o kadar kez gidebilir."], turkish);
  checkAsks(runs, from);
  checkGoes(runs, from);
  checkEnds(runs, from);
  [part(from, @"networkRunsGo").window performClose:nil];
  [window close];
}
