// The Inspector's Accessibility pane: what `check_screen` finds on the screen shown, by outcome, judged against the
// baseline file chosen for the app; and the screen checked again under each setting, with what was not restored.
#import "EmptyState.h"
#import "Inspector.h"
#import "PaneHead.h"
#import "Place.h"
#import "Wait.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// What `check_screen` finds on the screen shown, by outcome; one chosen is marked on the device's picture and said whole
/// under the list. Check With Settings checks it again under each setting, as `check_screen` with `settings` does, and
/// says what was not restored. Its head counts what was found, or says where the check stands, with Refresh to check the
/// screen shown again, and what writing the baseline file came to in the band; the standard and ⋯ stand in one row under
/// it, ⋯ holding Check With One Setting and the baseline file's; Export and Check With Settings stand at its foot.
@interface MVAuditPane : NSView <MVWatches, MVHeaded>
/// A finding was chosen, with where it stands on the picture; nil: none.
@property(nonatomic, copy, nullable) void (^onMark)(NSDictionary *_Nullable rect);
/// A finding chosen, by its id (and the setting it was found under, after a space), as a person's click chooses it; nil:
/// none.
- (void)choose:(nullable NSString *)key;
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
@property(nonatomic, readonly) NSString *said;
@end

/// What a person does in it beyond reading it: a check with settings, and the app's baseline file.
@interface MVAuditPane (Acts)
/// A baseline file chosen for the app shown, as the open panel of Baseline… chooses it.
- (void)chooseBaseline:(NSString *)file;
/// The screen checked under `settings`, each restored after.
- (void)sweep:(NSArray<NSString *> *)settings;
/// That baseline file written from the screen shown, which the window then offers back as it was: the parent refuses one
/// that is no longer the app's.
- (void)writeBaseline:(NSString *)file;
@end

NS_ASSUME_NONNULL_END
