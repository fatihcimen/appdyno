// A rule of the Network window deleted, by its row's key and by its form's button: each asks first, in one sheet that
// says what is lost, and nothing goes by Return or by Escape.
#import "NetworkPane.h"
#import "SelfTestHub.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestNetworkRules.h"
#import "WindowParts.h"
#import "Words.h"

/// The words of a sheet, as a person reads them.
static NSString *saidIn(NSView *view) {
  NSString *own = [view isKindOfClass:NSTextField.class] ? ((NSTextField *)view).stringValue : @"";
  for (NSView *part in view.subviews) own = [NSString stringWithFormat:@"%@ %@", own, saidIn(part)];
  return own;
}

/// A rule goes once a person says so, from its row and from its form, by a sheet that says what is lost.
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
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    key();
    MVCheckAlertKeys(turkish.boolValue ? @"Delete a rule, in Turkish," : @"Delete a rule, in English,", pane.home, @"networkRuleRemoveGo", NO);
  }
  MVTestTurkish(NO);
  BOOL none = !gone();
  key();
  NSWindow *asks = pane.home.attachedSheet;
  NSString *said = saidIn(asks.contentView);
  // another put over it while it is asked: what goes is the rule the question names
  list(@[two, one]);
  key();
  BOOL yes = MVRuleDelete(pane), byName = gone() == 1 && [MVRuleSent(sent, @"networkRuleRemove")[@"id"] isEqual:@"aa1111"];
  MVCheck(@"rule form: Delete on a row asks, names the rule, and takes out that one, wherever the list moved it", none && [said containsString:@"/x"] && yes && byName && !pane.home.attachedSheet, [NSString stringWithFormat:@"%d %d %d: %@", none, yes, byName, said]);
  [sent removeAllObjects];
  MVRuleOpen(pane, 1);
  MVRuleType(pane, @"networkRuleStatus", @"418");
  NSButton *remove = MVFindControl(pane.rules, @"networkRuleRemove"), *twice = MVFindControl(pane.rules, @"networkRuleDuplicate"), *cancel = MVFindControl(pane.rules, @"networkRuleCancel");
  [pane.home layoutIfNeeded];
  double apart = NSMinX(twice.frame) - NSMaxX(remove.frame), beside = NSMinX(cancel.frame) - NSMaxX(twice.frame);
  MVCheck(@"rule form: Delete, which asks, stands at the form's one side, and Duplicate with the others at its other", [remove.title isEqual:MVWord(@"Delete…")] && [remove.title hasSuffix:@"…"] && apart > 3 * beside && beside > 0, [NSString stringWithFormat:@"%@: %.0f from Duplicate, which is %.0f from Cancel", remove.title, apart, beside]);
  [remove performClick:nil];
  said = saidIn(pane.home.attachedSheet.contentView);
  [MVFindControl(pane.home.attachedSheet.contentView, @"networkRuleRemoveCancel") performClick:nil];
  MVPump(0.2);
  BOOL kept = pane.rules.editing && [pane.rules.form[@"status"] isEqual:@"418"] && !gone();
  [remove performClick:nil];
  yes = MVRuleDelete(pane);
  MVCheck(@"rule form: Delete in a form a person changed asks once, for the rule and the changes both, and left it stands as typed", [said containsString:MVWord(@"What you changed in it will be lost too.")] && kept && yes && gone() == 1 && !pane.rules.editing && !pane.home.attachedSheet, [NSString stringWithFormat:@"kept %d, asked %d, gone %lu: %@", kept, yes, (unsigned long)gone(), said]);
  [pane closeRules];
  [pane leaveHome];
}
