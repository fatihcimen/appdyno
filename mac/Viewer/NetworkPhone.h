// An iPhone connected over Wi-Fi in the Network window, for the pane that shows it and the checks that read it.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// The page that connects an iPhone to appdyno's proxy over Wi-Fi, in the list's place while there is something to do on
/// the phone: the code that pairs it, the steps in its own Settings' words, each ticked as the phone is seen to have done
/// it, and who it is. It leaves by itself once a request is read whole, and stands again where a person asks for it.
@interface MVPhonePage : NSView
/// `ask` hears what a person asks: `on` with another address, `off`, `fresh`, `unpair`, and `list` for the requests.
- (instancetype)initWithAsk:(void (^)(NSString *act, NSDictionary *_Nullable more))ask NS_DESIGNATED_INITIALIZER;
- (instancetype)initWithFrame:(NSRect)frame NS_UNAVAILABLE;
- (nullable instancetype)initWithCoder:(NSCoder *)coder NS_UNAVAILABLE;
/// What the parent says: off, or where this Mac listens, the code's address while it is good, and the phone it paired.
- (void)show:(NSDictionary *)phone;
/// Whether requests of the phone came, and whether one was read whole, which says that its certificate is trusted; yes
/// where that ends the page, as the first one does.
- (BOOL)heard:(BOOL)any whole:(BOOL)whole;
/// The page, asked for by a person or left for the list.
- (void)open;
- (void)leave;
/// The device, as the window names it.
@property(nonatomic, copy) NSString *deviceName;
/// It is to stand in the list's place.
@property(nonatomic, readonly) BOOL stands;
/// This Mac listens for the phone; it has paired it; and it has an address the phone can reach.
@property(nonatomic, readonly) BOOL listens;
@property(nonatomic, readonly) BOOL paired;
@property(nonatomic, readonly) BOOL reachable;
/// Why this Mac does not listen, where it was asked to and could not.
@property(nonatomic, readonly, nullable) NSString *fault;
/// The code shown, how many were begun, one for each, and how long the last took to make, in ms, off the main thread.
@property(nonatomic, readonly, nullable) NSImage *picture;
@property(nonatomic, readonly) NSUInteger made;
@property(nonatomic, readonly) double qrMs;
/// How each step stands: `done`, `now` or `later`; and what the page says as a person reads it.
@property(nonatomic, readonly) NSArray<NSString *> *steps;
@property(nonatomic, readonly) NSString *said;
@end

NS_ASSUME_NONNULL_END
