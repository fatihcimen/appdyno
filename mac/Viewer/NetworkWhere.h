// The conditions of the Network window's list: what a person asks of a request field by field, in a row under the scope
// bar while there is any, each written in a form of its own; and those kept under a name, for the next capture too. The
// parent judges each request of the whole capture by them, and the list follows its answer.
#import "NetworkScope.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkWhereBar : NSView
- (instancetype)initWithFilter:(MVFilterField *)filter;
/// What its form points at while the row itself does not stand; why nothing can be asked now, in English, nil where it
/// can; and one was kept under a name, or is no more.
@property(nonatomic, copy, nullable) NSView *_Nullable (^onAsk)(void);
@property(nonatomic, copy, nullable) NSString *_Nullable (^whyOff)(void);
@property(nonatomic, copy, nullable) void (^onKept)(void);
/// The chip of the time the list is narrowed to was pressed.
@property(nonatomic, copy, nullable) void (^onRange)(void);
/// It may stand, as the scope bar does: it does where there is a condition.
- (void)stand:(BOOL)stands;
/// Its parts as the filter has the conditions now.
- (void)tell;
/// Add Condition… at the end of a menu, of a kind where the menu is of one, and those kept under it.
- (void)joinMenu:(NSMenu *)menu field:(nullable NSString *)field NS_SWIFT_NAME(join(_:field:));
/// Those kept, in a menu of their own.
- (void)fillKept:(NSMenu *)menu NS_SWIFT_NAME(fillKept(_:));
@property(nonatomic, readonly) BOOL keepsAny;
/// The form of a new condition, on a field where one is named; and one added whole.
- (void)writeFor:(nullable NSString *)field;
- (void)take:(NSDictionary<NSString *, NSString *> *)condition;
/// Each condition as its chip says it, whole.
@property(nonatomic, readonly) NSArray<NSString *> *said;
@end

NS_ASSUME_NONNULL_END
