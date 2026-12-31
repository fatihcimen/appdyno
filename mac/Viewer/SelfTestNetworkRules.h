// What the self tests of the Network window's rules share: a rule as the parent tells one, a field typed in, and the
// parent's answers to what the form asks.
#import "SelfTest.h"

NS_ASSUME_NONNULL_BEGIN

/// A rule as the parent lists it: its line, its name, how many it took, its form, and what else is told of it.
NSDictionary *MVRuleTold(NSString *line, NSString *name, NSInteger hits, NSDictionary *form, NSDictionary *_Nullable more);
/// The rule of that row opened by the keyboard, as Return opens the one chosen.
void MVRuleOpen(MVNetworkPane *pane, NSInteger row);
/// The field of that name in the form holds `words`, as a person typed them; and the choice of that name made.
void MVRuleType(MVNetworkPane *pane, NSString *field, NSString *words);
void MVRuleChoose(MVNetworkPane *pane, NSString *choice, NSString *title);
/// The parent's answer to the form as it was last asked of, once the window asks: whether it asked.
BOOL MVRuleTried(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, NSDictionary *said);
/// Save pressed on a form that is no rule yet: the name of the field that has the keyboard then, or `sent`, or `dim`.
NSString *MVRuleHeldAt(MVNetworkPane *pane);
/// Whatever is open in the form closed, what was typed in it dropped.
void MVRuleDrop(MVNetworkPane *pane);
/// The parent set what was sent, or refused it.
void MVRuleAnswered(MVNetworkPane *pane, NSArray<NSDictionary *> *sent, BOOL ok);
/// What was sent last under that name.
NSDictionary *_Nullable MVRuleSent(NSArray<NSDictionary *> *sent, NSString *name);
/// Every rule there can be, opened in its form and read back, from the parent's own list of them; and the fields of
/// what a rule does.
void MVCheckNetworkRuleForms(NSString *_Nullable fixtures);
/// SelfTestNetworkProblems.m's: which requests are problems, by the cases the parent's own test reads too, and the rows,
/// the counts and the search that go by them.
void MVCheckNetworkProblems(NSString *_Nullable fixtures);
/// Which requests the open rule takes, marked in the list and counted; and a rule made of a request, from a capture
/// that runs, one that stopped and a HAR.
void MVCheckNetworkRuleTakes(void);
/// SelfTestNetworkRoom.m's: the pane in a window of its own, and what it sends its parent from then on but its watch.
NSMutableArray<NSDictionary *> *MVNetworkOpened(MVNetworkPane *pane);
/// SelfTestNetworkStopped.m's: what stands of a person's rules and speed once a capture stopped, and what says it.
void MVCheckNetworkStopped(void);
/// SelfTestNetworkRuleDelete.m's: a rule asked about before it goes.
void MVCheckNetworkRuleDeletes(void);
/// SelfTestNetworkRuleLike.m's: a rule made of a problem that answers as the one that worked did.
void MVCheckNetworkRuleLike(void);
/// SelfTestNetworkRuleEffect.m's: what the open rule will do, said in a line over its buttons.
void MVCheckNetworkRuleEffect(void);

NS_ASSUME_NONNULL_END
