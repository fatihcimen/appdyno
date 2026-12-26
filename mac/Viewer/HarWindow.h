// A HAR file opened with no device chosen: the Network window's own list, card, comparison and search over a file alone.
// What needs a device is not in it; with one chosen, a HAR opens in that device's Network window as before.
#import <AppKit/AppKit.h>

@class MVNetworkPane;

NS_ASSUME_NONNULL_BEGIN

NS_SWIFT_UI_ACTOR
@interface MVHarWindow : NSObject
/// What its messages go by to the parent and come by, where a device's go by its serial.
@property(class, nonatomic, readonly) NSString *stage;
/// The one that stands, from the first file opened until its window closes: another file takes the place of the first.
@property(class, nonatomic, readonly, nullable) MVHarWindow *shown;
@property(nonatomic, readonly) MVNetworkPane *pane;
+ (void)open:(NSString *)file;
/// What the parent says of a file goes to its window, or to no one once that closed; NO, the message is another's.
+ (BOOL)heard:(NSDictionary *)message;
@end

NS_ASSUME_NONNULL_END
