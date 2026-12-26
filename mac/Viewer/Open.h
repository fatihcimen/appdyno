// File › Open…, in the hub and in a device's own window: one panel for what the app opens.
#import "Recent.h"
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// A file of one of `kinds`, by their extensions, from a panel on `window` that says `message`: `chosen` hears its path.
void MVChooseFile(NSWindow *window, NSString *message, NSArray<NSString *> *kinds, void (^chosen)(NSString *file));

/// The one file held over a window, where it is of one of `kinds`.
NSString *_Nullable MVFileIn(NSPasteboard *board, NSArray<NSString *> *kinds);

/// The kinds Open… takes: a run's report and a HAR file anywhere, a flow and a Maestro test where a device takes it.
NSArray<NSString *> *MVOpenKinds(BOOL device);
/// The two that need no device, and all the Network window takes.
NSArray<NSString *> *MVHarKinds(void);
/// Open…'s name in the menu bar where a window takes those kinds: what it opens there.
NSString *MVOpenName(NSArray<NSString *> *kinds);

@interface MVWindow (Open) <MVFileOpener>
/// File › Open…: a run's report, a HAR file, a flow or a Maestro test, chosen in one panel on the window.
- (void)openDocument:(nullable id)sender;
/// What was chosen, by its kind: a report on the run page, a HAR file in the Network window, a flow in Flow Recording.
- (void)openFile:(NSString *)file;
@end

NS_ASSUME_NONNULL_END
