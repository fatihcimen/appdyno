// File › Open…, in the hub and in a device's own window: one panel for what the app opens.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// A file of one of `kinds`, by their extensions, from a panel on `window` that says `message`: `chosen` hears its path.
void MVChooseFile(NSWindow *window, NSString *message, NSArray<NSString *> *kinds, void (^chosen)(NSString *file));

/// The kinds Open… takes: a run's report anywhere; a HAR file and a flow where a device takes them.
NSArray<NSString *> *MVOpenKinds(BOOL device);
/// The same in the Network window: a run's report and a HAR file.
NSArray<NSString *> *MVHarKinds(void);
/// Open…'s name in the menu bar where a window takes those kinds: what it opens there.
NSString *MVOpenName(NSArray<NSString *> *kinds);

@interface MVWindow (Open)
/// File › Open…: a run's report, a HAR file or a flow, chosen in one panel on the window.
- (void)openDocument:(nullable id)sender;
/// What was chosen, by its kind: a report on the run page, a HAR file in the Network window, a flow in Flow Recording.
- (void)openFile:(NSString *)file;
@end

NS_ASSUME_NONNULL_END
