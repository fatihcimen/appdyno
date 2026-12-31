// What Help says of the hub's words, of its keys and of what goes wrong.
#import "HubParts.h"
#import "HubPrompts.h"

NS_ASSUME_NONNULL_BEGIN

/// Each of the Inspector's panes by its name, and what it is for.
NSArray<NSArray<NSString *> *> *MVHelpPanels(void);
/// Each a number the hub shows, or a word a measure ends with, and what it means.
NSArray<NSArray<NSString *> *> *MVHelpNumbers(void);
/// What those numbers need to be of a person's app at all.
NSString *MVHelpReal(void);
/// What appdyno is, and where it runs.
NSString *MVHelpApp(void);
/// One thing to ask of what a pane shows; nil where no tool does what it does.
NSString *_Nullable MVHelpAsked(NSInteger pane, MVFilled *f);
/// Each a key, and what it does.
NSArray<NSArray<NSString *> *> *MVHelpKeys(void);
/// Each what a person sees of a client that does not reach the device, and what to do.
NSArray<NSArray<NSString *> *> *MVHelpFailures(void);
/// The same of a capture that lacks what the app sent.
NSArray<NSArray<NSString *> *> *MVHelpUnseen(void);

NS_ASSUME_NONNULL_END
