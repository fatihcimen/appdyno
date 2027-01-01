// The columns a person adds to the Network window's list: what a header says, or a JSON body at a path. The parent reads
// them, as the list holds no headers and bodies, and tells each as the request's card shows it with nothing revealed.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

/// How many a list has of them.
extern const NSUInteger MVNetworkOwnMost;
/// A column's key for a field, `header:X-Trace` or `json:$.error.code`; the field of such a key, none of any other
/// column's; and its name over the list, a path's without the `$.` that begins each.
NSString *MVNetworkOwnKey(NSDictionary<NSString *, NSString *> *field);
NSDictionary<NSString *, NSString *> *_Nullable MVNetworkOwnField(NSString *key);
NSString *MVNetworkOwnName(NSString *key);

/// What the requests listed have in those columns, as the parent was asked for it: of each once, and only of one that
/// ended, as what it holds stands then.
@interface MVNetworkOwnCells : NSObject
/// Their keys, as the list has them.
@property(nonatomic, copy) NSArray<NSString *> *columns;
/// Asks the parent: some requests at a time, the latest first, and the next once those are told.
@property(nonatomic, copy, nullable) void (^onAsk)(NSArray<NSDictionary *> *columns, NSArray<NSNumber *> *ids);
- (void)need:(NSArray<MVRow *> *)rows;
- (void)take:(NSDictionary *)told;
- (nullable NSString *)said:(MVRow *)row in:(NSString *)key;
@end

/// The list's own part of it.
@interface MVNetworkTable ()
@property(nonatomic, readonly) MVNetworkOwnCells *own;
@end
@interface MVNetworkTable (Own)
/// A column added, or shown again where it is there. NO where the list has as many as it takes.
- (BOOL)addColumn:(NSString *)key;
- (void)ownColumns:(NSArray<NSString *> *)keys;
- (void)showCells:(NSDictionary *)told;
@end

/// The form that asks for one, in a popover: a header by its name, or a path in a JSON body.
NS_SWIFT_UI_ACTOR
@interface MVNetworkColumnForm : NSObject
- (void)openAt:(NSView *)view then:(void (^)(NSString *key))then;
@end

NS_ASSUME_NONNULL_END
