// The Device pane's Trust a Certificate row, which the pane holds and its self test checks.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The Device pane's Trust a Certificate: a CA a person picks, shown whole in a sheet before it is trusted, a badge
/// while one put on from here is, and Take Back; on a device appdyno puts none on, the steps a person takes there.
@interface MVCertificateRow : NSObject
- (instancetype)initWithPane:(MVDevicePane *)pane;
@property(nonatomic, readonly) NSView *view;
/// What the parent said of the certificate, or a certificate it read; and a file picked, as a panel gives it.
- (void)show:(NSDictionary *)message;
- (void)picked:(NSString *)file;
- (void)enable:(BOOL)on;
/// One put on from here is trusted; and what the row shows, for a test.
@property(nonatomic, readonly) BOOL held;
@property(nonatomic, readonly) NSString *shown;
@end

NS_ASSUME_NONNULL_END
