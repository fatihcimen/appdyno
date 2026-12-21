// A request a rule holds, on the Network pane's card: what of it is held and for how long, its parts to edit, and the
// buttons that let it go, as it was or edited, or fail it.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// A request and its response can pause under the same request number.
/// Extending a pause changes its deadline but keeps this identity.
NSString *_Nullable MVHoldIdentity(NSDictionary *_Nullable entry);

@interface MVNetworkHeldView : NSView
/// The request as the list has it: what is held, and until when, so that its time left ticks.
- (void)showEntry:(NSDictionary *)entry;
/// Its parts as the parent gives them, to edit: the request's method and address, or the answer's status; its headers
/// and its body.
- (void)showHeld:(NSDictionary *)held;
/// A request's parts to edit and send again from this Mac, as the parent gives them: Send Again and Cancel in place of
/// the release and failure actions. An empty control sent says Cancel.
- (void)showRepeat:(NSDictionary *)form;
/// Let it go, or fail it: the control the parent takes, with what the editor holds, each field as its text.
@property(nonatomic, copy, nullable) void (^onSend)(NSDictionary *control);
/// Whether real values show in this window, which its Show Real Values wears; `onReal` asks the pane to turn them on or
/// off, as its More menu does.
@property(nonatomic) BOOL real;
@property(nonatomic, copy, nullable) void (^onReal)(void);
/// What it says, for a test and a screen reader.
@property(nonatomic, readonly) NSString *said;
/// The parent answered what was sent for the request `key`: NO where it waits on nothing of that request, as for an
/// answer to another act; refused, its buttons are on again, and what was typed stands.
- (BOOL)answered:(BOOL)ok of:(nullable id)key;
@end

/// What a person typed in a field, kept as the parent shows the same part again otherwise, as with real values on or off:
/// a field left as it was shown takes the new text, and one edited keeps its words, each value still hidden in it filled
/// in as real values come, and each real value in it hidden again as they go.
NSString *MVKeptEdit(NSString *typed, NSString *was, NSString *now);

NSArray<NSString *> *MVHeldTexts(NSDictionary *held);
BOOL MVHeldMethodValid(NSString *method);
BOOL MVHeldStatusValid(NSString *status);
BOOL MVHeldAddressValid(NSString *value, NSString *_Nullable original);
/// One-based line number and range to select, or zero if every header is well formed.
NSUInteger MVHeldInvalidHeader(NSString *headers, NSRange *bad);

NS_ASSUME_NONNULL_END
