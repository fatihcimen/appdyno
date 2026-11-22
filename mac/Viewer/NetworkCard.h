// What a request's card in the Network pane is made of beside its text: how its time was spent, row by row.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// How a request's time was spent, a row for each phase the session measured: each where it began and as long as it
/// took, on one scale, the wait for the server in the accent. A handshake measured within its connection stands at the
/// end of it, as it happened. One that came from the cache says so in a line of its own.
@interface MVWaterfall : NSView
/// The session's `timings` as the parent gives them; nil, or none: nothing to show, and the view says so by `shown`.
- (void)showTimings:(nullable NSDictionary *)timings;
/// Whether it has a phase or a word to show; and every phase in a line, as a person and a screen reader read it.
@property(nonatomic, readonly) BOOL shown;
@property(nonatomic, readonly) NSString *said;
/// Where each phase's bar begins and how long it is, as parts of the whole, in the order shown: for its check.
@property(nonatomic, readonly) NSArray<NSArray<NSNumber *> *> *spans;
@end

NS_ASSUME_NONNULL_END
