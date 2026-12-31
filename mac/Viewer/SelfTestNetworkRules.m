// The rules of the Network window, in one kept behind: each as a sentence with its switch, one opened in the card's
// place beside the list, and what a person's changes send, each of one rule by its name.
#import "SelfTestNetworkRules.h"
#import "Place.h"
#import "SelfTestNetworkCompare.h"
#import "Toast.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

NSDictionary *MVRuleTold(NSString *line, NSString *name, NSInteger hits, NSDictionary *form, NSDictionary *more) {
  NSMutableDictionary *rule = [@{@"rule": line,
                                 @"id": name,
                                 @"hits": @(hits),
                                 @"form": form} mutableCopy];
  [rule addEntriesFromDictionary:more ?: @{}];
  return rule;
}

void MVRuleOpen(MVNetworkPane *pane, NSInteger row) {
  NSTableView *table = [pane.rules valueForKey:@"_table"];
  [table selectRowIndexes:[NSIndexSet indexSetWithIndex:(NSUInteger)row] byExtendingSelection:NO];
  [table keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:table.window.windowNumber context:nil characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:kVK_Return]];
}

void MVRuleType(MVNetworkPane *pane, NSString *field, NSString *words) {
  NSTextField *typed = (NSTextField *)MVFindNamed(pane.rules, field);
  typed.stringValue = words;
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:typed];
}

void MVRuleChoose(MVNetworkPane *pane, NSString *choice, NSString *title) {
  NSPopUpButton *menu = (NSPopUpButton *)MVFindControl(pane.rules, choice);
  [menu selectItemWithTitle:MVWord(title)];
  [menu sendAction:menu.action to:menu.target];
}

static NSDictionary *_Nullable sentAs(NSArray<NSDictionary *> *sent, NSString *name) {
  return [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == %@", name]].lastObject;
}

NSDictionary *MVRuleSent(NSArray<NSDictionary *> *sent, NSString *name) {
  NSMutableDictionary *one = [sentAs(sent, name) mutableCopy];
  // the turn of a Save is for its answer alone
  if ([name isEqual:@"networkRuleSave"]) one[@"turn"] = nil;
  return one;
}

BOOL MVRuleTried(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, NSDictionary *said) {
  NSNumber *turn = nil;
  // it asks a quarter of a second after the last key
  for (int i = 0; i < 20 && !turn; i++) {
    MVPump(0.05);
    turn = MVRuleSent(sent, @"networkRuleTry")[@"turn"];
  }
  NSMutableDictionary *trying = [said mutableCopy];
  trying[@"turn"] = turn ?: @0;
  [pane show:@{@"op": @"network", @"trying": trying}];
  [sent removeAllObjects];
  return turn != nil;
}

NSString *MVRuleHeldAt(MVNetworkPane *pane) {
  NSButton *save = MVFindControl(pane.rules, @"networkRuleSave");
  if (!save.enabled) return @"dim";
  [save performClick:nil];
  if (!save.enabled) return @"sent";
  id keyed = pane.rules.window.firstResponder;
  if ([keyed isKindOfClass:NSTextView.class] && [keyed isFieldEditor]) keyed = [keyed delegate];
  return [keyed isKindOfClass:NSView.class] ? [keyed identifier] ?: @"no name" : @"none";
}

void MVRuleDrop(MVNetworkPane *pane) {
  [pane.rules leave:^{}];
  [MVToastOf(pane.home) leave];
}

void MVRuleAnswered(MVNetworkPane *pane, NSArray<NSDictionary *> *sent, BOOL ok) {
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @(ok),
               @"turn": sentAs(sent, @"networkRuleSave")[@"turn"] ?: @0,
               @"text": ok ? @"Rule saved" : @"not a rule"}];
}

/// A key pressed in the window, as a person's comes to what has the keyboard.
static void keyed(NSWindow *window, unichar character, unsigned short code) {
  NSString *typed = [NSString stringWithCharacters:&character length:1];
  NSEventModifierFlags arrow = character == NSDownArrowFunctionKey ? NSEventModifierFlagFunction | NSEventModifierFlagNumericPad : 0;
  [window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:arrow timestamp:0 windowNumber:window.windowNumber context:nil characters:typed charactersIgnoringModifiers:typed isARepeat:NO keyCode:code]];
}

static NSDictionary *first(void) {
  return MVRuleTold(@"\"a.test/x\" method=POST status=503 body=\"{\\\"error\\\":\\\"down\\\"}\"", @"aa1111", 2, @{@"method": @"POST", @"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"503", @"body": @"{\"error\":\"down\"}"}, nil);
}

static NSDictionary *second(void) {
  return MVRuleTold(@"\"a.test/y\" fail=offline off", @"bb2222", 0, @{@"host": @"a.test", @"path": @"/y", @"does": @"fail", @"fail": @"offline"}, @{@"off": @YES});
}

static NSDictionary *holding(NSArray *rules, NSDictionary *_Nullable more) {
  NSMutableDictionary *m = [@{@"op": @"network",
                              @"capturing": @"probe",
                              @"since": @1793000000000,
                              @"bodies": @YES,
                              @"rules": rules,
                              @"entries": @[MVNetworkRequest(7, @"POST", @"https://a.test/x", 200, 12), MVNetworkRequest(8, @"GET", @"https://a.test/y", 200, 9)]} mutableCopy];
  [m addEntriesFromDictionary:more ?: @{}];
  return m;
}

static NSButton *control(MVNetworkPane *pane, NSString *name) {
  return MVFindControl(MVNetworkTop(pane), name);
}

/// The switch of the rule in that row, turned on as a person turns it.
static void turnOn(MVNetworkPane *pane, NSInteger row) {
  NSTableView *table = [pane.rules valueForKey:@"_table"];
  NSView *cell = [table viewAtColumn:0 row:row makeIfNecessary:YES];
  NSSwitch *on = (NSSwitch *)MVFindControl(cell, [NSString stringWithFormat:@"networkRuleOn.%ld", (long)row]);
  on.state = NSControlStateValueOn;
  [on sendAction:on.action to:on.target];
}

static void press(MVWindow *window, NSString *name) {
  [window pokeClick:name];
  MVPump(0.1);
}

/// A rule opens on a click anywhere on its row, as on its words: between its two lines and past where its words end. A
/// hosted Mac's click came between the lines, and its row's stack took it with the list choosing nothing.
static void checkClickAnywhere(MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  NSTableView *table = [rules valueForKey:@"_table"];
  [pane.home layoutIfNeeded];
  [pane.home displayIfNeeded];
  NSMutableArray<NSString *> *missed = [NSMutableArray array];
  for (NSString *place in @[@"between its lines", @"past its words"]) {
    NSView *row = [table viewAtColumn:0 row:1 makeIfNecessary:YES];
    NSStackView *lines = nil;
    for (NSView *part in row.subviews)
      if ([part isKindOfClass:NSStackView.class]) lines = (NSStackView *)part;
    NSRect says = lines.arrangedSubviews.firstObject.frame, took = lines.arrangedSubviews.lastObject.frame;
    BOOL down = NSMinY(says) < NSMinY(took);
    double between = down ? (NSMaxY(says) + NSMinY(took)) / 2 : (NSMinY(says) + NSMaxY(took)) / 2;
    NSPoint at = [place hasPrefix:@"past"] ? NSMakePoint(NSMaxX(lines.bounds) - 2, NSMidY(says)) : NSMakePoint(NSMinX(says) + 4, between);
    at = [lines convertPoint:at toView:nil];
    NSString *under = [pane.home.contentView.superview hitTest:at].className;
    MVRealClick(pane.home, at);
    MVPump(0.1);
    if (!rules.editing || ![rules.form[@"path"] isEqual:@"/y"]) [missed addObject:[NSString stringWithFormat:@"%@ (%@ under it): %@", place, under, rules.form]];
    [control(pane, @"networkRuleCancel") performClick:nil];
    MVPump(0.1);
  }
  MVCheck(@"rules: a click anywhere on a rule's row opens it, between its two lines and past their words as on them", !missed.count, [missed componentsJoinedByString:@"; "]);
}

/// The project's scenarios under the rules: the one whose rules hold chosen, another sent by its name, None by none.
static void checkScenarios(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSPopUpButton *menu = (NSPopUpButton *)MVFindControl(pane.rules, @"networkScenario");
  [pane show:holding(@[], nil)];
  BOOL none = menu.isHiddenOrHasHiddenAncestor;
  [pane show:holding(@[], @{@"scenarios": @[@"backend-down", @"slow-cdn"],
                            @"scenario": @"slow-cdn"})];
  NSArray *offered = menu.itemTitles;
  BOOL chosen = [menu.titleOfSelectedItem isEqual:@"slow-cdn"] && MVStands(menu, pane);
  MVLook(window, @"rules-scenario");
  [sent removeAllObjects];
  [menu selectItemAtIndex:1];
  [menu sendAction:menu.action to:menu.target];
  [menu selectItemAtIndex:0];
  [menu sendAction:menu.action to:menu.target];
  NSArray *want = @[@{@"op": @"control", @"name": @"networkScenario", @"scenario": @"backend-down"}, @{@"op": @"control", @"name": @"networkScenario"}];
  MVCheck(@"rules: the project's scenarios stand under them, None first and the one whose rules hold chosen; one chosen is sent by its name, None by none, and with none there is no menu", none && chosen && [offered isEqual:(@[MVWord(@"None"), @"backend-down", @"slow-cdn"])] && [sent isEqual:want], [NSString stringWithFormat:@"%@ ; %@", [offered componentsJoinedByString:@"|"], sent]);
}

/// The rules stand where the card stood, as wide, the requests beside them; closed, that card stands again.
static void checkPlace(MVWindow *window, MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  MVNetworkTable *list = [pane valueForKey:@"_list"];
  [pane show:holding(@[first(), second()], nil)];
  [pane.home setContentSize:NSMakeSize(1240, 760)];
  // what an answer before this left at the foot goes 4 s after it came: between the two looks, it moved the card by its row
  [pane foot:@{}];
  [list selectKey:@"7"];
  [pane.home layoutIfNeeded];
  NSView *card = [pane valueForKey:@"_detailView"];
  NSRect stood = [card convertRect:card.bounds toView:nil];
  press(window, @"networkShowRules");
  [pane.home layoutIfNeeded];
  NSRect rule = [rules convertRect:rules.bounds toView:nil], wide = [list convertRect:list.bounds toView:nil];
  BOOL there = !rules.hidden && NSEqualRects(NSIntegralRect(stood), NSIntegralRect(rule)) && MVStands(list, pane) && NSMaxX(wide) <= NSMinX(rule) + 1 && card.isHidden;
  MVCheck(@"rules: they stand in the card's place, as wide as it was, with the list of requests beside them", there, [NSString stringWithFormat:@"card %@, rules %@, list %@", NSStringFromRect(stood), NSStringFromRect(rule), NSStringFromRect(wide)]);
  // the list is a person's to use meanwhile
  [list selectKey:@"8"];
  BOOL kept = !rules.hidden && [list.selected.key isEqual:@"8"];
  press(window, @"networkRulesClose");
  [pane.home layoutIfNeeded];
  NSRect back = [card convertRect:card.bounds toView:nil];
  MVCheck(@"rules: a request chosen meanwhile leaves them open, and closed the card stands again as wide, on it", kept && rules.hidden && !card.isHiddenOrHasHiddenAncestor && NSEqualRects(NSIntegralRect(stood), NSIntegralRect(back)) && [pane.detail containsString:@"/y"], [NSString stringWithFormat:@"%d %@ then %@: %@", kept, NSStringFromRect(stood), NSStringFromRect(back), pane.detail]);
  [list selectKey:nil];
  press(window, @"networkShowRules");
  [pane.home layoutIfNeeded];
  MVCheck(@"rules: with no request open they open beside the list all the same", MVStands(rules, pane) && MVStands(list, pane) && NSWidth(rules.frame) >= 420, NSStringFromRect(rules.frame));
}

/// Each reads as a sentence, and what keeps one from ever being used is said.
static void checkSentences(MVWindow *window, MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  [pane show:holding(@[first(), second()], @{@"strict": @YES,
                                             @"unmatched": @"fail"})];
  NSArray<NSString *> *says = @[@"POST /x answers 503, a.test · took 2 requests", [NSString stringWithFormat:@"/y fails: %@, %@ · a.test · took 0 requests", MVWord(@"Offline"), MVWord(@"Off")]];
  MVCheck(@"rules: each reads as a sentence, what it takes and then what it does, with its host, what it took and whether it is off", [rules.says isEqual:says], [rules.says componentsJoinedByString:@" | "]);
  NSButton *section = control(pane, @"networkShowRules");
  MVCheck(@"rules: its button says how many are on, one of the two", section.state == NSControlStateValueOn && [section.accessibilityLabel isEqual:[NSString stringWithFormat:@"%@, 1", MVWord(@"Rules")]], section.accessibilityLabel);
  MVLook(window, @"rules");
  NSDictionary *all = MVRuleTold(@"\"*\" delayMs=1500 times=3", @"dd4444", 0, @{@"host": @"*", @"does": @"wait", @"delayMs": @"1500", @"times": @"3"}, nil);
  NSDictionary *hidden = MVRuleTold(@"\"a.test\" to=b.test op=GetCart turn=2", @"ee5555", 0, @{@"host": @"a.test",
                                                                                               @"conditions": @[@{@"is": @"operation", @"value": @"GetCart"}],
                                                                                               @"does": @"send",
                                                                                               @"to": @"b.test",
                                                                                               @"also": @[@"turn=2"]},
                                    @{@"hiddenBy": @"dd4444", @"by": @"Acme Agent"});
  // a word this window has no place for: its line, whole
  NSDictionary *newer = MVRuleTold(@"\"a.test\" status=200 mood=calm", @"ff6666", 1, @{@"host": @"a.test", @"does": @"answer", @"status": @"200", @"mood": @"calm"}, nil);
  [pane show:holding(@[all, hidden, newer], nil)];
  NSArray<NSString *> *more = @[@"Every request waits 1.50 s, the first 3 times, took 0 requests", @"a.test (GetCart) turn=2 goes to b.test, Never used: a rule above takes its requests · by Acme Agent", @"\"a.test\" status=200 mood=calm, took 1 request"];
  MVCheck(@"rules: one hidden by a rule above says so, words with no field are in its sentence, and one with a word this window does not know is its line", [rules.says isEqual:more], [rules.says componentsJoinedByString:@" | "]);
  MVTestTurkish(YES);
  [pane show:holding(@[first(), second(), hidden], nil)];
  NSArray<NSString *> *turkish = @[@"POST /x 503 ile yanıtlanır, a.test · 2 istek aldı", @"/y başarısız olur: Çevrimdışı, Kapalı · a.test · 0 istek aldı", @"a.test (GetCart) turn=2 şuraya gider: b.test, Hiç kullanılmaz: üstündeki bir kural isteklerini alıyor · Acme Agent tarafından"];
  MVCheck(@"rules: a sentence is Turkish in a Turkish window, the rule's own words as they are", [rules.says isEqual:turkish], [rules.says componentsJoinedByString:@" | "]);
  MVTestTurkish(NO);
}

/// One opened, changed and saved; one refused; a new one; one as its text; and one taken out.
static void checkSaves(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  NSTableView *table = [rules valueForKey:@"_table"];
  [pane show:holding(@[first(), second()], nil)];
  [sent removeAllObjects];
  turnOn(pane, 1);
  NSDictionary *switched = @{@"op": @"control",
                             @"name": @"networkRuleSwitch",
                             @"id": @"bb2222",
                             @"on": @YES};
  MVCheck(@"rules: one is turned on by its own switch, by its name, without being opened", [sent.lastObject isEqual:switched] && !rules.editing, [sent.lastObject description]);
  press(window, @"networkRule.0");
  NSButton *save = control(pane, @"networkRuleSave");
  NSView *host = MVFindNamed(rules, @"networkRuleHost"), *path = MVFindNamed(rules, @"networkRulePath"), *status = MVFindNamed(rules, @"networkRuleStatus");
  [pane.home layoutIfNeeded];
  double left = NSMinX([host convertRect:host.bounds toView:rules]);
  BOOL column = fabs(left - NSMinX([path convertRect:path.bounds toView:rules])) < 1 && fabs(left - NSMinX([status convertRect:status.bounds toView:rules])) < 1;
  MVCheck(@"rules: one clicked opens in their place in fields with names, filled from it, in one column", rules.editing && [rules.form isEqual:first()[@"form"]] && !rules.changed && column && table.isHiddenOrHasHiddenAncestor && !control(pane, @"networkRuleRemove").isHiddenOrHasHiddenAncestor && save.enabled, [NSString stringWithFormat:@"%d, in one column %d, changed %d: %@", save.enabled, column, rules.changed, rules.form]);
  MVRuleType(pane, @"networkRuleStatus", @"404");
  MVLook(window, @"rules-edit");
  [sent removeAllObjects];
  press(window, @"networkRuleSave");
  NSMutableDictionary *form = [first()[@"form"] mutableCopy];
  form[@"status"] = @"404";
  NSDictionary *saved = @{@"op": @"control", @"name": @"networkRuleSave", @"id": @"aa1111", @"form": form};
  BOOL waits = rules.editing && !save.enabled;
  MVRuleAnswered(pane, sent, NO);
  BOOL stays = rules.editing && save.enabled && [rules.form[@"status"] isEqual:@"404"];
  press(window, @"networkRuleSave");
  MVRuleAnswered(pane, sent, YES);
  MVCheck(@"rules: changed in one field, the rule is sent as its fields, by its name, and never the whole list; refused, it stands as it was typed, and set, it closes", [MVRuleSent(sent, @"networkRuleSave") isEqual:saved] && waits && stays && !rules.editing, [NSString stringWithFormat:@"waits %d, stays %d: %@", waits, stays, MVRuleSent(sent, @"networkRuleSave")]);
  [pane show:holding(@[first(), second()], nil)];
  MVCheck(@"rules: a change of this window's own is not said to be another's", !rules.moved, nil);
  press(window, @"networkRuleNew");
  MVCheck(@"rules: a new one opens as an answer of 200, to be saved once it says of what", rules.editing && [rules.form isEqual:(@{@"host": @"", @"does": @"answer", @"status": @"200"})] && [MVRuleHeldAt(pane) isEqual:@"networkRuleHost"] && control(pane, @"networkRuleRemove").isHiddenOrHasHiddenAncestor, rules.form.description);
  MVRuleType(pane, @"networkRuleHost", @"a.test");
  MVRuleType(pane, @"networkRuleStatus", @"");
  NSString *lacks = MVRuleHeldAt(pane);
  MVRuleType(pane, @"networkRuleStatus", @"20");
  NSString *wrong = MVRuleHeldAt(pane);
  MVCheck(@"rules: nothing is saved while a field lacks something or says what no rule can", [lacks isEqual:@"networkRuleStatus"] && [wrong isEqual:lacks], [NSString stringWithFormat:@"%@ %@", lacks, wrong]);
  MVRuleType(pane, @"networkRuleStatus", @"200");
  press(window, @"networkRuleSave");
  MVRuleAnswered(pane, sent, YES);
  NSDictionary *added = @{@"op": @"control",
                          @"name": @"networkRuleSave",
                          @"form": @{@"host": @"a.test", @"does": @"answer", @"status": @"200"}};
  MVCheck(@"rules: and is sent as one new rule", [MVRuleSent(sent, @"networkRuleSave") isEqual:added], [MVRuleSent(sent, @"networkRuleSave") description]);
  press(window, @"networkRule.1");
  press(window, @"networkRuleRemove");
  NSDictionary *removed = @{@"op": @"control", @"name": @"networkRuleRemove", @"id": @"bb2222"};
  MVCheck(@"rules: and one is removed by its name at the click, the rest left as they are", !pane.home.attachedSheet && [sent.lastObject isEqual:removed] && !rules.editing, [sent.lastObject description]);
}

/// As a list takes the keyboard: the arrow keys choose, Return opens, Delete takes out the one chosen, Esc closes.
static void checkKeys(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  NSTableView *table = [rules valueForKey:@"_table"];
  [pane show:holding(@[first(), second()], nil)];
  [pane.home makeFirstResponder:table];
  [table deselectAll:nil];
  keyed(pane.home, NSDownArrowFunctionKey, kVK_DownArrow);
  keyed(pane.home, NSDownArrowFunctionKey, kVK_DownArrow);
  BOOL down = !rules.editing && table.selectedRow == 1;
  keyed(pane.home, '\r', kVK_Return);
  BOOL opened = rules.editing && [rules.form[@"fail"] isEqual:@"offline"];
  keyed(pane.home, 0x1B, kVK_Escape);
  BOOL back = !rules.editing && !rules.hidden && pane.home.firstResponder == table && table.selectedRow == 1;
  [sent removeAllObjects];
  keyed(pane.home, NSDeleteCharacter, kVK_Delete);
  BOOL deleted = !pane.home.attachedSheet && [sent.lastObject isEqual:(@{@"op": @"control", @"name": @"networkRuleRemove", @"id": @"bb2222"})];
  keyed(pane.home, 0x1B, kVK_Escape);
  MVCheck(@"rules: the arrow keys choose a rule, Return opens it, Delete takes it out, and Esc closes the form and then the rules", down && opened && back && deleted && rules.hidden, [NSString stringWithFormat:@"down %d, opened %d, back %d, deleted %d, hidden %d", down, opened, back, deleted, rules.hidden]);
  press(window, @"networkShowRules");
}

/// Where words in sight stand in the window: nowhere, where none of them says so.
static NSRect placeOf(NSView *view, NSString *words) {
  if (view.hiddenOrHasHiddenAncestor) return NSZeroRect;
  NSTextField *text = [view isKindOfClass:NSTextField.class] ? (NSTextField *)view : nil;
  if ([text.stringValue isEqual:words]) return [text.superview convertRect:[text alignmentRectForFrame:text.frame] toView:nil];
  for (NSView *part in view.subviews) {
    NSRect place = placeOf(part, words);
    if (!NSIsEmptyRect(place)) return place;
  }
  return NSZeroRect;
}

/// Another's change of the rules while one is open and typed in.
static void checkOthers(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  NSDictionary *agents = MVRuleTold(@"\"a.test/z\" fail=timeout", @"cc3333", 0, @{@"host": @"a.test", @"path": @"/z", @"does": @"fail", @"fail": @"timeout"}, nil);
  [pane show:holding(@[first(), second()], nil)];
  press(window, @"networkRule.0");
  MVRuleType(pane, @"networkRuleStatus", @"429");
  [pane show:holding(@[agents, first(), second()], @{@"elsewhere": @YES})];
  MVCheck(@"rules: one an agent adds while another is open is listed, and the open one keeps what was typed", rules.count == 3 && rules.editing && !rules.moved && [rules.form[@"status"] isEqual:@"429"] && [pane.answer.said isEqual:MVWord(@"The rules or the speed were changed elsewhere")], [NSString stringWithFormat:@"%@ | %@", rules.form, pane.answer.said]);
  [sent removeAllObjects];
  press(window, @"networkRuleSave");
  NSDictionary *saved = MVRuleSent(sent, @"networkRuleSave");
  // what was asked before the rule was saved is answered first: a request sent again, a speed or a scenario set, and
  // the Save of a form left since
  NSMutableArray<NSString *> *took = [NSMutableArray array];
  if (!rules.editing || control(pane, @"networkRuleSave").enabled) [took addObject:@"none"];
  for (NSDictionary *of in @[@{@"id": @11,
                               @"text": @"Sent again from this Mac"},
                             @{@"text": @"Speed set"}, @{@"text": @"Scenario set"}, @{@"turn": @-1,
                                                                                      @"text": @"Rule saved"}])
    for (NSNumber *ok in @[@NO, @YES]) {
      NSMutableDictionary *answer = [@{@"op": @"answer", @"name": @"network", @"ok": ok} mutableCopy];
      [answer addEntriesFromDictionary:of];
      [pane show:answer];
      if (!rules.editing || control(pane, @"networkRuleSave").enabled) [took addObject:of[@"text"]];
    }
  MVCheck(@"rules: one being saved waits for its own answer, and not for that of a request sent again, of a speed or a scenario set, or of another Save", !took.count, [took componentsJoinedByString:@", "]);
  MVRuleAnswered(pane, sent, YES);
  MVCheck(@"rules: and is saved by its name, wherever the list moved it, and nothing of the agent's is sent", [saved[@"id"] isEqual:@"aa1111"] && [saved[@"form"][@"status"] isEqual:@"429"] && !rules.editing, sent.description);
  turnOn(pane, 2);
  MVCheck(@"rules: a switch is of the rule in its row now, by its name", [sent.lastObject[@"id"] isEqual:@"bb2222"], [sent.lastObject description]);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"That rule was changed elsewhere"}];
  MVCheck(@"rules: a change the parent found no rule for is said in the window's words", [pane.answer.said isEqual:MVWord(@"That rule was changed elsewhere")], pane.answer.said);
  NSMutableDictionary *made = [first() mutableCopy];
  made[@"by"] = @"Acme Agent";
  [pane show:holding(@[made, second()], nil)];
  press(window, @"networkRule.0");
  MVRuleType(pane, @"networkRuleStatus", @"418");
  NSString *by = MVFormat(@"by %@", @[@"Acme Agent"]);
  BOOL named = !NSIsEmptyRect(placeOf(rules, by));
  [pane show:holding(@[second()], @{@"elsewhere": @YES})];
  MVLook(window, @"rules-moved");
  [pane.home layoutIfNeeded];
  NSRect title = placeOf(rules, MVWord(@"New Rule")), note = placeOf(rules, MVWord(@"This rule was changed elsewhere. What you typed is kept: save it again, or leave it.")), still = placeOf(rules, by), save = [control(pane, @"networkRuleSave") convertRect:control(pane, @"networkRuleSave").bounds toView:nil];
  MVCheck(@"rules: one kept as a new one names no maker, and what is said of it stands under its title, as wide as the form", named && NSIsEmptyRect(still) && fabs(NSMinX(title) - NSMinX(note)) < 0.6 && fabs(NSMaxX(note) - NSMaxX(save)) < 4, [NSString stringWithFormat:@"named %d, still %@, title %@, note %@, Save %@", named, NSStringFromRect(still), NSStringFromRect(title), NSStringFromRect(note), NSStringFromRect(save)]);
  [sent removeAllObjects];
  press(window, @"networkRuleSave");
  NSDictionary *anew = MVRuleSent(sent, @"networkRuleSave");
  MVCheck(@"rules: the rule open taken out elsewhere is said to be, and what was typed is kept, to be saved again as a new one", rules.moved && rules.editing && [rules.form[@"status"] isEqual:@"418"] && !anew[@"id"] && [anew[@"form"][@"status"] isEqual:@"418"], [anew description]);
  MVRuleAnswered(pane, sent, YES);
}

/// A form a person changed closes at once, whatever closes it, and stands again as it was typed by the Undo said with it.
static void checkLeaves(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  [pane show:holding(@[first(), second()], nil)];
  press(window, @"networkRule.0");
  press(window, @"networkRuleCancel");
  BOOL still = !rules.editing && !MVToastOf(pane.home);
  press(window, @"networkRule.0");
  MVRuleType(pane, @"networkRuleStatus", @"500");
  press(window, @"networkRuleCancel");
  MVLook(window, @"rules-leave");
  MVToastView *toast = MVToastOf(pane.home);
  BOOL closed = !rules.editing && !pane.home.attachedSheet && [toast.words isEqual:MVWord(@"Rule closed without saving it")] && [toast.action.title isEqual:MVWord(@"Undo")];
  [toast.action performClick:nil];
  BOOL back = rules.editing && [rules.form[@"status"] isEqual:@"500"] && [control(pane, @"networkRuleSave") isEnabled];
  // the toolbar's button closes them all, and ⌘Z brings back the form in its place, the rule still by its name
  [control(pane, @"networkShowRules") performClick:nil];
  MVPump(0.2);
  BOOL all = !rules.editing && rules.hidden;
  NSString *menu = pane.home.undoManager.undoActionName;
  [pane.home.undoManager undo];
  MVPump(0.2);
  [sent removeAllObjects];
  press(window, @"networkRuleSave");
  NSDictionary *saved = MVRuleSent(sent, @"networkRuleSave");
  MVRuleAnswered(pane, sent, YES);
  BOOL again = [saved[@"form"][@"status"] isEqual:@"500"] && [saved[@"id"] isEqual:@"aa1111"] && !rules.editing;
  MVCheck(@"rules: a form a person changed closes at once, said with Undo, which opens it as it was typed; so does ⌘Z, by its name; one not changed closes with no word", still && closed && back && all && again && [menu isEqual:MVWord(@"Close Rule")], [NSString stringWithFormat:@"at once %d, closed %d “%@”, back %d, all %d, “%@”, again %d: %@", still, closed, toast.words, back, all, menu, again, saved]);
  [pane show:holding(@[first(), second()], nil)];
}

void MVCheckNetworkRules(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  NSRect was = pane.home.frame;
  [pane show:holding(@[], nil)];
  press(window, @"networkShowRules");
  MVCheck(@"rules: with none, a card says what a rule is good for, with one button to make one, beside the list", !rules.hidden && rules.count == 0 && MVStands(control(pane, @"networkRuleNew"), pane) && MVStands([pane valueForKey:@"_list"], pane), nil);
  MVLook(window, @"rules-none");
  press(window, @"networkRulesClose");
  checkPlace(window, pane);
  checkSentences(window, pane);
  checkSaves(window, pane, sent);
  checkKeys(window, pane, sent);
  checkOthers(window, pane, sent);
  checkLeaves(window, pane, sent);
  NSButton *strict = [rules valueForKey:@"_strict"], *unmatched = [rules valueForKey:@"_unmatched"];
  [pane show:holding(@[first(), second()], @{@"strict": @YES,
                                             @"unmatched": @"fail"})];
  MVCheck(@"rules: what the capture holds beside them stands as an agent set it", strict.state == NSControlStateValueOn && unmatched.state == NSControlStateValueOn && !rules.editing, nil);
  unmatched.state = NSControlStateValueOff;
  [unmatched sendAction:unmatched.action to:unmatched.target];
  NSDictionary *passes = @{@"op": @"control", @"name": @"networkKeep", @"unmatched": @"pass"};
  MVCheck(@"rules: and each is set by its own switch, by the op's word", [sent.lastObject isEqual:passes], [sent.lastObject description]);
  checkClickAnywhere(pane);
  checkScenarios(window, pane, sent);
  [pane show:holding(@[first(), second()], nil)];
  [pane.home setFrame:was display:YES];
}
