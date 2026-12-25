// The editor of a request in the Network window, one for the three a person writes: a request, or its answer, that a
// rule holds; one of the list sent again from this Mac; and a new one.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// A request and its response can pause under the same request number.
/// Extending a pause changes its deadline but keeps this identity.
NSString *_Nullable MVHoldIdentity(NSDictionary *_Nullable entry);

/// Its method and address, or an answer's status, over tabs of its query, its headers and its body; and what sends it,
/// always in sight under them.
@interface MVRequestEditor : NSView <NSTextFieldDelegate>
/// The request as the list has it: what is held, and until when, so that its time left ticks.
- (void)showEntry:(NSDictionary *)entry;
/// Its parts as the parent gives them, to edit: the request's method and address, or the answer's status; its headers
/// and its body.
- (void)showHeld:(NSDictionary *)held;
/// A request's parts to edit and send again from this Mac, as the parent gives them. An empty control sent says Cancel.
- (void)showRepeat:(NSDictionary *)form;
/// A new request, its address begun with `address`: what a person wrote of one before stands till it is sent or cancelled.
- (void)showNew:(NSString *)address;
/// Let it go, fail it or send it: the control the parent takes, with what the editor holds, each field as its text.
@property(nonatomic, copy, nullable) void (^onSend)(NSDictionary *control);
/// Whether real values show in this window, which its Show Real Values wears; `onReal` asks the pane to turn them on or
/// off, as its More menu does.
@property(nonatomic) BOOL real;
@property(nonatomic, copy, nullable) void (^onReal)(void);
/// It has the request's address to edit, so that the head of its card need not say it too.
@property(nonatomic, readonly) BOOL addressed;
/// What it says of what it sends, and what it says is wrong, for a test and a screen reader.
@property(nonatomic, readonly) NSString *said, *wrong;
/// The parent answered something: NO where that is not what this sent, as an answer to another act; refused, it says
/// why, its buttons are on again, and what was typed stands.
- (BOOL)answered:(NSDictionary *)answer;
@end

/// What a person typed in a field, kept as the parent shows the same part again otherwise, as with real values on or off:
/// a field left as it was shown takes the new text, and one edited keeps its words, each value still hidden in it filled
/// in as real values come, and each real value in it hidden again as they go.
NSString *MVKeptEdit(NSString *typed, NSString *was, NSString *now);

/// A request's method, address, an answer's status, its headers a line each, and its body.
NSArray<NSString *> *MVHeldTexts(NSDictionary *held);
/// A method, or the name of a header, which are of the same letters.
BOOL MVHeldMethodValid(NSString *method);
BOOL MVHeldStatusValid(NSString *status);
BOOL MVHeldAddressValid(NSString *value, NSString *_Nullable original);

NS_ASSUME_NONNULL_END
