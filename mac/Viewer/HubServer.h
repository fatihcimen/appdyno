// The HTTP server a client in a browser needs, on AI Clients: how it stands and Start Server, and once it is asked for its
// address, its token and what giving those out means. A page of words of what a token gives stood under a server that was
// off.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

NS_SWIFT_UI_ACTOR
@interface MVServerPart : NSObject
@property(nonatomic, readonly) NSView *view;
/// What the parent says of the server, whole or a part at a time: that it could not start, how it stands, its token, and
/// one to copy.
- (void)heard:(NSDictionary *)message;
/// A token shown is for the moment it was asked for.
- (void)hideToken;
@end

NS_ASSUME_NONNULL_END
