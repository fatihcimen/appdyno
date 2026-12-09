// The Inspector's Data pane: the files, preferences and databases of the app it shows, as `transfer_files` reads them, a
// file's preview, a preference set or removed as the person's own, and a file pulled to the Desktop or pushed in.
#import "Inspector.h"
#import "PaneHead.h"
#import "Place.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// The parts of the pane, by the index its sections stand in.
typedef NS_ENUM(NSInteger, MVDataPart) { MVDataFiles,
                                         MVDataPrefs,
                                         MVDataSql };

/// The rows of a tree of files: each entry the parent lists, under folders that are all open, indented by how deep it
/// stands, a folder with what its files come to.
NSArray<MVRow *> *MVDataTreeRows(NSArray<NSDictionary *> *entries, NSSet<NSString *> *open);

/// Its head says whose data it shows, with Refresh to read the part shown again, and what an act came to, or why not,
/// in the band under it; Pull All Data and Set stand at its foot.
@interface MVDataPane : NSView <MVWatches, MVHeaded>
/// The part shown, and a part chosen as a person chooses its section.
@property(nonatomic, readonly) MVDataPart part;
- (void)choosePart:(MVDataPart)part;
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
/// What its head says of the app, and what its preview shows.
@property(nonatomic, readonly) NSString *said, *preview;
/// Real values show: a person's choice, held while the pane shows and never kept.
@property(nonatomic, readonly) BOOL real;
/// A row chosen by its key, as a click chooses it: a folder opens or closes, a file or a table shows, a key is to edit.
- (void)choose:(NSString *)key;
/// Reveal in Finder opens Finder; off, for a test, what it would show is only kept.
@property(nonatomic) BOOL reveals;
@property(nonatomic, readonly, nullable) NSString *revealed;
@end

/// The pane's state, which its parts in two files share.
@interface MVDataPane () {
  MVPaneHead *_head;
  /// What the head says once a part is read, said again after a line of progress or an act's answer.
  NSString *_lasting;
  NSArray<MVAccentButton *> *_sections;
  MVList *_list;
  NSTextView *_text;
  NSView *_card, *_fileButtons, *_editRow, *_sectionRow;
  NSImageView *_picture;
  NSTextField *_value, *_query;
  NSButton *_reveal, *_realBox, *_pull, *_push;
  /// What to choose, quiet in the preview while nothing is.
  NSTextField *_hint;
  NSDictionary *_told[3];
  NSMutableSet<NSString *> *_open;
  NSString *_chosen, *_app;
  /// The app's own container and each of its App Groups, shown where it has any.
  NSPopUpButton *_containers;
  /// The list is being drawn anew: the row it chooses again is no person's choice.
  BOOL _listing;
  /// The app's data is one the device lets no one read: the pane says so, and shows nothing a person could not use.
  BOOL _shut;
}
/// The part shown, asked of the parent again; and the text its card shows.
- (void)ask;
- (void)showText:(NSString *)text;
/// Pull and Push say what they take and where they put it, as the choice changes.
- (void)nameTargets;
/// The path is a folder of the tree, as the parent last told it.
- (BOOL)isFolder:(NSString *)path;
/// The row chosen is a folder of the tree.
@property(nonatomic, readonly) BOOL chosenIsFolder;
@end

/// What a person does in it, by the buttons and fields that do it.
@interface MVDataPane (Acts)
/// The folder a pushed file goes in; "" for the top.
- (NSString *)chosenFolder;
/// The choice of the app's own container or one of its App Groups, and what a part's answer says of them.
- (NSPopUpButton *)containerChoice;
- (void)showContainers:(NSDictionary *)m;
/// For a test, as a person: real values shown or hidden; the key chosen set to `value`, or removed with none, past the
/// question a removal asks; a file of this Mac pushed into the folder chosen; a query run on the database chosen.
- (void)showReal:(BOOL)on;
- (void)setChosen:(nullable NSString *)value;
- (void)pushFile:(NSString *)file;
- (void)query:(NSString *)text;
/// A file a person picked to push, asked first where the app has one of its name in the folder chosen.
- (void)pushPicked:(NSString *)file;
- (void)realChosen:(id)sender;
- (void)queried:(id)sender;
- (void)save:(id)sender;
- (void)remove:(id)sender;
- (void)reveal:(id)sender;
- (void)pull:(id)sender;
- (void)push:(id)sender;
@end

NS_ASSUME_NONNULL_END
