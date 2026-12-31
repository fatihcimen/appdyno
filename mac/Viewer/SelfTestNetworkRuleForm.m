// A rule in its form: every word of every rule the parent can tell goes in and comes back, whatever is changed beside
// it; what the fields of each thing a rule does send; which requests it takes; and a rule made of a request, from a
// capture that runs, one that stopped and a HAR.
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestNetworkRules.h"
#import "WindowParts.h"
#import "Words.h"

/// The parent's own rules, one for each word a rule can have and for each two of them, as its test writes them: each a
/// rule's line with the form it tells the window.
static NSArray<NSDictionary *> *told(NSString *_Nullable fixtures) {
  NSString *all = [NSString stringWithContentsOfFile:[fixtures stringByAppendingPathComponent:@"rule-forms.jsonl"] encoding:NSUTF8StringEncoding error:NULL];
  NSMutableArray<NSDictionary *> *rules = [NSMutableArray array];
  for (NSString *line in [all componentsSeparatedByString:@"\n"]) {
    NSDictionary *rule = line.length ? [NSJSONSerialization JSONObjectWithData:[line dataUsingEncoding:NSUTF8StringEncoding] options:0 error:NULL] : nil;
    if ([rule isKindOfClass:NSDictionary.class]) [rules addObject:rule];
  }
  return rules;
}

/// The words a person can read in a view, a line each.
static NSString *written(NSView *view) {
  if (view.hidden) return @"";
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  if ([view isKindOfClass:NSTextField.class]) [lines addObject:((NSTextField *)view).stringValue];
  for (NSView *part in view.subviews) {
    NSString *own = written(part);
    if (own.length) [lines addObject:own];
  }
  return [lines componentsJoinedByString:@"\n"];
}

/// Each opened in the form's own controls and read back; and again with one field changed, its delay.
static void checkRoundTrip(MVNetworkPane *pane, NSString *_Nullable fixtures) {
  NSArray<NSDictionary *> *all = told(fixtures);
  if (!fixtures) return MVSkip(@"rule form: every rule goes in its fields and comes back", @"no fixtures");
  NSMutableArray<NSString *> *lost = [NSMutableArray array], *spoilt = [NSMutableArray array];
  for (NSDictionary *rule in all) {
    [pane.rules fill:@{@"form": rule[@"form"], @"rule": rule[@"line"]}];
    if (![pane.rules.form isEqual:rule[@"form"]] || pane.rules.changed) [lost addObject:[NSString stringWithFormat:@"%@ -> %@", rule[@"line"], pane.rules.form]];
    NSMutableDictionary *slower = [rule[@"form"] mutableCopy];
    slower[@"delayMs"] = @"41";
    MVRuleType(pane, @"networkRuleDelay", @"41");
    if (![pane.rules.form isEqual:slower] || !pane.rules.changed) [spoilt addObject:[NSString stringWithFormat:@"%@ -> %@", rule[@"line"], pane.rules.form]];
    MVRuleType(pane, @"networkRuleDelay", rule[@"form"][@"delayMs"] ?: @"");
  }
  MVCheck(@"rule form: every rule goes in its fields and comes back, each word alone and beside each other", all.count > 200 && !lost.count, [NSString stringWithFormat:@"%lu rules, %lu lost: %@", (unsigned long)all.count, (unsigned long)lost.count, [lost subarrayWithRange:NSMakeRange(0, MIN(lost.count, 3u))]]);
  MVCheck(@"rule form: a rule changed in one field keeps every other, those with no field too", all.count > 200 && !spoilt.count, [NSString stringWithFormat:@"%lu spoilt: %@", (unsigned long)spoilt.count, [spoilt subarrayWithRange:NSMakeRange(0, MIN(spoilt.count, 3u))]]);
}

static void newRule(MVNetworkPane *pane) {
  MVRuleDrop(pane);
  // one made of a request leads back to it, and the rules are closed
  if (pane.rules.hidden) [pane openRules];
  [MVFindControl(pane.rules, @"networkRuleNew") performClick:nil];
}

/// Does: what a rule does chosen, each with its own fields and none of another's, and what each sends.
static void checkDoes(MVNetworkPane *pane) {
  newRule(pane);
  MVNetworkRules *rules = pane.rules;
  NSPopUpButton *does = (NSPopUpButton *)MVFindControl(rules, @"networkRuleDoes");
  NSArray<NSString *> *want = @[MVWord(@"Answer"), MVWord(@"Change"), MVWord(@"Fail"), MVWord(@"Send to Another Host"), MVWord(@"Pause"), MVWord(@"Only Wait")];
  NSArray<NSArray *> *own = @[
    @[@"Answer", @"networkRuleStatus", @{@"does": @"answer", @"status": @"503"}],
    @[@"Change", @"networkRuleChangeAdd", @{@"does": @"change"}],
    @[@"Fail", @"networkRuleFail", @{@"does": @"fail", @"fail": @"timeout"}],
    @[@"Send to Another Host", @"networkRuleTo", @{@"does": @"send", @"to": @"b.test"}],
    @[@"Pause", @"networkRuleHoldMs", @{@"does": @"pause", @"at": @"answer", @"holdMs": @"1500"}],
    @[@"Only Wait", @"networkRuleDelay", @{@"does": @"wait"}],
  ];
  MVRuleType(pane, @"networkRuleHost", @"a.test");
  MVRuleType(pane, @"networkRuleStatus", @"503");
  MVRuleChoose(pane, @"networkRuleFail", @"Timeout");
  MVRuleType(pane, @"networkRuleTo", @"b.test");
  MVRuleChoose(pane, @"networkRulePauses", @"Response");
  MVRuleType(pane, @"networkRuleHoldMs", @"1,5");
  NSMutableArray<NSString *> *wrong = [NSMutableArray array];
  for (NSArray *one in own) {
    MVRuleChoose(pane, @"networkRuleDoes", one[0]);
    NSMutableDictionary *form = [one[2] mutableCopy];
    form[@"host"] = @"a.test";
    if (![rules.form isEqual:form]) [wrong addObject:rules.form.description];
    for (NSArray *other in own) {
      // the delay is every rule's
      BOOL shows = other == one || [other[1] isEqual:@"networkRuleDelay"];
      if (MVFindNamed(rules, other[1]).isHiddenOrHasHiddenAncestor == shows) [wrong addObject:[NSString stringWithFormat:@"%@ under %@", other[1], one[0]]];
    }
  }
  MVCheck(@"rule form: Does offers what a rule may do, each with its own fields; what was typed for another goes in no rule", [does.itemTitles isEqual:want] && !wrong.count, [NSString stringWithFormat:@"%@ ; %@", [does.itemTitles componentsJoinedByString:@"|"], [wrong componentsJoinedByString:@"; "]]);
}

/// Rows added and taken out: conditions and changes, by what each is.
static void checkRows(MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  newRule(pane);
  MVRuleType(pane, @"networkRuleHost", @"a.test");
  MVRuleType(pane, @"networkRuleStatus", @"200");
  NSButton *add = MVFindControl(rules, @"networkRuleConditionAdd"), *save = MVFindControl(rules, @"networkRuleSave");
  for (int i = 0; i < 3; i++) [add performClick:nil];
  NSString *lacks = MVRuleHeldAt(pane);
  MVRuleType(pane, @"networkRuleCondition.0.name", @"page");
  MVRuleType(pane, @"networkRuleCondition.0.value", @"2");
  MVRuleChoose(pane, @"networkRuleCondition.1.kind", @"Operation");
  MVRuleType(pane, @"networkRuleCondition.1.value", @"Get Cart");
  MVRuleChoose(pane, @"networkRuleCondition.2.kind", @"Header");
  MVRuleType(pane, @"networkRuleCondition.2.name", @"X-Api");
  MVRuleType(pane, @"networkRuleCondition.2.value", @"2*");
  NSString *wrong = MVRuleHeldAt(pane);
  MVRuleType(pane, @"networkRuleCondition.1.value", @"GetCart");
  NSArray *all = @[@{@"is": @"query", @"name": @"page", @"value": @"2"}, @{@"is": @"operation", @"value": @"GetCart"}, @{@"is": @"header", @"name": @"X-Api", @"value": @"2*"}];
  BOOL whole = [rules.form[@"conditions"] isEqual:all];
  [MVFindControl(rules, @"networkRuleCondition.0.remove") performClick:nil];
  BOOL fewer = [rules.form[@"conditions"] isEqual:[all subarrayWithRange:NSMakeRange(1, 2)]];
  MVCheck(@"rule form: a condition is a row, by what it is; one that lacks its name or says no operation is not saved, and has the keyboard, and one taken out is gone", [lacks isEqual:@"networkRuleCondition.0.name"] && [wrong isEqual:@"networkRuleCondition.1.value"] && whole && fewer, [NSString stringWithFormat:@"%@ %@ %d %d %@", lacks, wrong, whole, fewer, rules.form]);
}

/// How a note of the form is written: red, quiet, or none.
static NSString *inkOf(NSView *form, NSString *words) {
  if ([form isKindOfClass:NSTextField.class] && [((NSTextField *)form).stringValue isEqual:words]) return [((NSTextField *)form).textColor isEqual:MVRed()] ? @"red" : @"quiet";
  for (NSView *part in form.subviews) {
    NSString *ink = part.hidden ? @"none" : inkOf(part, words);
    if (![ink isEqual:@"none"]) return ink;
  }
  return @"none";
}

/// Save on a form that is no rule yet goes to the first field in its way, from the top, and what that wants is red then.
static void checkSaveGoes(MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  newRule(pane);
  NSString *lacks = @"Write a host, or * for every host", *before = inkOf(rules, lacks);
  NSMutableArray<NSString *> *went = [NSMutableArray arrayWithObject:MVRuleHeldAt(pane)];
  NSString *after = inkOf(rules, lacks);
  MVRuleType(pane, @"networkRuleHost", @"a.test");
  MVRuleType(pane, @"networkRuleStatus", @"999");
  [MVFindControl(rules, @"networkRuleConditionAdd") performClick:nil];
  MVRuleType(pane, @"networkRulePath", @"x");
  [went addObject:MVRuleHeldAt(pane)];
  MVRuleType(pane, @"networkRulePath", @"/x");
  [went addObject:MVRuleHeldAt(pane)];
  MVRuleType(pane, @"networkRuleCondition.0.name", @"page");
  [went addObject:MVRuleHeldAt(pane)];
  MVRuleChoose(pane, @"networkRuleDoes", @"Send to Another Host");
  MVRuleType(pane, @"networkRuleDelay", @"soon");
  [went addObject:MVRuleHeldAt(pane)];
  MVRuleType(pane, @"networkRuleTo", @"b.test");
  [went addObject:MVRuleHeldAt(pane)];
  NSArray<NSString *> *want = @[@"networkRuleHost", @"networkRulePath", @"networkRuleCondition.0.name", @"networkRuleStatus", @"networkRuleTo", @"networkRuleDelay"];
  MVCheck(@"rule form: Save goes to the first field that keeps it from being a rule, from the top, and what it lacks is red once a person has tried", [went isEqual:want] && [before isEqual:@"quiet"] && [after isEqual:@"red"], [NSString stringWithFormat:@"%@ | %@, then %@", [went componentsJoinedByString:@" "], before, after]);
  MVRuleDrop(pane);
}

/// A body: what is wrong with its JSON by its line, and a file in its place.
static void checkBody(MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  NSString * (^says)(NSString *) = ^(NSString *body) {
    [rules fill:@{@"form": @{@"host": @"a.test", @"does": @"answer", @"body": body}}];
    return written(rules);
  };
  BOOL good = [says(@"{\"a\": 1}") containsString:MVWord(@"Valid JSON")];
  NSString *bad = says(@"{\"a\": 1,\n \"b\": 2\n \"c\": 3}");
  BOOL saves = MVFindControl(rules, @"networkRuleSave").enabled;
  NSString *plain = says(@"hello");
  MVCheck(@"rule form: a body that means to be JSON says that it is, or the line of its mistake, and may be sent either way; plain text says nothing", good && [bad containsString:@"line 3"] && saves && ![plain containsString:@"JSON"], bad);
  NSTextView *text = MVFindText(rules, @"networkRuleBody");
  NSView *well = text.enclosingScrollView;
  [pane.home layoutIfNeeded];
  MVCheck(@"rule form: a body has 160 points to be written in", NSHeight(well.frame) >= 158, NSStringFromRect(well.frame));
  // what a server answered in one line, too long for the text view to set out at each key
  NSMutableString *flat = [@"{\"items\":[" mutableCopy];
  for (int i = 0; flat.length < 300000; i++) [flat appendFormat:@"{\"id\":%d,\"big\":12345678901234567890},", i];
  [flat appendString:@"{}]}"];
  says(flat);
  double most = 0;
  text.selectedRange = NSMakeRange(0, 0);
  for (int i = 0; i < 3; i++) {
    double from = CACurrentMediaTime();
    [text insertText:@" " replacementRange:text.selectedRange];
    [pane.home displayIfNeeded];
    most = MAX(most, (CACurrentMediaTime() - from) * 1000);
  }
  NSString *set = [[rules.form[@"body"] componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet] componentsJoinedByString:@""];
  MVCheck(@"rule form: a long answer in one line is set out a value to a line, each as it was, and a key in it waits for no layout of all of it", !text.textLayoutManager && [text.string componentsSeparatedByString:@"\n"].count > 1000 && [set isEqual:flat], [NSString stringWithFormat:@"%@, %lu lines, a key in %.0f ms", text.textLayoutManager, (unsigned long)[text.string componentsSeparatedByString:@"\n"].count, most]);
  [rules fill:@{@"form": @{@"host": @"a.test", @"does": @"answer", @"file": @"mocks/orders.json"}}];
  BOOL file = text.isHiddenOrHasHiddenAncestor && [rules.form[@"file"] isEqual:@"mocks/orders.json"] && MVFindControl(rules, @"networkRuleFileText").hidden;
  MVCheck(@"rule form: a file stands in the body's place by its name, and one this window cannot read is not offered as text", file, rules.form.description);
}

/// An answer of a server has a dozen headers, and its body stands under them: three are shown, the rest on a press.
static void checkHeaders(MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  NSMutableArray *headers = [NSMutableArray array];
  for (int i = 0; i < 6; i++) [headers addObject:@{@"name": [NSString stringWithFormat:@"X-%d", i], @"value": @"1"}];
  NSDictionary *form = @{@"host": @"a.test", @"does": @"answer", @"status": @"200", @"headers": headers};
  [rules fill:@{@"form": form}];
  [pane.home layoutIfNeeded];
  NSView *third = MVFindNamed(rules, @"networkRuleHeader.2.name"), *fourth = MVFindNamed(rules, @"networkRuleHeader.3.name");
  NSButton *more = MVFindControl(rules, @"networkRuleHeaderMore");
  BOOL folded = MVStands(third, rules) && fourth.isHiddenOrHasHiddenAncestor && [more.title isEqual:MVFormat(@"Show %@ More", @[@"3"])] && [rules.form isEqual:form];
  [more performClick:nil];
  [pane.home layoutIfNeeded];
  MVCheck(@"rule form: of six headers three stand and the rest on a press, and the rule has them all", folded && !fourth.isHiddenOrHasHiddenAncestor && more.hidden && [rules.form isEqual:form], [NSString stringWithFormat:@"%d %@", folded, more.title]);
}

/// The rule as its text, from the form's More menu and back; and one with a word this window has no field for.
static void checkText(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  NSString *line = @"\"a.test/x\" status=503";
  NSDictionary *form = @{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"503"};
  NSMutableDictionary *probing = [MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/x", 200, 3)]) mutableCopy];
  probing[@"rules"] = @[MVRuleTold(line, @"aa1111", 0, form, nil), MVRuleTold(@"\"a.test\" status=200 mood=calm", @"ff6666", 0, @{@"host": @"a.test", @"does": @"answer", @"status": @"200", @"mood": @"calm"}, nil)];
  [pane show:probing];
  [pane openRules];
  MVRuleOpen(pane, 0);
  NSTextView *text = MVFindText(rules, @"networkRule");
  id<NSMenuItemValidation> editor = MVFindControl(rules, @"networkRuleMore").target;
  SEL turn = NSSelectorFromString(@"turnAsText");
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:@"As Text" action:turn keyEquivalent:@""];
  [NSApp sendAction:turn to:editor from:item];
  BOOL shown = !text.isHiddenOrHasHiddenAncestor && [text.string isEqual:line] && !rules.changed && MVFindNamed(rules, @"networkRuleHost").isHiddenOrHasHiddenAncestor;
  [NSApp sendAction:turn to:editor from:item];
  BOOL back = text.isHiddenOrHasHiddenAncestor && !rules.changed && [rules.form isEqual:form];
  [NSApp sendAction:turn to:editor from:item];
  text.string = @"\"a.test/x\" fail=dns";
  [text didChangeText];
  NSDictionary *read = @{@"host": @"a.test", @"path": @"/x", @"does": @"fail", @"fail": @"dns"};
  MVPump(0.35);
  NSDictionary *asks = MVRuleSent(sent, @"networkRuleTry");
  BOOL asked = [asks[@"rule"] isEqual:text.string] && MVRuleTried(pane, sent, @{@"ids": @[@1],
                                                                                @"rule": text.string,
                                                                                @"form": read});
  [NSApp sendAction:turn to:editor from:item];
  BOOL filled = rules.changed && [rules.form isEqual:read] && !MVFindNamed(rules, @"networkRuleHost").isHiddenOrHasHiddenAncestor;
  MVCheck(@"rule form: As Text shows the rule's line, and what is typed there fills the fields as the parent read it", shown && back && asked && filled, [NSString stringWithFormat:@"%d %d %d %d %@", shown, back, asked, filled, asks]);
  MVRuleDrop(pane);
  MVRuleOpen(pane, 1);
  BOOL whole = !text.isHiddenOrHasHiddenAncestor && [text.string hasSuffix:@"mood=calm"] && ![editor validateMenuItem:item];
  text.string = @"\"a.test\" status=201 mood=calm";
  [text didChangeText];
  [sent removeAllObjects];
  [MVFindControl(rules, @"networkRuleSave") performClick:nil];
  NSDictionary *saved = MVRuleSent(sent, @"networkRuleSave");
  MVRuleAnswered(pane, sent, YES);
  MVCheck(@"rule form: a rule with a word no field has is its text alone, and is saved as that, the word with it", whole && [saved isEqual:(@{@"op": @"control", @"name": @"networkRuleSave", @"id": @"ff6666", @"rule": @"\"a.test\" status=201 mood=calm"})], [saved description]);
}

void MVCheckNetworkRuleForms(NSString *fixtures) {
  MVNetworkPane *pane = [MVNetworkPane new];
  pane.onSend = ^(__unused NSDictionary *message) {
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1240, 760)];
  [pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://a.test/v1", 200, 3)])];
  [pane openRules];
  checkRoundTrip(pane, fixtures);
  checkDoes(pane);
  checkRows(pane);
  checkSaveGoes(pane);
  MVRuleDrop(pane);
  [pane openRules];
  checkBody(pane);
  checkHeaders(pane);
  MVRuleDrop(pane);
  [pane leaveHome];
}

/// The rows of the list with a bar at their start, by their keys.
static NSArray<NSString *> *barred(MVNetworkPane *pane) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSMutableArray<NSString *> *keys = [NSMutableArray array];
  [list.tableView enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, NSInteger at) {
    if (((MVNetworkRowView *)view).taken) [keys addObject:list.shown[(NSUInteger)at].key];
  }];
  return [keys sortedArrayUsingSelector:@selector(compare:)];
}

static NSString *matches(MVNetworkPane *pane) {
  NSButton *show = MVFindControl(pane.rules, @"networkRuleShow");
  NSTextField *says = (NSTextField *)((NSStackView *)show.superview).arrangedSubviews.firstObject;
  return show.isHiddenOrHasHiddenAncestor ? @"" : says.stringValue;
}

/// The requests the rule open would take, as the parent counted them: marked in the list, and counted of those listed.
static void checkTakes(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  NSArray *entries = @[MVNetworkRequest(1, @"GET", @"https://a.test/v1/items/7", 200, 3), MVNetworkRequest(2, @"GET", @"https://b.test/", 200, 3), MVNetworkRequest(3, @"GET", @"https://a.test/v1/items/8", 200, 3)];
  NSMutableDictionary *probing = [MVNetworkProbing(entries) mutableCopy];
  NSDictionary *above = MVRuleTold(@"\"a.test\" fail=dns", @"dd4444", 0, @{@"host": @"a.test", @"does": @"fail", @"fail": @"dns"}, nil);
  probing[@"rules"] = @[above];
  [pane show:probing];
  [pane openRules];
  newRule(pane);
  [sent removeAllObjects];
  MVRuleType(pane, @"networkRulePath", @"/v1/items/*");
  MVPump(0.3);
  BOOL early = MVRuleSent(sent, @"networkRuleTry") != nil;
  MVRuleType(pane, @"networkRuleHost", @"a.test");
  MVRuleType(pane, @"networkRuleStatus", @"404");
  MVPump(0.35);
  NSDictionary *asks = MVRuleSent(sent, @"networkRuleTry");
  BOOL asked = MVRuleTried(pane, sent, @{@"ids": @[@1, @3, @9],
                                         @"rule": @"\"a.test/v1/items/*\" status=404",
                                         @"unsure": @2,
                                         @"hiddenBy": @"dd4444"});
  BOOL form = [asks[@"form"] isEqual:(@{@"host": @"a.test", @"path": @"/v1/items/*", @"does": @"answer", @"status": @"404"})];
  MVCheck(@"rule form: once it says what it takes and does, the parent is asked which requests that is, a moment after the last key", !early && asked && form, asks.description);
  MVCheck(@"rule form: those listed are counted and each has a bar at its start; one not listed is not counted", [matches(pane) isEqual:@"Matches 2 of 3 listed requests"] && [barred(pane) isEqual:(@[@"1", @"3"])], [NSString stringWithFormat:@"%@ | %@", matches(pane), barred(pane)]);
  NSString *notes = written(rules);
  MVCheck(@"rule form: a rule above that takes every one of them first is named, and what was not saved is said not to be known", [notes containsString:@"Never used: this rule above takes them first: a.test fails: No Such Host"] && [notes containsString:@"2 more may match: their headers or bodies were not saved"], notes);
  MVTestTurkish(YES);
  MVRuleType(pane, @"networkRuleStatus", @"405");
  MVRuleTried(pane, sent, @{@"ids": @[@1, @3],
                            @"rule": @"r"});
  MVCheck(@"rule form: the count is said in Turkish in a Turkish window", [matches(pane) isEqual:@"Listedeki 3 istekten 2 tanesi uyuyor"], matches(pane));
  MVTestTurkish(NO);
  probing[@"entries"] = [entries arrayByAddingObject:MVNetworkRequest(4, @"GET", @"https://a.test/v1/items/9", 200, 3)];
  [pane show:probing];
  // an answer to a form asked of before is another's
  [pane show:@{@"op": @"network",
               @"trying": @{@"turn": @1, @"ids": @[@2]}}];
  BOOL held = [barred(pane) isEqual:(@[@"1", @"3"])];
  MVPump(1.0);
  BOOL again = MVRuleTried(pane, sent, @{@"ids": @[@1, @3, @4],
                                         @"rule": @"r"});
  MVCheck(@"rule form: a request that comes is asked of too, and an answer to a form typed over since is not this one's", held && again && [matches(pane) isEqual:@"Matches 3 of 4 listed requests"] && barred(pane).count == 3, [NSString stringWithFormat:@"%d %d %@ | %@", held, again, matches(pane), barred(pane)]);
  MVRuleType(pane, @"networkRuleStatus", @"x");
  MVPump(0.35);
  BOOL none = !barred(pane).count && !matches(pane).length;
  MVRuleDrop(pane);
  MVCheck(@"rule form: a form that is no rule marks nothing, and closed it leaves no bar", none && !rules.editing && !barred(pane).count, nil);
}

/// ⌘↩ is the open form's, and Repeat is off till it closes.
static void checkSaveKey(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [list selectKey:@"1"];
  BOOL before = MVNetworkOffers(pane, @"networkRepeat");
  newRule(pane);
  MVRuleType(pane, @"networkRuleHost", @"a.test");
  MVRuleType(pane, @"networkRuleStatus", @"404");
  BOOL during = MVNetworkOffers(pane, @"networkRepeat");
  [sent removeAllObjects];
  NSEvent *press = [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagCommand timestamp:0 windowNumber:pane.home.windowNumber context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:36];
  BOOL took = [pane.home performKeyEquivalent:press];
  NSDictionary *saved = MVRuleSent(sent, @"networkRuleSave");
  MVRuleAnswered(pane, sent, YES);
  MVCheck(@"rule form: ⌘↩ saves the open form, and Repeat, whose key it is, is off till it closes", before && !during && took && saved && !MVRuleSent(sent, @"networkRepeat") && MVNetworkOffers(pane, @"networkRepeat"), [NSString stringWithFormat:@"%d %d %d %@", before, during, took, sent]);
}

/// A rule made of a request: in three steps with the list in sight, and the person is back at the request.
static void checkMock(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane closeRules];
  [list selectKey:@"3"];
  [sent removeAllObjects];
  [pane detailAct:@"networkMockFrom"];
  BOOL asks = [sent.lastObject isEqual:(@{@"op": @"control",
                                          @"name": @"networkMockFrom",
                                          @"id": @3})];
  NSDictionary *form = @{@"method": @"GET",
                         @"host": @"a.test",
                         @"path": @"/v1/items/8",
                         @"does": @"answer",
                         @"status": @"200",
                         @"headers": @[@{@"name": @"Content-Type", @"value": @"application/json"}],
                         @"body": @"{\"id\":8}"};
  [pane show:@{@"op": @"network",
               @"form": form,
               @"rule": @"r",
               @"fields": @{}}];
  BOOL opens = rules.editing && rules.fromRequest && [rules.form isEqual:form] && MVStands(list, pane) && MVFindControl(rules, @"networkRuleSave").enabled;
  [MVFindControl(rules, @"networkRuleSave") performClick:nil];
  NSDictionary *saved = MVRuleSent(sent, @"networkRuleSave");
  MVRuleAnswered(pane, sent, YES);
  NSView *card = [pane valueForKey:@"_detailView"];
  MVCheck(@"rule form: a mock of a request takes three steps with the list in sight, and Save leads back to the request", asks && opens && [saved isEqual:(@{@"op": @"control", @"name": @"networkRuleSave", @"form": form})] && rules.hidden && !card.isHiddenOrHasHiddenAncestor && [list.selected.key isEqual:@"3"], [NSString stringWithFormat:@"%d %d %@", asks, opens, saved]);
  [sent removeAllObjects];
  [pane act:@"networkMockFrom" value:@"items[0].name" on:@"3"];
  BOOL value = [sent.lastObject isEqual:(@{@"op": @"control",
                                           @"name": @"networkMockFrom",
                                           @"id": @3,
                                           @"path": @"items[0].name"})];
  NSDictionary *change = @{@"method": @"GET",
                           @"host": @"a.test",
                           @"path": @"/v1/items/8",
                           @"does": @"change",
                           @"changes": @[@{@"is": @"value", @"name": @"items[0].name", @"value": @"Ada"}]};
  [pane show:@{@"op": @"network", @"form": change}];
  NSTextField *becomes = (NSTextField *)MVFindNamed(rules, @"networkRuleChange.0.value");
  MVCheck(@"rule form: one value of an answer opens the same form with that value to change", value && [rules.form isEqual:change] && MVStands(becomes, pane) && [becomes.stringValue isEqual:@"Ada"], rules.form.description);
  MVRuleDrop(pane);
}

/// From a capture that stopped and from a HAR: the form is filled all the same, and says what it lacks to be set.
static void checkMockElsewhere(MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  NSArray *entries = @[MVNetworkRequest(3, @"GET", @"https://a.test/v1/items/8", 200, 3)];
  NSDictionary *stopped = @{@"op": @"network",
                            @"capturing": @NO,
                            @"was": @"probe",
                            @"kept": @YES,
                            @"bodies": @YES,
                            @"ways": @[@"probe"],
                            @"entries": entries};
  NSDictionary *form = @{@"host": @"a.test", @"path": @"/v1/items/8", @"does": @"answer", @"status": @"200"};
  [pane show:stopped];
  [list selectKey:@"3"];
  BOOL offered = MVNetworkOffers(pane, @"networkMockFrom") && !MVNetworkOffers(pane, @"networkRepeat");
  [pane show:@{@"op": @"network", @"form": form, @"lacks": @"none"}];
  NSButton *save = MVFindControl(rules, @"networkRuleSave");
  NSString *said = written(rules);
  BOOL waits = rules.editing && !save.enabled && [said containsString:MVWord(@"Start a capture in the app to turn this rule on. Until then it cannot be saved.")] && [said containsString:MVWord(@"The body was not saved")];
  [pane show:stopped];
  BOOL stays = rules.editing && !rules.hidden;
  [pane show:MVNetworkProbing(entries)];
  MVCheck(@"rule form: made of a request of a capture that stopped, it is filled and says that a capture is to be started, and can be saved once one runs", offered && waits && stays && save.enabled, [NSString stringWithFormat:@"%d %d %d %d: %@", offered, waits, stays, save.enabled, said]);
  MVRuleDrop(pane);
  [pane show:@{@"op": @"network", @"har": @"orders.har", @"entries": entries}];
  [list selectKey:@"3"];
  offered = MVNetworkOffers(pane, @"networkMockFrom") && !MVNetworkOffers(pane, @"networkRepeat");
  [pane show:@{@"op": @"network", @"form": form}];
  MVCheck(@"rule form: made of a request of an open HAR, it is set in the capture that runs under it", offered && rules.editing && save.enabled, [NSString stringWithFormat:@"%d %d %d", offered, rules.editing, save.enabled]);
  MVRuleDrop(pane);
}

void MVCheckNetworkRuleTakes(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1240, 760)];
  checkTakes(pane, sent);
  checkSaveKey(pane, sent);
  checkMock(pane, sent);
  checkMockElsewhere(pane);
  checkText(pane, sent);
  [pane leaveHome];
  MVCheckNetworkRuleDeletes();
  MVCheckNetworkRuleEffect();
}
