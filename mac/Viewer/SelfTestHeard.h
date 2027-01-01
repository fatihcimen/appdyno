// A window as VoiceOver reads it: the same accessibility API, asked of this process's own windows, so that what the
// system makes of a view is judged, and not what the view was told. It needs no permission and turns nothing on.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// One element, as it is read.
@interface MVHeard : NSObject
@property(nonatomic, readonly) NSString *role, *subrole, *identifier;
/// What it is called, by its label, its title or the words that title it; empty where nothing names it.
@property(nonatomic, readonly) NSString *name;
@property(nonatomic, readonly, nullable) id value;
/// On the screen, as a view's own place there.
@property(nonatomic, readonly) NSRect place;
@property(nonatomic, readonly) BOOL enabled, selected;
/// Says it folds, and whether it is open: nil for what says neither.
@property(nonatomic, readonly, nullable) NSNumber *expanded;
@property(nonatomic, readonly) NSArray<NSString *> *actions;
@property(nonatomic, readonly) NSArray<MVHeard *> *inside;
@property(nonatomic, readonly, weak, nullable) MVHeard *around;
/// What it presses does what it does for VoiceOver.
- (void)press;
/// The nearest around it of that role, itself too.
- (nullable MVHeard *)in:(NSString *)role;
/// Itself and all it holds, in the order read.
- (NSArray<MVHeard *> *)all;
/// For a message: what it is, and by what a person finds it.
- (NSString *)said;
@end

/// The window, its sheet or its popover, as VoiceOver finds it; nil where it finds none.
MVHeard *_Nullable MVHear(NSWindow *window);

/// Every announcement a screen reader is given while `act` runs and just after, in turn: what is said twice stands twice.
NSArray<NSString *> *MVSpokenIn(dispatch_block_t act);

NS_ASSUME_NONNULL_END
