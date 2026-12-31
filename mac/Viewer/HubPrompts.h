// What a person can ask their AI client, ready to copy, on AI Clients; and who a request is for and of, in the ways a
// sentence names them, for Help's as well.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// The device last in front and its app, as a request names them; one not known is a person's own.
NS_SWIFT_UI_ACTOR
@interface MVFilled : NSObject
- (instancetype)initWithDevice:(nullable NSDictionary *)device app:(nullable NSString *)app;
@property(nonatomic, readonly, copy) NSString *device, *ofApp, *within, *object;
@end

/// Three requests that show what an AI client can do with a device, and under a fold more of them, each saying what it
/// does to the device.
NS_SWIFT_UI_ACTOR
@interface MVPromptsPart : NSObject
@property(nonatomic, readonly) NSView *view;
- (void)fill:(MVFilled *)words;
/// What the clients a person has say of requests like these, each a client's own words.
- (void)showNotes:(NSArray<NSDictionary *> *)notes;
@end

NS_ASSUME_NONNULL_END
