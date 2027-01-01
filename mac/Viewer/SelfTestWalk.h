// The sweep's walk of each surface by a person who uses no mouse and by one who hears the window: what the accessibility
// tree says, and where Tab goes.
#import "SelfTestHeard.h"

NS_ASSUME_NONNULL_BEGIN

void MVWalkBegin(void);
/// The surface as it stands, in the variant named: walked in the ones where it differs, which are few.
void MVWalkLook(NSWindow *window, NSString *surface, NSString *variant);
void MVWalkCheck(void);

/// SelfTestWalkKeys.m's: the window by its keys alone, and its rules judged by what each found.
void MVWalkKeysLook(NSWindow *window, MVHeard *heard, NSString *surface);
void MVWalkKeysCheck(NSDictionary<NSString *, NSDictionary<NSString *, NSString *> *> *found);

/// `act` as it goes with the Mac's Keyboard Navigation on, with no setting of this Mac's read or changed.
void MVByKeys(dispatch_block_t act);
/// What has the window's keyboard: the field, where the text over it that a window lends its fields does.
NSView *_Nullable MVKeyHolder(NSWindow *window);
/// Tab or, `back`, ⇧Tab, as the keyboard sends it to what has the keyboard, and what has it then.
NSView *_Nullable MVTabOn(NSWindow *window, BOOL back);

/// SelfTestWalkActs.m's: what the walk leaves to a check of its own, as it changes what stands: presses, where the
/// keyboard goes as what had it goes away, and what is said of a change, once.
void MVCheckWalkActs(void);

/// One thing that breaks a rule, kept once whichever surfaces show it, with the first that did.
void MVWalkFound(NSString *rule, NSString *surface, NSString *what);

NS_ASSUME_NONNULL_END
