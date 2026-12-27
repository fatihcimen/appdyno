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
/// The requests listed of the capture that began at `since`. Those that came after the phone was paired tell how far it
/// is: any, that its proxy is set, and an HTTPS one read whole, that it trusts the certificate. Yes where that ends the
/// page, as the first one does.
- (BOOL)heard:(NSArray *)entries since:(nullable NSDate *)since;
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
/// It trusts the certificate; and an agent connected it, by a listener of its own.
@property(nonatomic, readonly) BOOL trusts;
@property(nonatomic, readonly) BOOL byAgent;
/// The code shown, how many were begun, one for each, and how long the last took to make, in ms, off the main thread.
@property(nonatomic, readonly, nullable) NSImage *picture;
@property(nonatomic, readonly) NSUInteger made;
@property(nonatomic, readonly) double qrMs;
/// How each step stands: `done`, `now` or `later`; and what the page says as a person reads it.
@property(nonatomic, readonly) NSArray<NSString *> *steps;
@property(nonatomic, readonly) NSString *said;
@end

/// The connected phone at the sidebar's foot: its name, and under it in a line how it stands. A press opens what may be
/// done of it.
@interface MVPhoneFoot : NSPopUpButton
/// `items` are its menu's, each with its own target.
- (instancetype)initWithItems:(NSArray<NSMenuItem *> *)items NS_DESIGNATED_INITIALIZER;
- (instancetype)initWithFrame:(NSRect)frame pullsDown:(BOOL)pullsDown NS_UNAVAILABLE;
- (nullable instancetype)initWithCoder:(NSCoder *)coder NS_UNAVAILABLE;
/// As the page knows the phone, and whether a capture runs; no where there is nothing to say of it.
- (BOOL)tell:(MVPhonePage *)page capturing:(BOOL)capturing;
/// Both its lines, as a person reads them.
@property(nonatomic, readonly) NSString *said;
@end

NS_ASSUME_NONNULL_END
