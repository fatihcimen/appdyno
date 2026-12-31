// A rule made of a request that failed: its Then offers the answer of the last one like it that worked, beside its own.
// Each stands as a person left it, whichever they turn to, and what they typed elsewhere in the form is theirs.
#import "NetworkPane.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestNetworkRules.h"
#import "Toast.h"
#import "Words.h"

static NSString *const kLike = @"Answer Like #32";

static NSDictionary *answers(NSString *status, NSString *body) {
  return @{@"method": @"GET",
           @"host": @"a.test",
           @"path": @"/v1/cart",
           @"does": @"answer",
           @"status": status,
           @"body": body};
}

/// A request as the parent lists one, with the endpoint it is grouped by.
static NSDictionary *made(NSInteger number, NSString *path, NSInteger status) {
  NSMutableDictionary *entry = [MVNetworkRequest(number, @"GET", [@"https://a.test" stringByAppendingString:path], status, 3) mutableCopy];
  entry[@"endpoint"] = [@"GET a.test" stringByAppendingString:path];
  return entry;
}

/// The parent's form of #34, or of it with the answer of #32: as a deed on the request asked for it, or an open form by
/// the turn of its ask.
static void tellAt(MVNetworkPane *pane, BOOL like, NSNumber *_Nullable turn) {
  NSMutableDictionary *of = [@{@"id": @34} mutableCopy];
  if (like) of[@"like"] = @32;
  of[@"turn"] = turn;
  [pane show:@{@"op": @"network", @"form": like ? answers(@"200", @"good") : answers(@"500", @"bad"), @"of": of}];
}

static void tell(MVNetworkPane *pane, BOOL like) { tellAt(pane, like, nil); }

static NSPopUpButton *does(MVNetworkPane *pane) { return (NSPopUpButton *)MVFindControl(pane.rules, @"networkRuleDoes"); }

/// The choice made, and what the open form then answers: its status and its body.
static NSString *stands(MVNetworkPane *pane) {
  NSDictionary *form = pane.rules.form;
  return [NSString stringWithFormat:@"%@: %@ %@", does(pane).titleOfSelectedItem, form[@"status"], form[@"body"]];
}

static NSArray<NSDictionary *> *asks(NSArray<NSDictionary *> *sent) {
  return [sent filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == 'networkMockFrom'"]];
}

/// What the form asked for last is of #34, with the answer of #32 where `like`, and is answered.
static BOOL answered(MVNetworkPane *pane, NSArray<NSDictionary *> *sent, BOOL like) {
  NSMutableDictionary *ask = [asks(sent).lastObject mutableCopy];
  NSNumber *turn = ask[@"turn"];
  [ask removeObjectForKey:@"turn"];
  NSMutableDictionary *want = [@{@"op": @"control",
                                 @"name": @"networkMockFrom",
                                 @"id": @34} mutableCopy];
  if (like) want[@"like"] = @32;
  tellAt(pane, like, turn ?: @-1);
  return turn && [ask isEqual:want];
}

static void choose(MVNetworkPane *pane, BOOL like) { MVRuleChoose(pane, @"networkRuleDoes", like ? kLike : @"Answer"); }

/// Offered where one like it worked before, and to no other rule.
static void checkOffered(MVNetworkPane *pane) {
  tell(pane, NO);
  NSArray<NSString *> *offered = does(pane).itemTitles;
  NSString *own = stands(pane);
  MVRuleDrop(pane);
  NSMutableArray<NSString *> *others = [NSMutableArray array];
  // one that worked, one that failed with none like it, and one made of nothing
  for (NSNumber *key in @[@32, @35]) {
    [pane show:@{@"op": @"network",
                 @"form": answers(@"200", @"x"),
                 @"of": @{@"id": key}}];
    [others addObject:does(pane).itemTitles[1]];
    MVRuleDrop(pane);
  }
  if (pane.rules.hidden) [pane openRules];
  [MVFindControl(pane.rules, @"networkRuleNew") performClick:nil];
  [others addObject:does(pane).itemTitles[1]];
  MVRuleDrop(pane);
  BOOL none = ![[others componentsJoinedByString:@" "] containsString:@"#"];
  MVCheck(@"rule like: a rule of a request that failed can answer as the last one like it that worked, right under Answer, and no other rule offers it", [offered[0] isEqual:@"Answer"] && [offered[1] isEqual:kLike] && [own isEqual:@"Answer: 500 bad"] && none, [NSString stringWithFormat:@"%@ | %@ | %@", offered, own, others]);
}

/// Turned to and back: each answer as it was left, the path as it was typed, and each asked for once.
static void checkTurned(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  tell(pane, NO);
  [sent removeAllObjects];
  MVRuleType(pane, @"networkRulePath", @"/v2/cart");
  MVRuleType(pane, @"networkRuleStatus", @"503");
  NSButton *save = MVFindControl(pane.rules, @"networkRuleSave");
  choose(pane, YES);
  BOOL waits = !save.enabled && answered(pane, sent, YES);
  NSString *like = stands(pane), *path = pane.rules.form[@"path"];
  BOOL ready = save.enabled;
  MVRuleType(pane, @"networkRuleStatus", @"201");
  choose(pane, NO);
  NSString *own = stands(pane);
  choose(pane, YES);
  NSString *again = stands(pane);
  MVCheck(@"rule like: Save waits for the answer asked for, which takes the answer's fields alone", waits && ready && [like isEqual:@"Answer Like #32: 200 good"] && [path isEqual:@"/v2/cart"], [NSString stringWithFormat:@"%d %d %@ %@", waits, ready, like, path]);
  MVCheck(@"rule like: each of the two answers stands as it was left, and is asked for once", [own isEqual:@"Answer: 503 bad"] && [again isEqual:@"Answer Like #32: 201 good"] && asks(sent).count == 1, [NSString stringWithFormat:@"%@ | %@ | %@", own, again, asks(sent)]);
  // closed with it chosen, and opened again by its Undo
  [pane.rules leave:^{}];
  [MVToastOf(pane.home).action performClick:nil];
  NSString *back = stands(pane);
  MVCheck(@"rule like: closed and undone, the form stands as it was chosen", pane.rules.editing && [back isEqual:again], back);
  MVRuleDrop(pane);
}

/// An answer that comes late: after a person turned back, and after they closed the form.
static void checkLate(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  tell(pane, NO);
  [sent removeAllObjects];
  choose(pane, YES);
  choose(pane, NO);
  answered(pane, sent, YES);
  NSString *own = stands(pane);
  choose(pane, YES);
  NSString *like = stands(pane);
  MVCheck(@"rule like: an answer that comes after a person turned back changes nothing they see, and is there for the next time", [own isEqual:@"Answer: 500 bad"] && [like isEqual:@"Answer Like #32: 200 good"] && asks(sent).count == 1, [NSString stringWithFormat:@"%@ | %@ | %@", own, like, asks(sent)]);
  MVRuleDrop(pane);
  tell(pane, NO);
  choose(pane, YES);
  MVRuleDrop(pane);
  BOOL asked = answered(pane, sent, YES), none = !pane.rules.editing;
  // and one asked for by a deed on the request opens its form, whatever was asked before
  tell(pane, YES);
  MVCheck(@"rule like: an answer that comes after the form was closed opens none, and the next deed opens its own", asked && none && pane.rules.editing && [stands(pane) isEqual:@"Answer Like #32: 200 good"], stands(pane));
  MVRuleDrop(pane);
  // the parent may refuse, as of a capture cleared since: the form is of use still, by its own answer
  tell(pane, NO);
  choose(pane, YES);
  [pane show:@{@"op": @"answer",
               @"name": @"network",
               @"ok": @NO,
               @"text": @"No such request"}];
  BOOL held = !MVFindControl(pane.rules, @"networkRuleSave").enabled;
  choose(pane, NO);
  NSString *kept = stands(pane);
  MVCheck(@"rule like: one that never comes cannot be saved as it, and the request's own answer can", held && [kept isEqual:@"Answer: 500 bad"] && MVFindControl(pane.rules, @"networkRuleSave").enabled, kept);
  MVRuleDrop(pane);
}

/// From the comparison: the same form with that answer chosen, and the request's own a choice away.
static void checkCompared(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent) {
  tell(pane, YES);
  NSString *like = stands(pane);
  [sent removeAllObjects];
  choose(pane, NO);
  BOOL asked = answered(pane, sent, NO);
  NSString *own = stands(pane);
  MVRuleChoose(pane, @"networkRuleDoes", @"Fail");
  NSString *does = pane.rules.form[@"does"];
  MVCheck(@"rule like: opened from the comparison it stands on that answer, with the request's own beside it, and what else a rule does under both", [like isEqual:@"Answer Like #32: 200 good"] && asked && [own isEqual:@"Answer: 500 bad"] && [does isEqual:@"fail"], [NSString stringWithFormat:@"%@ | %@ | %@ | %@", like, asks(sent), own, does]);
  MVRuleDrop(pane);
}

void MVCheckNetworkRuleLike(void) {
  MVNetworkPane *pane = [MVNetworkPane new];
  NSMutableArray<NSDictionary *> *sent = [NSMutableArray array];
  pane.onSend = ^(NSDictionary *message) {
    [sent addObject:message];
  };
  [pane openWindow:YES];
  [pane.home setContentSize:NSMakeSize(1240, 760)];
  [pane show:MVNetworkProbing(@[made(31, @"/v1/cart", 200), made(32, @"/v1/cart", 200), made(33, @"/v1/cart", 401), made(34, @"/v1/cart", 500), made(35, @"/v1/other", 500)])];
  checkOffered(pane);
  checkTurned(pane, sent);
  checkLate(pane, sent);
  checkCompared(pane, sent);
  [pane leaveHome];
}
