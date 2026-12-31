// The Apps pane: the device's apps, and a package to install on it.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The one package a drop holds, by its name, as a path: an app, an archive, an APK or a bundle; nil for none or several.
NSString *_Nullable MVPackageIn(NSPasteboard *board);
/// A package chosen in an open panel on `window`, as a drop gives one: what Install… and File › Install App… ask.
void MVChoosePackage(NSWindow *window, void (^chosen)(NSString *path));

/// The device's apps: listed, launched, quit and removed after a sheet; and a package installed by the op an agent calls,
/// dropped on the pane or the device, or chosen by Install… or from the builds found on this Mac, its progress and what
/// came of it said in the band over them. Its head counts them, with Refresh to read them again.
@interface MVAppsPane : NSView <MVAsks, MVHeaded>
/// The parent's list, and what was just done to one of them.
- (void)showApps:(NSDictionary *)message;
/// For a test, as a person: the app's id typed into Filter, and its row clicked where it stands.
- (void)pokeApp:(NSString *)app;
/// A package to install, kept or fresh as the pane's box says: one at a time.
- (void)install:(NSString *)path;
@property(nonatomic, readonly) MVAnswerView *answer;
/// The builds menu's items, as a person reads them.
@property(nonatomic, readonly) NSArray<NSString *> *buildsShown;
@end

NS_ASSUME_NONNULL_END
