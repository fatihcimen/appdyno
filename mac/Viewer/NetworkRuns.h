// A request of the Network window sent again several times from this Mac: how often and how many at once, asked in a
// popover, and in it, as they come, how each ended, how long it took and whether its answer was the first's.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

NS_SWIFT_UI_ACTOR
@interface MVNetworkRuns : NSObject
/// What the parent is to do, as a control; and one of the repeats chosen, by its request's key.
@property(nonatomic, copy, nullable) void (^onSend)(NSDictionary *control);
@property(nonatomic, copy, nullable) void (^onChoose)(NSString *key);
/// Asked for a request, at a view; where one is being repeated, how that one goes.
- (void)openOn:(NSDictionary *)entry at:(NSView *)view;
/// What the parent told of the repeats, as each comes.
- (void)show:(NSDictionary *)runs;
@end

NS_ASSUME_NONNULL_END
