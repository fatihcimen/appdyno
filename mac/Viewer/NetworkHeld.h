// A request a rule holds, on the Network pane's card: what of it is held and for how long, its parts to edit, and the
// buttons that let it go, as it was or edited, or fail it.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVNetworkHeldView : NSView
/// The request as the list has it: what is held, and until when, so that its time left ticks.
- (void)showEntry:(NSDictionary *)entry;
/// Its parts as the parent gives them, to edit: the request's method and address, or the answer's status; its headers
/// and its body.
- (void)showHeld:(NSDictionary *)held;
/// Let it go, or fail it: the control the parent takes, with what the editor holds, each field as its text.
@property(nonatomic, copy, nullable) void (^onSend)(NSDictionary *control);
/// What it says, for a test and a screen reader.
@property(nonatomic, readonly) NSString *said;
@end

NS_ASSUME_NONNULL_END
