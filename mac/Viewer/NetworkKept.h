// The line over the list of the Network window while no capture runs: that one stopped, and who stopped it where it was
// not this window; and what the window keeps for the next one, with the way to take it off.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkKept : NSView
/// The control that takes off what is kept, as its button asks it.
@property(nonatomic, copy, nullable) void (^onDrop)(NSDictionary *control);
/// The list is of a capture that stopped; its headers and bodies went with it; and each of its requests can be read whole.
@property(nonatomic) BOOL stopped;
@property(nonatomic) BOOL lost;
@property(nonatomic) BOOL whole;
/// Who stopped it, where it was not this window.
@property(nonatomic, copy, nullable) NSString *stoppedBy;
/// What is kept for the next capture: how many rules, whether a choice of what a failed request does, and the speed's name.
@property(nonatomic) NSUInteger rules;
@property(nonatomic) BOOL choices;
@property(nonatomic, copy, nullable) NSString *speed;
/// It says what it was given, and says it to a screen reader where that is new; hidden where there is nothing to say.
- (void)tell;
/// Its words, whole; none while it is hidden.
@property(nonatomic, readonly) NSString *said;
@end

NS_ASSUME_NONNULL_END
