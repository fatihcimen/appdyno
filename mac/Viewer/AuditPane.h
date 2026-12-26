// The Inspector's Accessibility pane: what `check_screen` finds on the screen shown, by outcome, judged against the
// baseline file chosen for the app; and the screen checked again under each setting, with what was not restored.
#import "EmptyState.h"
#import "Inspector.h"
#import "PaneHead.h"
#import "Place.h"
#import "Wait.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// A value the parent sent as a list, or none.
NSArray *MVAuditList(id _Nullable value);
/// A setting a check with settings set, `text 2.0`, by the name its menu gives it; one it does not name, as it came.
NSString *MVSettingWords(NSString *setting);

/// What `check_screen` finds on the screen shown, by outcome; one chosen is marked on the device's picture and said whole
/// under the list. Check With Settings checks it again under each setting, as `check_screen` with `settings` does, and
/// says what was not restored. Its head says where the check stands, with Refresh to check the screen shown again, and
/// what writing the baseline file came to, or why a check failed, in the band under it; the standard and ⋯ stand in one
/// row under it, ⋯ holding Check With Settings… and the baseline file's; Export stands at its foot.
@interface MVAuditPane : NSView <MVWatches, MVHeaded>
/// A finding was chosen, with where it stands on the picture; nil: none.
@property(nonatomic, copy, nullable) void (^onMark)(NSDictionary *_Nullable rect);
/// A finding chosen, by its id (and the setting it was found under, after a space), as a person's click chooses it; nil:
/// none.
- (void)choose:(nullable NSString *)key;
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
@property(nonatomic, readonly) NSString *said;
@end

/// A pop-up whose size is asked of the system once for what it shows and holds: on macOS 26 each ask is a layout of
/// SwiftUI's, and the pane's two held its first show with nothing found 9 ms of 11.
@interface MVKeptSizeChoice : NSPopUpButton
@end

/// The pane's state, which its parts in two files share.
@interface MVAuditPane () {
  MVPaneHead *_head;
  /// What the last check found, counted: the head's first line, over how much was tested.
  NSTextField *_counts;
  NSButton *_export, *_reveal, *_restore;
  /// Check Now, in sight while the screen never stays the same long enough to be checked by itself.
  NSStackView *_now;
  /// ⋯: Check With Settings…, a setting alone, Baseline… and Update Baseline…, each asked before it changes anything.
  NSPopUpButton *_more;
  NSMenuItem *_sweepOne, *_baseline, *_update;
  NSButton *_sweepAll;
  /// A check with settings under way: its step now, how long it has taken, and Stop.
  MVWaitView *_sweeping;
  /// The folder the last Export wrote, which Show in Finder opens: it stays past the next check, as the folder does.
  NSString *_exported;
  NSPopUpButton *_standard;
  /// The last check with settings: where it stands, its steps as they came, then what the parent answered of it, and of
  /// putting back what it could not.
  NSDictionary *_swept, *_putBack;
  NSMutableArray<NSString *> *_steps;
  /// The last audit message, of any state, and the last that listed findings, whole: what was found stands until the
  /// next audit begins.
  NSDictionary *_audit, *_told;
  MVList *_list;
  /// The finding chosen, whole: what it fails, how sure, what is wrong, where and how to fix it.
  NSView *_card;
  NSTextField *_cardTitle, *_cardWords;
  NSTextField *_none;
  /// In the findings' place until a check of this screen has any, in a room of its own: what the check waits for, or why the
  /// screen was not checked.
  MVEmptyState *_unchecked;
  NSView *_room;
  NSArray<NSDictionary *> *_issues;
  /// The groups a person opened of those that stand closed, by their English names.
  NSMutableSet<NSString *> *_open;
  BOOL _marked;
}
/// The head's line: where the audit stands.
- (void)sayState;
- (MVRow *)rowOf:(NSDictionary *)finding names:(NSDictionary *)names;
- (void)add:(NSArray<MVRow *> *)found counted:(NSUInteger)count named:(NSString *)name closed:(BOOL)closed to:(NSMutableArray<MVRow *> *)rows;
- (void)list;
/// A finding by the element's words, else what is wrong, then what it fails: as a question that lists it names it.
- (NSString *)nameOf:(NSDictionary *)finding;
@end

/// What a person does in it beyond reading it: a check with settings, and the app's baseline file.
@interface MVAuditPane (Acts)
/// The rows of the controls beyond the standard and Export: Check With Settings, Restore Settings, the baseline's.
- (NSArray<NSView *> *)acts;
/// What stands to be done now, by what the parent last said.
- (void)enableActs;
/// A check with settings and a baseline file's write, as the parent answers them by the pane's name.
- (void)swept:(NSDictionary *)message;
- (void)addSweepTo:(NSMutableArray<MVRow *> *)rows;
/// A baseline file chosen for the app shown, as the open panel of Baseline… chooses it.
- (void)chooseBaseline:(NSString *)file;
/// The screen checked under `settings`, each restored after, as a person agreed to.
- (void)sweep:(NSArray<NSString *> *)settings;
/// The baseline file written from the screen shown, as a person agreed to.
- (void)writeBaseline;
@end

/// What the pane asks a person before it changes the device's settings or writes the baseline file.
@interface MVAuditPane (Asks)
/// Check With Settings…: which settings it changes, each restored after, with Check and Cancel.
- (void)askSweep:(NSArray<NSString *> *)settings;
/// Update Baseline…: what the write would put in and take out of the file, by the check shown, with Cancel the default.
- (void)askUpdate:(NSDictionary *)preview;
@end

NS_ASSUME_NONNULL_END
