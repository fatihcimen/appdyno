// File › Open Recent: the reports, HAR files and flows opened last, each by name, the newest first.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// What opens a file in this process: the hub, or a device's own window.
@protocol MVFileOpener <NSObject>
- (void)openFile:(NSString *)file;
/// A flow opens on a device, and there is one.
@property(nonatomic, readonly) BOOL opensFlows;
@end

NS_SWIFT_UI_ACTOR
@interface MVRecentFiles : NSObject <NSMenuDelegate, NSMenuItemValidation>
@property(class, nonatomic, readonly) MVRecentFiles *shared;
/// A person opened a file, or a tool of theirs wrote one. A window behind others, as each of a test's, keeps none.
+ (void)opened:(NSString *)file;
/// What a file goes by: a run's report by its folder, as each is an `index.html`.
+ (NSString *)nameOf:(NSString *)file;
- (instancetype)initWithStore:(NSUserDefaults *)store NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;
@property(nonatomic, weak, nullable) id<MVFileOpener> opener;
- (void)note:(NSString *)file;
/// Those still on this Mac: one that is gone leaves the list as it is read.
@property(nonatomic, readonly) NSArray<NSString *> *files;
- (void)openRecent:(NSMenuItem *)item;
- (void)clearRecent:(nullable id)sender;
@end

NS_ASSUME_NONNULL_END
