// When the requests of a capture came, as one low line of bars over the Network window's list: how many in each stretch
// of time, those that went wrong in red at the foot of each. A stretch drawn on it narrows the list to that time.
#import "NetworkScope.h"

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkSpread : NSView
- (instancetype)initWithFilter:(MVFilterField *)filter;
/// What the parent counted: `from`, the `step` of each stretch in ms, and how many came in `all` and went wrong in `bad`.
/// YES where the time the list was narrowed to is none of this capture's, and is asked no more.
- (BOOL)take:(nullable NSDictionary *)spread;
/// It may stand, as the scope bar does: it does over a list of some length, where a person did not put it away.
- (void)stand:(BOOL)stands;
/// Put away by a person, which is kept; and whether there is anything to put away or to bring back.
@property(nonatomic) BOOL away;
@property(nonatomic, readonly) BOOL has;
/// A stretch by its place, as wide as its part of the line.
- (NSRect)stretch:(NSUInteger)at;
@end

/// A time the list is narrowed to, as its chip says it.
NSString *MVNetworkRangeSays(NSDictionary<NSString *, NSNumber *> *range);

NS_ASSUME_NONNULL_END
