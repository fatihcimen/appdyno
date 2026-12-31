// The sidebar's Network with no device in the room: the devices that run, each a click from its requests, those that can
// be started where none runs, and a file, which needs no device.
#import <AppKit/AppKit.h>

@class MVRow;

NS_ASSUME_NONNULL_BEGIN

NS_SWIFT_UI_ACTOR
@interface MVNetworkPlace : NSView
/// `opener` answers `openDocument:`, as File's Open… does.
- (instancetype)initWithOpener:(id)opener;
/// The devices to choose from, each as the sidebar says it, with what its button does.
- (void)listDevices:(NSArray<MVRow *> *)rows;
/// A row's button was pressed, by the row's key.
@property(nonatomic, copy, nullable) void (^onRow)(NSString *key);
@end

NS_ASSUME_NONNULL_END
