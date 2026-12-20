// What Help says of the hub's words, of its keys and of what goes wrong.
#import "HubParts.h"

NS_ASSUME_NONNULL_BEGIN

/// Each a word as the hub shows it, and what it means.
NSArray<NSArray<NSString *> *> *MVHelpMeanings(void);
/// Who a prompt is for and of: the device last in front and its app, in the ways a sentence names them.
typedef struct {
  NSString *device, *of, *in, *object;
} MVFilled;
/// One thing to ask of what a pane shows; nil where no tool does what it does.
NSString *_Nullable MVHelpAsked(NSInteger pane, MVFilled f);
/// Each a key, and what it does.
NSArray<NSArray<NSString *> *> *MVHelpKeys(void);
/// Each what a person sees, and what to do.
NSArray<NSArray<NSString *> *> *MVHelpFailures(void);

NS_ASSUME_NONNULL_END
