// The line over the buttons of a rule's form that says what the rule will do as it now stands: of each thing a rule
// does, in both languages; after each field a person changes; of one that is no rule yet, one that is off and one
// written as text; and whole in the narrowest window.
#import "Choices.h"
#import "NetworkPane.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestNetworkRules.h"
#import "WindowParts.h"
#import "Words.h"

static NSTextField *lineOf(MVNetworkPane *pane) {
  NSView *note = MVFindNamed(pane.rules, @"networkRuleEffect");
  return note.isHiddenOrHasHiddenAncestor ? nil : (NSTextField *)((NSStackView *)note).arrangedSubviews.firstObject;
}

static NSString *saidIn(MVNetworkPane *pane) {
  return lineOf(pane).stringValue ?: @"-";
}

/// Each thing a rule does, with the whole of the address it takes and how often.
static void checkEach(MVNetworkPane *pane) {
  NSArray<NSArray *> *rules = @[
    @[@{@"method": @"GET", @"host": @"a.test", @"path": @"/v1/items", @"does": @"answer", @"status": @"503", @"times": @"2"}, @"GET a.test/v1/items answers 503, the first 2 times", @"GET a.test/v1/items 503 ile yanıtlanır, ilk 2 kez"],
    @[@{@"host": @"*", @"does": @"fail", @"fail": @"dns"}, @"Every request fails: No Such Host", @"Her istek başarısız olur: Böyle Bir Host Yok"],
    @[@{@"host": @"*", @"path": @"/v1/pay", @"does": @"send", @"to": @"b.test"}, @"*/v1/pay goes to b.test", @"*/v1/pay şuraya gider: b.test"],
    @[@{@"host": @"a.test", @"does": @"wait", @"delayMs": @"1500", @"times": @"1"}, @"a.test waits 1.50 s, only once", @"a.test 1,50 sn bekler, yalnızca bir kez"],
    @[@{@"host": @"a.test",
        @"path": @"/x",
        @"does": @"change",
        @"delayMs": @"200",
        @"changes": @[@{@"is": @"value", @"name": @"items[0].name", @"value": @"Ada"}]},
      @"a.test/x is changed: items[0].name, after 200 ms", @"a.test/x değiştirilir: items[0].name, 200 ms sonra"],
    @[@{@"host": @"a.test",
        @"path": @"/x",
        @"does": @"pause",
        @"at": @"answer",
        @"conditions": @[@{@"is": @"query", @"name": @"page", @"value": @"2"}]},
      @"a.test/x (page=2) is paused before its response", @"a.test/x (page=2) yanıtından önce duraklatılır"],
  ];
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSArray *rule in rules) {
      [pane.rules fill:@{@"form": rule[0]}];
      if (![saidIn(pane) isEqual:rule[turkish.boolValue ? 2 : 1]]) [wrong addObject:saidIn(pane)];
    }
  }
  MVTestTurkish(NO);
  MVCheck(@"rule effect: one line says which requests a rule takes, by their whole address, what then happens and how often, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@" | "]);
}

/// Said again at each change, with nothing waited for; and nothing promised of what is no rule yet.
static void checkFollows(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  void (^note)(void) = ^{
    [said addObject:saidIn(pane)];
  };
  MVRuleDrop(pane);
  [pane openRules];
  [MVFindControl(pane.rules, @"networkRuleNew") performClick:nil];
  note();
  MVRuleType(pane, @"networkRuleHost", @"a.test");
  note();
  MVRuleType(pane, @"networkRulePath", @"/x");
  MVRuleType(pane, @"networkRuleStatus", @"404");
  note();
  MVRuleType(pane, @"networkRuleStatus", @"9");
  note();
  MVRuleChoose(pane, @"networkRuleDoes", @"Fail");
  MVRuleChoose(pane, @"networkRuleFail", @"Timeout");
  note();
  // what the parent alone can tell is wrong, till the next change
  [sent removeAllObjects];
  MVRuleTried(pane, sent, @{@"wrong": @"no such host"});
  note();
  MVRuleType(pane, @"networkRuleHost", @"b.test");
  note();
  NSString *none = @"No effect yet";
  NSArray<NSString *> *want = @[none, @"a.test answers 200", @"a.test/x answers 404", none, @"a.test/x fails: Timeout", none, @"b.test/x fails: Timeout"];
  MVCheck(@"rule effect: it follows each field as it is typed or chosen, and says that a form that is no rule yet does nothing", [said isEqual:want], [said componentsJoinedByString:@" | "]);
  MVRuleDrop(pane);
}

/// One opened from the list: off, it does nothing till it is turned on; as text, it is what the parent read of that.
static void checkListed(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSMutableDictionary *probing = [MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/x", 200, 3)]) mutableCopy];
  NSDictionary *form = @{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"503"};
  NSString *line = @"\"a.test/x\" status=503";
  probing[@"rules"] = @[MVRuleTold([line stringByAppendingString:@" off"], @"aa1111", 0, form, @{@"off": @YES}), MVRuleTold(line, @"bb2222", 0, form, nil)];
  [pane show:probing];
  [pane openRules];
  MVRuleOpen(pane, 0);
  NSString *off = saidIn(pane);
  probing[@"rules"] = @[MVRuleTold(line, @"aa1111", 0, form, nil), probing[@"rules"][1]];
  [pane show:probing];
  NSString *on = saidIn(pane);
  MVCheck(@"rule effect: a rule that is off says so before what it would do, till it is turned on", [off isEqual:@"Off now: a.test/x answers 503"] && [on isEqual:@"a.test/x answers 503"], [NSString stringWithFormat:@"%@ | %@", off, on]);
  MVRuleDrop(pane);
  MVRuleOpen(pane, 1);
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  id editor = MVFindControl(pane.rules, @"networkRuleMore").target;
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:@"As Text" action:NSSelectorFromString(@"turnAsText") keyEquivalent:@""];
  NSTextView *text = MVFindText(pane.rules, @"networkRule");
  void (^types)(NSString *, NSDictionary *) = ^(NSString *words, NSDictionary *answer) {
    text.string = words;
    [text didChangeText];
    MVRuleTried(pane, sent, answer);
    [said addObject:saidIn(pane)];
  };
  [NSApp sendAction:item.action to:editor from:item];
  [said addObject:saidIn(pane)];
  types(@"\"a.test/x\" fail=dns", @{@"rule": @"r",
                                    @"form": @{@"host": @"a.test", @"path": @"/x", @"does": @"fail", @"fail": @"dns"}});
  types(@"\"a.test/x\" fail=", @{@"wrong": @"fail needs a way"});
  // a word the form has no place for: what it does is its text's to say
  types(@"\"a.test/x\" mood=calm", @{@"rule": @"r",
                                     @"form": @{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"mood": @"calm"}});
  types(@"", @{});
  NSString *none = @"No effect yet: the text is not a rule";
  MVCheck(@"rule effect: of a rule written as text it says what the parent read, and nothing of a word it has no place for", [said isEqual:(@[@"a.test/x answers 503", @"a.test/x fails: No Such Host", none, @"-", none])], [said componentsJoinedByString:@" | "]);
  MVRuleDrop(pane);
}

/// What goes with a request sent to another host is said under that host before the rule is saved, and only there: the
/// person's Save is what lets it go to any host. With no host written, what is still to be written takes its place.
static void checkSends(MVNetworkPane *pane) {
  NSTextField * (^said)(void) = ^NSTextField * {
    NSStackView *note = (NSStackView *)MVFindNamed(pane.rules, @"networkRuleToNote");
    NSTextField *words = (NSTextField *)note.arrangedSubviews.firstObject;
    return !note.isHiddenOrHasHiddenAncestor && [words.stringValue isEqual:MVWord(@"Cookies and tokens go there too.")] ? words : nil;
  };
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    [pane.rules fill:@{@"form": @{@"host": @"a.test", @"does": @"answer", @"status": @"200"}}];
    if (said()) [wrong addObject:@"said of an answer"];
    [pane.rules fill:@{@"form": @{@"host": @"a.test", @"does": @"send", @"to": @"b.test"}}];
    [pane.home layoutIfNeeded];
    NSTextField *note = said();
    NSView *to = MVFindNamed(pane.rules, @"networkRuleTo");
    double under = NSMinY([to convertRect:to.bounds toView:nil]) - NSMaxY([note convertRect:note.bounds toView:nil]);
    if (!note || under < 0 || under > 12 || !MVStands(note, pane)) [wrong addObject:[NSString stringWithFormat:@"%@: %.0f under", note, under]];
    MVRuleType(pane, @"networkRuleTo", @"");
    if (said()) [wrong addObject:@"said of no host"];
  }
  MVTestTurkish(NO);
  MVCheck(@"rule form: a rule that sends to another host says under it that cookies and tokens go there too, in English and Turkish", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  MVRuleDrop(pane);
  // a form filled from outside the list leads back past it when it closes
  if (pane.rules.hidden) [pane openRules];
}

/// In the narrowest window a long address takes more lines, all of it in sight over the buttons; one past any room is
/// cut at its end and whole under the pointer, and leaves the fields their place.
static void checkRoom(MVNetworkPane *pane) {
  NSDictionary *form = @{@"method": @"DELETE",
                         @"host": @"orders.eu-west-1.shop.example.test",
                         @"path": @"/v2/customers/48213/orders/8f1c2d/shipments/*",
                         @"does": @"answer",
                         @"status": @"503",
                         @"delayMs": @"1500",
                         @"times": @"12"};
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  double lines = 0;
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSNumber *wide in @[@(pane.home.contentMinSize.width), @1240]) {
      [pane.home setContentSize:NSMakeSize(wide.doubleValue, 760)];
      [pane.rules fill:@{@"form": form}];
      [pane.home layoutIfNeeded];
      NSTextField *line = lineOf(pane);
      NSButton *save = MVFindControl(pane.rules, @"networkRuleSave");
      NSRect here = [line convertRect:line.bounds toView:nil], under = [save convertRect:save.bounds toView:nil];
      double needs = [line.cell cellSizeForBounds:NSMakeRect(0, 0, NSWidth(line.bounds), 10000)].height;
      if (!line || needs > NSHeight(line.bounds) + 0.5 || NSMinY(here) < NSMaxY(under) || !MVStands(line, pane)) [wrong addObject:[NSString stringWithFormat:@"%@ at %@: needs %.0f of %@ over %@", turkish, wide, needs, NSStringFromRect(here), NSStringFromRect(under)]];
      lines = MAX(lines, needs / MVLineHeight(line.font));
    }
  }
  MVTestTurkish(NO);
  NSMutableDictionary *endless = [form mutableCopy];
  endless[@"path"] = [@"/v2" stringByPaddingToLength:3000 withString:@"/customers/48213" startingAtIndex:0];
  [pane.rules fill:@{@"form": endless}];
  [pane.home layoutIfNeeded];
  NSTextField *line = lineOf(pane);
  BOOL held = line && NSHeight(line.bounds) < MVLineHeight(line.font) * 5 && [line.toolTip isEqual:line.stringValue] && [line.toolTip hasSuffix:@"the first 12 times"];
  MVCheck(@"rule effect: a long one takes the lines it needs over the buttons in the narrowest window, and one of no end four of them, whole under the pointer", !wrong.count && lines > 1.5 && held, [NSString stringWithFormat:@"%@ ; %.1f lines ; %@ of %lu letters", [wrong componentsJoinedByString:@" | "], lines, NSStringFromRect(line.bounds), (unsigned long)line.toolTip.length]);
  MVRuleDrop(pane);
}

void MVCheckNetworkRuleEffect(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1240, 760)];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/v1", 200, 3)])];
  [pane openRules];
  checkEach(pane);
  checkFollows(pane, sent);
  checkListed(pane, sent);
  checkSends(pane);
  checkRoom(pane);
  [pane leaveHome];
}
