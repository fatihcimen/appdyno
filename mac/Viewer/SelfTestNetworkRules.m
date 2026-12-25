// The rules of the Network pane, in a window kept behind: each as a sentence with its switch, one opened to be changed
// in fields with names, and what a person's changes send, each of one rule by its name.
#import "Place.h"
#import "SelfTest.h"
#import "WindowParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

static NSDictionary *rule(NSString *line, NSString *name, NSInteger hits, BOOL off, NSDictionary *fields) {
  return @{@"rule": line,
           @"id": name,
           @"hits": @(hits),
           @"off": @(off),
           @"fields": fields};
}

/// A key pressed in the window, as a person's comes to what has the keyboard.
static void keyed(NSWindow *window, unichar character, unsigned short code) {
  NSString *typed = [NSString stringWithCharacters:&character length:1];
  NSEventModifierFlags arrow = character == NSDownArrowFunctionKey ? NSEventModifierFlagFunction | NSEventModifierFlagNumericPad : 0;
  [window sendEvent:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:arrow timestamp:0 windowNumber:window.windowNumber context:nil characters:typed charactersIgnoringModifiers:typed isARepeat:NO keyCode:code]];
}

/// A rule opens on a click anywhere on its row, as on its words: between its two lines and past where its words end. A
/// hosted Mac's click came between the lines, and its row's stack took it with the list choosing nothing.
static void checkClickAnywhere(MVNetworkPane *pane) {
  MVNetworkRules *rules = pane.rules;
  NSTableView *table = [rules valueForKey:@"_table"];
  [pane.home layoutIfNeeded];
  [pane.home displayIfNeeded];
  NSView *row = [table viewAtColumn:0 row:1 makeIfNecessary:YES];
  NSStackView *lines = nil;
  for (NSView *part in row.subviews)
    if ([part isKindOfClass:NSStackView.class]) lines = (NSStackView *)part;
  NSRect says = lines.arrangedSubviews.firstObject.frame, took = lines.arrangedSubviews.lastObject.frame;
  BOOL down = NSMinY(says) < NSMinY(took);
  double between = down ? (NSMaxY(says) + NSMinY(took)) / 2 : (NSMinY(says) + NSMaxY(took)) / 2;
  NSDictionary<NSString *, NSValue *> *places = @{@"between its lines": [NSValue valueWithPoint:NSMakePoint(NSMinX(says) + 4, between)],
                                                  @"past its words": [NSValue valueWithPoint:NSMakePoint(NSMaxX(lines.bounds) - 2, NSMidY(says))]};
  NSButton *cancel = [rules valueForKey:@"_cancel"];
  NSMutableArray<NSString *> *missed = [NSMutableArray array];
  for (NSString *place in places) {
    NSPoint at = [lines convertPoint:places[place].pointValue toView:nil];
    NSString *under = [pane.home.contentView.superview hitTest:at].className;
    MVRealClick(pane.home, at);
    MVPump(0.1);
    if (!rules.editing || table.selectedRow != 1) [missed addObject:[NSString stringWithFormat:@"%@ (%@ under it): chosen %ld", place, under, (long)table.selectedRow]];
    [cancel sendAction:cancel.action to:cancel.target];
    MVPump(0.1);
  }
  MVCheck(@"rules: a click anywhere on a rule's row opens it, between its two lines and past their words as on them", !missed.count, [missed componentsJoinedByString:@"; "]);
}

/// Does, in a rule's form: what a rule does chosen, each with its own fields and none of another's, a pause among them.
static void checkDoes(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRuleForm *form = pane.rules.form;
  NSPopUpButton *does = (NSPopUpButton *)MVFindControl(form, @"networkRuleDoes");
  NSDictionary<NSString *, NSTextField *> *texts = [form valueForKey:@"_texts"];
  NSView *status = texts[@"status"], *fail = MVFindControl(form, @"networkRuleFail"), *hold = texts[@"holdMs"];
  [window pokeClick:@"networkRuleNew"];
  MVPump(0.1);
  NSArray<NSString *> *offered = does.itemTitles;
  BOOL answers = does.indexOfSelectedItem == 0 && MVStands(status, pane) && fail.isHiddenOrHasHiddenAncestor && hold.isHiddenOrHasHiddenAncestor;
  texts[@"host"].stringValue = @"a.test";
  texts[@"path"].stringValue = @"/pay";
  texts[@"status"].stringValue = @"503";
  [does selectItemWithTitle:MVWord(@"Pause the Answer")];
  [does sendAction:does.action to:does.target];
  texts[@"holdMs"].stringValue = @"60000";
  BOOL pauses = MVStands(hold, pane) && status.isHiddenOrHasHiddenAncestor;
  MVLook(window, @"rules-pause");
  [sent removeAllObjects];
  [window pokeClick:@"networkRuleSave"];
  MVPump(0.1);
  NSArray<NSString *> *want = @[MVWord(@"Answer"), MVWord(@"Fail"), MVWord(@"Send to Another Host"), MVWord(@"Pause the Request"), MVWord(@"Pause the Answer"), MVWord(@"Only Wait")];
  MVCheck(@"rules: Does offers what a rule may do, Pause among them, each with its own fields; the status typed before goes in no line", [offered isEqual:want] && answers && pauses && [sent.lastObject isEqual:(@{@"op": @"control",
                                                                                                                                                                                                                    @"name": @"networkRuleSave",
                                                                                                                                                                                                                    @"fields": @{@"host": @"a.test", @"path": @"/pay", @"hold": @"answer", @"holdMs": @"60000"}})],
          [NSString stringWithFormat:@"%@ ; %@", [offered componentsJoinedByString:@"|"], sent.lastObject]);
  // Add closed the form: a rule opened again, its line read back
  [window pokeClick:@"networkRuleNew"];
  MVPump(0.1);
  [form show:@{@"host": @"a.test", @"hold": @"request"} line:@"\"a.test\" hold"];
  BOOL request = [does.titleOfSelectedItem isEqual:MVWord(@"Pause the Request")] && MVStands(hold, pane);
  [form show:@{@"host": @"a.test", @"fail": @"timeout"} line:@"\"a.test\" fail=timeout"];
  MVCheck(@"rules: a rule's line read back sets Does: a pause of the request, a failure with its kind", request && [does.titleOfSelectedItem isEqual:MVWord(@"Fail")] && MVStands(fail, pane) && [form.fields isEqual:(@{@"host": @"a.test", @"fail": @"timeout"})], form.fields.description);
  [window pokeClick:@"networkRuleCancel"];
  MVPump(0.1);
}

/// The project's scenarios beside New Rule: the one whose rules hold chosen, another sent by its name, None by none.
static void checkScenarios(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  NSPopUpButton *menu = (NSPopUpButton *)MVFindControl(pane.rules, @"networkScenario");
  NSDictionary *told = @{@"op": @"network",
                         @"capturing": @"probe",
                         @"since": @1793000000000,
                         @"rules": @[],
                         @"entries": @[]};
  [pane show:told];
  BOOL none = menu.isHiddenOrHasHiddenAncestor;
  NSMutableDictionary *with = [told mutableCopy];
  with[@"scenarios"] = @[@"backend-down", @"slow-cdn"];
  with[@"scenario"] = @"slow-cdn";
  [pane show:with];
  NSArray *offered = menu.itemTitles;
  BOOL chosen = [menu.titleOfSelectedItem isEqual:@"slow-cdn"] && MVStands(menu, pane);
  MVLook(window, @"rules-scenario");
  [sent removeAllObjects];
  [menu selectItemAtIndex:1];
  [menu sendAction:menu.action to:menu.target];
  [menu selectItemAtIndex:0];
  [menu sendAction:menu.action to:menu.target];
  NSArray *want = @[@{@"op": @"control", @"name": @"networkScenario", @"scenario": @"backend-down"}, @{@"op": @"control", @"name": @"networkScenario"}];
  MVCheck(@"rules: the project's scenarios stand beside New Rule, None first and the one whose rules hold chosen; one chosen is sent by its name, None by none, and with none there is no menu", none && chosen && [offered isEqual:(@[MVWord(@"None"), @"backend-down", @"slow-cdn"])] && [sent isEqual:want], [NSString stringWithFormat:@"%@ ; %@", offered, sent]);
}

void MVCheckNetworkRules(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  MVNetworkRules *rules = pane.rules;
  MVNetworkRuleForm *form = rules.form;
  NSDictionary *first = rule(@"\"a.test/x\" method=POST status=503 body=\"{\\\"error\\\":\\\"down\\\"}\"", @"aa1111", 2, NO, @{@"method": @"POST", @"host": @"a.test", @"path": @"/x", @"status": @"503", @"body": @"{\"error\":\"down\"}"});
  NSDictionary *second = rule(@"\"a.test/y\" fail=offline off", @"bb2222", 0, YES, @{@"host": @"a.test", @"path": @"/y", @"fail": @"offline"});
  NSDictionary * (^holding)(NSArray *, NSDictionary *) = ^(NSArray *held, NSDictionary *more) {
    NSMutableDictionary *m = [@{@"op": @"network",
                                @"capturing": @"probe",
                                @"since": @1793000000000,
                                @"bodies": @YES,
                                @"rules": held,
                                @"entries": @[]} mutableCopy];
    [m addEntriesFromDictionary:more];
    return m;
  };
  NSButton * (^control)(NSString *) = ^(NSString *name) {
    return MVFindControl(MVNetworkTop(pane), name);
  };
  [pane show:holding(@[], @{})];
  [window pokeClick:@"networkShowRules"];
  MVPump(0.1);
  MVCheck(@"rules: with none, a card says what a rule is, and New Rule stands under it", !rules.hidden && rules.count == 0 && !control(@"networkRuleNew").isHiddenOrHasHiddenAncestor && [[pane valueForKey:@"_list"] isHiddenOrHasHiddenAncestor] && !pane.detail.length, nil);
  [pane show:holding(@[first, second], @{@"strict": @YES,
                                         @"unmatched": @"fail"})];
  NSArray<NSString *> *says = @[@"POST a.test/x → 503 {\"error\":\"down\"}, took 2 requests", [NSString stringWithFormat:@"a.test/y → %@, %@ · took 0 requests", MVWord(@"Offline"), MVWord(@"Off")]];
  MVCheck(@"rules: each reads as a sentence, what it takes and then what it does, with what it took and whether it is off", [rules.says isEqual:says], [rules.says componentsJoinedByString:@" | "]);
  NSButton *section = control(@"networkShowRules");
  MVCheck(@"rules: its button says how many are on, one of the two", section.state == NSControlStateValueOn && [section.accessibilityLabel isEqual:[NSString stringWithFormat:@"%@, 1", MVWord(@"Rules")]], section.accessibilityLabel);
  MVLook(window, @"rules");
  NSTableView *table = [rules valueForKey:@"_table"];
  NSSwitch *off = [[table viewAtColumn:0 row:1 makeIfNecessary:YES] valueForKey:@"on"];
  [sent removeAllObjects];
  off.state = NSControlStateValueOn;
  [off sendAction:off.action to:off.target];
  NSDictionary *switched = @{@"op": @"control",
                             @"name": @"networkRuleSwitch",
                             @"id": @"bb2222",
                             @"on": @YES};
  MVCheck(@"rules: one is turned on by its own switch, by its name, without being opened", [sent.lastObject isEqual:switched] && !rules.editing, [sent.lastObject description]);
  [window pokeClick:@"networkRule.0"];
  MVPump(0.1);
  NSButton *save = control(@"networkRuleSave");
  // where the click went, should it open nothing: a hosted Mac's came between the row's two lines, which took none then
  NSView *row = [table viewAtColumn:0 row:0 makeIfNecessary:NO];
  NSPoint mid = [row convertPoint:NSMakePoint(NSMidX(row.bounds), NSMidY(row.bounds)) toView:nil];
  NSString *went = [NSString stringWithFormat:@"%@; editing %d, chosen %ld, row 0 at %@ in %@ on %@, %@ under it, key %@", form.fields.description, rules.editing, (long)table.selectedRow, NSStringFromPoint(mid), NSStringFromRect(row.window.frame), NSStringFromRect(row.window.screen.frame), [row.window.contentView.superview hitTest:mid].className, NSApp.keyWindow.className];
  MVCheck(@"rules: one clicked opens under the list in fields with names, filled from it", rules.editing && [form.fields isEqual:first[@"fields"]] && [save.title isEqual:MVWord(@"Save")] && !control(@"networkRuleRemove").isHiddenOrHasHiddenAncestor, went);
  [pane.home layoutIfNeeded];
  NSRect stands = [rules convertRect:rules.bounds toView:nil], whole = pane.home.contentView.bounds;
  NSView *listCard = [rules valueForKey:@"_listCard"], *editCard = [rules valueForKey:@"_editCard"];
  double between = NSMinY([listCard convertRect:listCard.bounds toView:nil]) - NSMaxY([editCard convertRect:editCard.bounds toView:nil]);
  MVCheck(@"rules: in the middle of the window as wide as a form reads, the one opened right under the list", fabs(NSMidX(stands) - NSMidX(whole)) < 2 && NSWidth(stands) >= 600 && between < 20, [NSString stringWithFormat:@"%@ in %@, %.0f between", NSStringFromRect(stands), NSStringFromRect(whole), between]);
  NSTextField *status = [form valueForKey:@"_texts"][@"status"];
  status.stringValue = @"404";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:status];
  MVLook(window, @"rules-edit");
  [sent removeAllObjects];
  [window pokeClick:@"networkRuleSave"];
  MVPump(0.1);
  NSMutableDictionary *changed = [first[@"fields"] mutableCopy];
  changed[@"status"] = @"404";
  NSDictionary *saved = @{@"op": @"control", @"name": @"networkRuleSave", @"id": @"aa1111", @"fields": changed};
  MVCheck(@"rules: changed in its fields, the rule is sent as fields, by its name, and never the whole list", [sent.lastObject isEqual:saved] && !rules.editing, [sent.lastObject description]);
  [pane show:holding(@[first, second], @{})];
  MVCheck(@"rules: a change of this window's own is not said to be another's", !rules.moved, nil);
  [window pokeClick:@"networkRuleNew"];
  MVPump(0.1);
  MVCheck(@"rules: a new one opens empty, to be added", rules.editing && !form.fields.count && [save.title isEqual:MVWord(@"Add")] && control(@"networkRuleRemove").isHiddenOrHasHiddenAncestor, form.fields.description);
  form.line = @"a.test/z delayMs=300";
  [sent removeAllObjects];
  [window pokeClick:@"networkRuleSave"];
  MVPump(0.1);
  NSDictionary *added = @{@"op": @"control", @"name": @"networkRuleSave", @"rule": @"a.test/z delayMs=300"};
  MVCheck(@"rules: its line typed is sent as one new rule", [sent.lastObject isEqual:added], [sent.lastObject description]);
  [pane show:holding(@[first, second], @{})];
  [window pokeClick:@"networkRule.1"];
  MVPump(0.1);
  [window pokeClick:@"networkRuleRemove"];
  MVPump(0.1);
  NSDictionary *removed = @{@"op": @"control", @"name": @"networkRuleRemove", @"id": @"bb2222"};
  MVCheck(@"rules: and one is removed by its name, the rest left as they are", [sent.lastObject isEqual:removed], [sent.lastObject description]);
  // as a list takes the keyboard: the arrow keys choose and open, Delete takes out the one open, Esc closes it
  [pane show:holding(@[first, second], @{})];
  [window pokeClick:@"networkRule.0"];
  MVPump(0.1);
  [pane.home makeFirstResponder:table];
  keyed(pane.home, NSDownArrowFunctionKey, kVK_DownArrow);
  BOOL down = rules.editing && table.selectedRow == 1 && [form.fields[@"fail"] isEqual:@"offline"];
  [sent removeAllObjects];
  keyed(pane.home, NSDeleteCharacter, kVK_Delete);
  BOOL deleted = [sent.lastObject isEqual:removed] && !rules.editing;
  [window pokeClick:@"networkRule.0"];
  MVPump(0.1);
  [pane.home makeFirstResponder:table];
  keyed(pane.home, 0x1B, kVK_Escape);
  MVCheck(@"rules: the arrow keys choose a rule and open it, Delete takes out the one open, and Esc closes it", down && deleted && !rules.editing && table.selectedRow < 0, [NSString stringWithFormat:@"down %d, deleted %d, open %d, chosen %ld, %@", down, deleted, rules.editing, (long)table.selectedRow, sent.lastObject]);
  // an agent's rule comes in at the top while one is open and typed in
  NSDictionary *agents = rule(@"\"a.test/z\" fail=timeout", @"cc3333", 0, NO, @{@"host": @"a.test", @"path": @"/z", @"fail": @"timeout"});
  [pane show:holding(@[first, second], @{})];
  [window pokeClick:@"networkRule.0"];
  MVPump(0.1);
  status.stringValue = @"429";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:status];
  [pane show:holding(@[agents, first, second], @{@"elsewhere": @YES})];
  MVCheck(@"rules: one an agent adds while another is open is listed, and the open one keeps what was typed and follows its name to its new place", rules.count == 3 && rules.editing && !rules.moved && table.selectedRow == 1 && [form.fields[@"status"] isEqual:@"429"] && [pane.answer.said isEqual:MVWord(@"The rules or the speed were changed elsewhere")], form.fields.description);
  [sent removeAllObjects];
  [window pokeClick:@"networkRuleSave"];
  MVPump(0.1);
  // what was saved before, as typed now: `saved` holds these fields
  changed[@"status"] = @"429";
  MVCheck(@"rules: and is saved by its name, wherever the list moved it, and nothing of the agent's is sent", sent.count == 1 && [sent.lastObject isEqual:saved], sent.description);
  NSSwitch *third = [[table viewAtColumn:0 row:2 makeIfNecessary:YES] valueForKey:@"on"];
  third.state = NSControlStateValueOn;
  [third sendAction:third.action to:third.target];
  MVCheck(@"rules: a switch is of the rule in its row now, by its name", [sent.lastObject isEqual:switched], [sent.lastObject description]);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"That rule was changed elsewhere"}];
  MVCheck(@"rules: a change the parent found no rule for is said in the window's words", [pane.answer.said isEqual:MVWord(@"That rule was changed elsewhere")], pane.answer.said);
  [pane show:holding(@[first, second], @{})];
  [window pokeClick:@"networkRule.0"];
  MVPump(0.1);
  status.stringValue = @"418";
  [NSNotificationCenter.defaultCenter postNotificationName:NSControlTextDidChangeNotification object:status];
  [pane show:holding(@[second], @{@"elsewhere": @YES})];
  MVLook(window, @"rules-moved");
  MVCheck(@"rules: the rule open taken out elsewhere is said to be, and what was typed is kept to add again", rules.moved && rules.editing && [form.fields[@"status"] isEqual:@"418"] && [save.title isEqual:MVWord(@"Add")] && [pane.answer.said isEqual:MVWord(@"The rules or the speed were changed elsewhere")], pane.answer.said);
  [window pokeClick:@"networkRuleCancel"];
  MVPump(0.1);
  NSButton *strict = [rules valueForKey:@"_strict"], *unmatched = [rules valueForKey:@"_unmatched"];
  [pane show:holding(@[first, second], @{@"strict": @YES,
                                         @"unmatched": @"fail"})];
  MVCheck(@"rules: what the capture holds beside them stands as an agent set it", strict.state == NSControlStateValueOn && unmatched.state == NSControlStateValueOn && !rules.editing, nil);
  unmatched.state = NSControlStateValueOff;
  [unmatched sendAction:unmatched.action to:unmatched.target];
  NSDictionary *passes = @{@"op": @"control", @"name": @"networkKeep", @"unmatched": @"pass"};
  MVCheck(@"rules: and each is set by its own switch, by the op's word", [sent.lastObject isEqual:passes], [sent.lastObject description]);
  MVTestTurkish(YES);
  [pane show:holding(@[second], @{})];
  MVCheck(@"rules: a sentence is Turkish in a Turkish window, the rule's own words as they are", [rules.says.firstObject isEqual:@"a.test/y → Çevrimdışı, Kapalı · 0 istek aldı"], rules.says.firstObject);
  MVTestTurkish(NO);
  [pane show:holding(@[first, second], @{})];
  checkClickAnywhere(pane);
  checkDoes(window, pane, sent);
  checkScenarios(window, pane, sent);
  [pane show:holding(@[first, second], @{})];
}
