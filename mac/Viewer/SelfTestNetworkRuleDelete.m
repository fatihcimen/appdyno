// A rule of the Network window deleted, by its row's key and by its form's button: it goes at once, by its name, and is
// said with Undo once the parent has taken it out, by which the parent puts it back.
#import "NetworkPane.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestNetworkRules.h"
#import "Toast.h"
#import "WindowParts.h"
#import "Words.h"

/// A rule goes at the press, from its row and from its form, and what is said of it takes it back.
void MVCheckNetworkRuleDeletes(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1240, 760)];
  NSDictionary *one = MVRuleTold(@"\"a.test/x\" status=503", @"aa1111", 2, @{@"host": @"a.test", @"path": @"/x", @"does": @"answer", @"status": @"503"}, nil), *two = MVRuleTold(@"\"a.test/y\" fail=offline", @"bb2222", 0, @{@"host": @"a.test", @"path": @"/y", @"does": @"fail", @"fail": @"offline"}, nil);
  void (^list)(NSArray *) = ^(NSArray *rules) {
    NSMutableDictionary *m = [MVNetworkProbing(@[MVNetworkRequest(3, @"GET", @"https://a.test/x", 503, 3)]) mutableCopy];
    m[@"rules"] = rules;
    [pane show:m];
  };
  list(@[one, two]);
  [pane openRules];
  NSTableView *table = [pane.rules valueForKey:@"_table"];
  void (^key)(void) = ^{
    [table selectRowIndexes:[NSIndexSet indexSetWithIndex:0] byExtendingSelection:NO];
    [table keyDown:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:table.window.windowNumber context:nil characters:@"\x7f" charactersIgnoringModifiers:@"\x7f" isARepeat:NO keyCode:51]];
  };
  NSUInteger (^gone)(void) = ^{
    return [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'networkRuleRemove'"]].count;
  };
  key();
  BOOL byRow = gone() == 1 && [MVRuleSent(sent, @"networkRuleRemove")[@"id"] isEqual:@"aa1111"] && !pane.home.attachedSheet;
  list(@[two]);
  NSDictionary *deleted = @{@"op": @"answer",
                            @"name": @"network",
                            @"ok": @YES,
                            @"text": @"Rule deleted",
                            @"undo": @41,
                            @"undoes": @"networkRuleRemove"};
  [pane show:deleted];
  MVToastView *toast = MVToastOf(pane.home);
  NSString *said = toast.words, *foot = [[pane valueForKey:@"_answer"] said];
  [pane.home layoutIfNeeded];
  NSRect at = [toast convertRect:toast.bounds toView:nil], rules = [pane.rules convertRect:pane.rules.bounds toView:nil];
  MVCheck(@"rule form: what is said of a rule deleted stands at the foot of the rules, and not over the list beside them", NSContainsRect(rules, at) && fabs(NSMinY(at) - NSMinY(rules) - 12) < 1, [NSString stringWithFormat:@"%@ in %@", NSStringFromRect(at), NSStringFromRect(rules)]);
  [toast.action performClick:nil];
  NSDictionary *back = @{@"op": @"control",
                         @"name": @"undo",
                         @"id": @41};
  MVCheck(@"rule form: Delete on a row takes that rule out at once, and what is said of it has Undo, which asks the parent for it back", byRow && [said isEqual:MVWord(@"Rule deleted")] && !foot.length && [sent.lastObject isEqual:back] && toast.gone, [NSString stringWithFormat:@"%d, “%@”, foot “%@”, %@", byRow, said, foot, sent.lastObject]);
  // a form opened while it stands has its buttons free, and one closed gives the foot back
  [pane show:deleted];
  toast = MVToastOf(pane.home);
  MVRuleOpen(pane, 0);
  NSButton *save = MVFindControl(pane.rules, @"networkRuleSave");
  BOOL free = MVPumpUntil(2, ^BOOL {
    [pane.home layoutIfNeeded];
    return NSMinY([toast convertRect:toast.bounds toView:nil]) >= NSMaxY([save convertRect:save.bounds toView:nil]);
  });
  MVCheck(@"rule form: a rule opened while a toast stands at the rules' foot has its buttons free of it", !toast.gone && free, NSStringFromRect([toast convertRect:toast.bounds toView:nil]));
  MVRuleDrop(pane);
  // and by ⌘Z, for as long as the window stands, once: the toast gone by its own time
  [pane show:deleted];
  [MVToastOf(pane.home) leave];
  [sent removeAllObjects];
  NSUndoManager *undoes = pane.home.undoManager;
  BOOL offered = undoes.canUndo && [undoes.undoActionName isEqual:MVWord(@"Delete Rule")];
  [undoes undo];
  BOOL once = [sent isEqual:@[back]] && !undoes.canRedo;
  MVCheck(@"rule form: Undo in the Edit menu, by its name, brings it back once the words have gone", offered && once, [NSString stringWithFormat:@"%@ %d %d: %@", undoes.undoActionName, offered, once, sent]);
  list(@[two, one]);
  [sent removeAllObjects];
  MVRuleOpen(pane, 1);
  MVRuleType(pane, @"networkRuleStatus", @"418");
  NSButton *remove = MVFindControl(pane.rules, @"networkRuleRemove"), *twice = MVFindControl(pane.rules, @"networkRuleDuplicate"), *cancel = MVFindControl(pane.rules, @"networkRuleCancel");
  [pane.home layoutIfNeeded];
  double apart = NSMinX(twice.frame) - NSMaxX(remove.frame), beside = NSMinX(cancel.frame) - NSMaxX(twice.frame);
  MVCheck(@"rule form: Delete stands at the form's one side, and Duplicate with the others at its other", [remove.title isEqual:MVWord(@"Delete")] && apart > 3 * beside && beside > 0, [NSString stringWithFormat:@"%@: %.0f from Duplicate, which is %.0f from Cancel", remove.title, apart, beside]);
  [remove performClick:nil];
  MVCheck(@"rule form: Delete in a form takes its rule out at the click, and the form closes with it", gone() == 1 && !pane.rules.editing && !pane.home.attachedSheet && !MVToastOf(pane.home), [NSString stringWithFormat:@"gone %lu, open %d", (unsigned long)gone(), pane.rules.editing]);
  [pane closeRules];
  [pane leaveHome];
}
