// The Apps pane: the device's apps, and what is done to them.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The device's apps, listed by the parent: launched, quit, and removed after a sheet that says what goes with it.
@interface MVAppsPane : NSView
/// The parent's list, and what was just done to one of them.
- (void)showApps:(NSDictionary *)message;
/// For a test, as a person: the app's id typed into Filter, and its row clicked where it stands.
- (void)pokeApp:(NSString *)app;
@end

NS_ASSUME_NONNULL_END
