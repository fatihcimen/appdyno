// The rules of the Network window, which stand in the card's place beside the list of requests: what the capture
// answers, changes, fails, sends elsewhere or pauses of the app's requests. The list of them, and the form one is
// written in.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The way a rule fails a request, by the op's word for it, as a person reads it.
NSString *MVNetworkFailWord(NSString *fail);

/// The rules, each a sentence with its switch and how many requests it took; one clicked, or a new one, opens in its
/// form in their place. Every change is of that one rule, by the name the parent told it by, so that a rule an agent
/// set meanwhile stays as it is, and one that went from under a person is said to have.
@interface MVNetworkRules : NSView
/// Where a change goes: one rule saved, removed or switched, by its name; and the form asked which requests it takes.
@property(nonatomic, copy, nullable) void (^onSend)(NSDictionary *message);
/// A person closed them, or saved a rule made of a request: the request's card comes back.
@property(nonatomic, copy, nullable) void (^onClose)(void);
/// A form a person had left stands open again, as they took its closing back: the window shows it.
@property(nonatomic, copy, nullable) void (^onBack)(void);
/// The requests listed that the rule open would take, by their keys; none while none is open. And Show, which brings the
/// next of them into sight.
@property(nonatomic, copy, nullable) void (^onTakes)(NSSet<NSString *> *_Nullable keys);
@property(nonatomic, copy, nullable) void (^onShow)(void);
/// The parent's rules, each with its line and its form, what it took, who made it, and whether it is off or hidden.
- (void)show:(NSArray<NSDictionary *> *)rules;
/// A new rule in its form, filled as the parent told it: made of a request's answer, or of one value of it. `worked` is
/// the request like it whose answer it may take instead, where that one failed.
- (void)fill:(NSDictionary *)told;
/// The other of the two answers, where the form that is open asked for it: it takes that, and stays open.
- (BOOL)takesAnswer:(NSDictionary *)told;
/// Which requests the form's rule would take, as the parent tells it; and its answer to the Save of that turn.
- (void)showTrying:(NSDictionary *)trying;
- (void)answered:(BOOL)ok turn:(NSInteger)turn;
/// The requests listed, by their keys, and the capture's hosts.
- (void)list:(NSArray<NSString *> *)keys hosts:(NSArray<NSString *> *)hosts;
/// Why no rule can be set now, in English; none where a capture that takes them runs.
@property(nonatomic, copy, nullable) NSString *off;
/// What the capture holds beside its rules: whether a failed request fails an action, and one no rule takes fails.
- (void)showStrict:(BOOL)strict unmatched:(BOOL)fails;
/// The project's scenarios, its `appdyno-network/*.rules` by name, and the one whose rules hold, to choose from.
- (void)showScenarios:(NSArray<NSString *> *)names chosen:(nullable NSString *)chosen;
/// The form closed, where one is open, and `then` done; what a person had changed in it the window offers back.
- (void)leave:(void(NS_NOESCAPE ^)(void))then;
/// The first of it takes the keyboard.
- (void)focus;
@property(nonatomic, readonly) NSArray<NSString *> *scenarios;
@property(nonatomic, readonly) NSUInteger count;
/// What each rule's row says, whole.
@property(nonatomic, readonly) NSArray<NSString *> *says;
/// A rule is open in its form; it went from the list by another's doing, and the form says so; it was made of a
/// request; a person changed something in it; and what its fields hold, in the words of the wire.
@property(nonatomic, readonly) BOOL editing, moved, fromRequest, changed;
@property(nonatomic, readonly, nullable) NSDictionary *form;
@end

NS_ASSUME_NONNULL_END
