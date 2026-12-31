// The Network window once its capture stopped: a line over the list says so, and that the rules and the speed a person
// set are kept for the next one; they stay in the toolbar and can be changed; and who ended it, where another did.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestNetworkRules.h"
#import "Toast.h"
#import "Words.h"

static NSArray<NSDictionary *> *rules(NSUInteger count) {
  NSArray *all = @[MVRuleTold(@"\"a.test/pay\" status=503", @"aa1111", 0, @{@"host": @"a.test", @"path": @"/pay", @"does": @"answer", @"status": @"503"}, nil),
                   MVRuleTold(@"\"a.test/me\" fail=offline", @"cc3333", 0, @{@"host": @"a.test", @"path": @"/me", @"does": @"fail", @"fail": @"offline"}, nil)];
  return [all subarrayWithRange:NSMakeRange(0, count)];
}

/// A capture that stopped with one request in its list, and what more the parent tells of it.
static NSDictionary *stopped(NSDictionary *more) {
  NSMutableDictionary *m = [@{@"op": @"network",
                              @"capturing": @NO,
                              @"was": @"probe",
                              @"kept": @YES,
                              @"bodies": @YES,
                              @"ways": @[@"probe"],
                              @"entries": @[MVNetworkRequest(1, @"GET", @"https://a.test/pay", 200, 20)]} mutableCopy];
  [m addEntriesFromDictionary:more];
  return m;
}

static MVNetworkKept *lineOf(MVNetworkPane *pane) {
  return [pane valueForKey:@"_keptLine"];
}

static NSButton *dropOf(MVNetworkPane *pane) {
  return (NSButton *)MVFindNamed(pane, @"networkDrop");
}

/// What the line says and its button, `—` where it has none.
static NSString *told(MVNetworkPane *pane, NSDictionary *more) {
  [pane show:stopped(more)];
  [pane.home layoutIfNeeded];
  NSButton *drop = dropOf(pane);
  return [NSString stringWithFormat:@"%@ [%@]", lineOf(pane).said, drop.isHiddenOrHasHiddenAncestor ? @"—" : drop.title];
}

/// Stop as a person presses it: nothing they set goes with the capture, and it is said once, where they read the list.
static void checkStop(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSButton *ruled = [pane valueForKey:@"_ruled"], *go = [pane valueForKey:@"_go"];
  MVBarPopUp *speed = [pane valueForKey:@"_throttle"];
  NSDictionary *set = @{@"rules": rules(2), @"throttle": @"3g"};
  NSDictionary<NSString *, NSArray<NSString *> *> *says = @{@"English": @[@"Capture stopped. 2 rules and 3G are kept for the next one.", @"Remove Both"],
                                                            @"Turkish": @[@"Yakalama durdu. 2 kural ve 3G saklandı; sonraki yakalamada yine geçerli.", @"İkisini de Kaldır"]};
  for (NSString *language in says) {
    MVTestTurkish([language isEqual:@"Turkish"]);
    NSMutableDictionary *runs = [MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/pay", 200, 20)]) mutableCopy];
    [runs addEntriesFromDictionary:set];
    [pane show:runs];
    BOOL none = lineOf(pane).isHiddenOrHasHiddenAncestor;
    [pane choose:@"networkGo"];
    [pane show:@{@"op": @"answer",
                 @"name": @"network",
                 @"ok": @YES,
                 @"text": @"Capture stopped"}];
    NSString *said = told(pane, set), *want = [NSString stringWithFormat:@"%@ [%@]", says[language][0], says[language][1]];
    MVCheck([NSString stringWithFormat:@"kept: Stop says in one line over the list what stands for the next capture, with no toast and no word at the foot, in %@", language], none && [said isEqual:want] && MVStands(lineOf(pane), pane) && !MVToastOf(pane.home) && pane.answer.hidden, [NSString stringWithFormat:@"%d %@ | %@ | %@", none, said, MVToastOf(pane.home).words, pane.answer.said]);
    [sent removeAllObjects];
    [dropOf(pane) performClick:nil];
    MVCheck([NSString stringWithFormat:@"kept: and its button takes them off, in %@", language], [sent isEqual:(@[@{@"op": @"control",
                                                                                                                    @"name": @"networkDrop",
                                                                                                                    @"rules": @YES,
                                                                                                                    @"throttle": @YES}])],
            sent.description);
  }
  MVTestTurkish(NO);
  told(pane, set);
  MVCheck(@"kept: the rules' count and the speed stay lit in the toolbar, and can be changed", [((MVBarAct *)ruled).count isEqual:@"2"] && ruled.enabled && speed.enabled && speed.hue && [speed.titleOfSelectedItem isEqual:@"3G"] && [speed.toolTip isEqual:MVFormat(@"%@ in the next capture", @[@"3G"])], [NSString stringWithFormat:@"%@ %d %d %@ | %@", ((MVBarAct *)ruled).count, ruled.enabled, speed.enabled, speed.titleOfSelectedItem, speed.toolTip]);
  MVCheck(@"kept: the toolbar has the one Start", go.enabled && [go.title isEqual:MVWord(@"Start")] && !MVFindNamed(pane, @"networkAnew"), go.title);
  [sent removeAllObjects];
  [speed selectItemAtIndex:1];
  [speed sendAction:speed.action to:speed.target];
  MVCheck(@"kept: a speed chosen while none runs is asked for as in one", [sent.lastObject[@"name"] isEqual:@"networkThrottle"], sent.description);
}

/// Each way the line can be: one thing kept, nothing, another who stopped it, and bodies that went.
static void checkSays(MVNetworkPane *pane) {
  NSArray<NSArray *> *cases = @[
    @[@{@"rules": rules(2)}, @"Capture stopped. 2 rules are kept for the next one. [Remove Rules]"],
    @[@{@"rules": rules(1)}, @"Capture stopped. 1 rule is kept for the next one. [Remove Rule]"],
    @[@{@"throttle": @"3g"}, @"Capture stopped. 3G is kept for the next one. [Full Speed]"],
    @[@{@"rules": @[],
        @"unmatched": @"fail"},
      @"Capture stopped. The setting for failed requests is kept for the next one. [Remove Setting]"],
    @[@{}, @"Capture stopped. You can still read, compare, copy and save its requests. [—]"],
    @[@{@"kept": @NO}, @"Capture stopped. You can still search its requests. [—]"],
    @[@{@"endedBy": @"Acme Agent", @"rules": rules(2), @"throttle": @"3g"}, @"Acme Agent stopped this capture. 2 rules and 3G are kept for the next one. [Remove Both]"],
    @[@{@"endedBy": @"cli"}, @"The command line stopped this capture. You can still read, compare, copy and save its requests. [—]"],
    @[@{@"endedBy": @"Acme Agent",
        @"lost": @YES,
        @"kept": @NO},
      @"Acme Agent stopped this capture, and its bodies were not kept. You can still search its requests. [—]"],
    @[@{@"lost": @YES,
        @"kept": @NO,
        @"rules": rules(1)},
      @"Capture stopped, and its bodies were not kept. 1 rule is kept for the next one. [Remove Rule]"],
  ];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray *one in cases) {
    NSString *said = told(pane, one[0]);
    if (![said isEqual:one[1]]) [wrong addObject:said];
  }
  MVCheck(@"kept: the line says what is kept, what is left of the capture, who stopped it and what went with it", !wrong.count, [wrong componentsJoinedByString:@"\n"]);
  // no list of a capture, as a window opened with what a person set before
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"],
               @"rules": rules(2)}];
  NSString *alone = lineOf(pane).said;
  BOOL room = !((NSView *)[pane valueForKey:@"_card"]).isHiddenOrHasHiddenAncestor;
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"probe"]}];
  MVCheck(@"kept: with no capture's list the line stands over the room to start one, and not where nothing is kept", [alone isEqual:@"2 rules are kept for the next capture."] && room && lineOf(pane).hidden, [NSString stringWithFormat:@"%@ | %d | %@", alone, room, lineOf(pane).said]);
}

/// The rules between two captures: read, changed and saved as in one, by a request of the list too.
static void checkRules(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  told(pane, @{@"rules": rules(2),
               @"scenarios": @[@"checkout"],
               @"scenario": @"checkout"});
  [pane choose:@"networkRules"];
  BOOL stands = !pane.rules.isHiddenOrHasHiddenAncestor && pane.rules.count == 2 && [pane.rules.scenarios isEqual:@[@"checkout"]];
  MVRuleOpen(pane, 0);
  MVRuleType(pane, @"networkRuleStatus", @"500");
  [sent removeAllObjects];
  BOOL takes = !pane.rules.off;
  [pane show:stopped(@{@"rules": rules(2)})];
  MVCheck(@"kept: the rules open while no capture runs, with the project's scenarios, and one opened can be saved", stands && takes && pane.rules.editing && [MVRuleHeldAt(pane) isEqual:@"sent"], [NSString stringWithFormat:@"%d %d %d %@", stands, takes, pane.rules.editing, sent]);
  MVRuleDrop(pane);
  [pane closeRules];
  // a capture that takes no rules shows none of them, and says why
  [pane show:@{@"op": @"network",
               @"capturing": @"trace",
               @"since": @1793000000000,
               @"entries": @[]}];
  NSButton *ruled = [pane valueForKey:@"_ruled"];
  BOOL off = !ruled.enabled && lineOf(pane).hidden;
  // and one in which nothing is set starts bare: what the last one had is no word of this one's
  [pane show:MVNetworkProbing(@[])];
  MVCheck(@"kept: a capture that takes no rules has the button dim, and the line goes as one begins", off && ruled.enabled && lineOf(pane).hidden, [NSString stringWithFormat:@"%d %d %@", off, ruled.enabled, lineOf(pane).said]);
  told(pane, @{@"rules": rules(2),
               @"strict": @YES});
  [pane show:@{@"op": @"network",
               @"har": @"shop.har",
               @"entries": @[MVNetworkRequest(1, @"GET", @"https://a.test/pay", 200, 20)]}];
  MVCheck(@"kept: no word of it stands over a HAR's list", lineOf(pane).hidden && !ruled.enabled, lineOf(pane).said);
  told(pane, @{});
  [pane show:@{@"op": @"network",
               @"capturing": @NO,
               @"ways": @[@"bytes"]}];
  MVCheck(@"kept: a device with no way that takes rules has none to set", !ruled.enabled && ruled.toolTip.length, ruled.toolTip);
  // but one made of a request of a list that stands is filled, to be read, and its form says what would take it
  [pane show:stopped(@{@"ways": @[@"bytes"]})];
  [pane show:@{@"op": @"network",
               @"form": @{@"host": @"a.test", @"path": @"/pay", @"does": @"answer", @"status": @"200"}}];
  MVCheck(@"kept: a rule made there is filled, cannot be saved and says why", pane.rules.editing && [MVRuleHeldAt(pane) isEqual:@"dim"] && pane.rules.off.length, pane.rules.off);
  MVRuleDrop(pane);
}

/// The whole of it said at the least width, in either language, and its button whole.
static void checkRoom(MVNetworkPane *pane) {
  NSRect was = pane.home.frame;
  [pane.home setContentSize:NSMakeSize(760, 520)];
  NSMutableArray<NSString *> *cut = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    told(pane, @{@"endedBy": @"Acme Agent",
                 @"lost": @YES,
                 @"kept": @NO,
                 @"rules": rules(2),
                 @"throttle": @"3g"});
    MVPump(0.05);
    NSTextField *words = [lineOf(pane) valueForKey:@"words"];
    NSSize needs = [words.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(words.frame), 1000)];
    if (NSHeight(words.frame) + 0.5 < needs.height || !MVStands(words, lineOf(pane)) || !MVStands(dropOf(pane), lineOf(pane)) || NSHeight(dropOf(pane).frame) < 20 || NSWidth(pane.home.frame) > 761) [cut addObject:[NSString stringWithFormat:@"%@ of %@ in %@", NSStringFromRect(words.frame), NSStringFromSize(needs), NSStringFromRect(lineOf(pane).frame)]];
  }
  MVTestTurkish(NO);
  [pane.home setFrame:was display:NO];
  MVCheck(@"kept: the line is whole in the window at its least, on as many lines as it takes", !cut.count, [cut componentsJoinedByString:@"; "]);
}

void MVCheckNetworkStopped(void) {
  MVNetworkSide *side = [MVNetworkSide new];
  MVNetworkPane *pane = side.pane;
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    if (![message[@"op"] isEqual:@"paneWatch"]) [sent addObject:message];
  };
  [pane openWindow:YES];
  MVPump(0.05);
  checkStop(pane, sent);
  checkSays(pane);
  checkRules(pane, sent);
  checkRoom(pane);
  [pane leaveHome];
}
