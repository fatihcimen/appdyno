// The agent on a device, at the device's foot.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// Who the agent on the device is and what it did last, and what a person may do about it: take the device over, which
/// has what the agent sends wait, hand it back, and leave the agent a word for its next answer. It comes with an agent's
/// first call and stands some minutes past its last, so that the device does not change its size between two.
@interface MVAgentStrip : NSView
/// A person has the device.
@property(nonatomic, readonly) BOOL taken;
/// What it takes of the stage's foot: nothing while it has nothing to say.
@property(nonatomic, readonly) double room;
/// It came or went, and the device has another room.
@property(nonatomic, copy, nullable) void (^onMove)(void);
/// Its words were clicked: what the agent did, one call after another.
@property(nonatomic, copy, nullable) void (^onOpen)(void);
/// An agent is on the device, by the name its client gave it and with that client's app where it is on this Mac, or is
/// no longer.
- (void)setHere:(BOOL)here client:(nullable NSString *)client app:(nullable NSString *)app;
/// The parent's `activity`, `apps`, `taken` and `notes`.
- (void)showCalls:(NSDictionary *)message;
- (void)showApps:(NSDictionary *)message;
- (void)showTaken:(NSDictionary *)message;
- (void)showNotes:(NSDictionary *)message;
/// The parent's `banner` with a request of the agent's: who asks, for what and until when, answered with I'm Done or
/// I Can't…, in place of all else it says; none, and it says that again.
- (void)showAsked:(nullable NSDictionary *)message;
/// I'm Done, to what is asked.
- (void)finish;
/// Take Over, or Hand Back while a person has the device.
- (void)turn:(nullable id)sender;
/// Leave Note…: a field over the strip, or over the stage's foot while it is away.
- (void)tell:(nullable id)sender;
/// Where the stage's foot begins for it, over what else stands there.
@property(nonatomic) double floor;
/// Under the device, whose frame in the stage this is.
- (void)sitUnder:(NSRect)device;
/// What it says now, for a test: who, and what under that.
@property(nonatomic, readonly) NSString *title, *line;
/// The field of a note, or of why not, while it stands.
@property(nonatomic, readonly, nullable) NSTextField *field;
/// The agent is long gone: nothing of it stands, as the strip does by itself minutes after its last call.
- (void)forget;
@end

NS_ASSUME_NONNULL_END
