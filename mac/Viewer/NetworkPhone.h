// The iPhone over Wi-Fi card of the Network window, for the pane that shows it and the checks that read it.
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// The width a card in the pane's middle is read at: the one that starts a capture, and the iPhone's under it.
static const double kCardWide = 560;

/// The iPhone over Wi-Fi card: a switch, where appdyno's proxy takes the phone on this Mac's network, the QR that pairs
/// it with the steps a person takes on it, and whom it paired. What it asks goes to the pane's parent.
@interface MVPhoneCard : NSObject
- (instancetype)initWithPane:(NSView<MVAsks> *)pane;
- (void)show:(NSDictionary *)phone;
@property(nonatomic, readonly) NSView *view;
/// While a capture runs the steps give their room to its list, and it stands as wide as the list.
@property(nonatomic) BOOL compact;
/// Paired, it stands as one line, its details folded under it till a person opens them.
@property(nonatomic, readonly) BOOL folded;
/// The QR shown, how many were begun, one for each code, and how long the last took to make, in ms, off the main thread.
@property(nonatomic, readonly, nullable) NSImage *qr;
@property(nonatomic, readonly) NSUInteger made;
@property(nonatomic, readonly) double qrMs;
/// What it says as a person reads it, what is hidden left out.
@property(nonatomic, readonly) NSString *said;
@end

NS_ASSUME_NONNULL_END
