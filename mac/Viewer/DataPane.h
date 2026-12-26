// The Inspector's Data pane: the files, preferences and databases of the app it shows, as `transfer_files` reads them, a
// file's preview, a preference set or removed as the person's own, and a file pulled to the Desktop or pushed in.
#import "DataGrid.h"
#import "EmptyState.h"
#import "Inspector.h"
#import "Outline.h"
#import "PaneHead.h"
#import "Place.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

/// The parts of the pane, by the index its sections stand in.
typedef NS_ENUM(NSInteger, MVDataPart) { MVDataFiles,
                                         MVDataPrefs,
                                         MVDataSql };

/// The rows of a tree of files: each entry the parent lists under the folder it stands in, a folder with what its files
/// come to.
NSArray<MVOutlineRow *> *MVDataTree(NSArray<NSDictionary *> *entries);
/// Each preferences file over its keys, then what is not read; each database over its tables; from what the parent told.
NSArray<MVOutlineRow *> *MVDataPrefRows(NSDictionary *_Nullable told);
NSArray<MVOutlineRow *> *MVDataSqlRows(NSDictionary *_Nullable told);
/// A table's rows as a person counts them: one is a row.
NSString *MVDataRowsOf(NSDictionary *table);

/// Its head says whose data it shows, with Refresh to read the part shown again, and what an act came to, or why not,
/// in the band under it; Save and Set stand at its foot.
@interface MVDataPane : NSView <MVWatches, MVHeaded>
/// The part shown, and a part chosen as a person chooses its section.
@property(nonatomic, readonly) MVDataPart part;
- (void)choosePart:(MVDataPart)part;
/// The rows on the outline's lines now, open or not.
@property(nonatomic, readonly) NSArray<MVOutlineRow *> *rows;
/// What its head says of the app, and what its preview shows.
@property(nonatomic, readonly) NSString *said, *preview;
/// Real values show: a person's choice, held while the pane shows and never kept.
@property(nonatomic, readonly) BOOL real;
/// A row chosen by its key, as a click chooses it: a file or a table shows, a key is to edit, and a folder or a database
/// is what Save, Add File and a query act on.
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
  MVSegments *_sections;
  MVOutline *_tree;
  /// What filters the part shown; and in the outline's place, in a room of its own, that the part is being read, why it is
  /// not, or that no row holds what is sought.
  NSSearchField *_search;
  MVEmptyState *_none;
  NSView *_room;
  /// A table's rows or a query's, under their columns, with how many and Copy as CSV under them.
  MVDataGrid *_grid;
  NSView *_gridPart;
  NSTextField *_gridNote;
  /// Under Value: that a write quits the app first.
  NSTextField *_writes;
  NSTextView *_text;
  NSView *_card, *_fileButtons, *_editRow;
  NSImageView *_picture;
  NSTextField *_value, *_query;
  NSButton *_reveal, *_realBox, *_pull, *_push;
  /// What to choose, quiet in the preview while nothing is.
  NSTextField *_hint;
  NSDictionary *_told[3];
  /// The preferences files and databases opened as first told: one a person closes stays closed.
  NSMutableSet<NSString *> *_opened;
  NSString *_chosen, *_app, *_appName;
  /// The app's own container and each of its App Groups, shown where it has any.
  NSPopUpButton *_containers;
  /// The least the list, the card's text, the picture and the grid keep in a short window: three rows, a line, the head
  /// and a row.
  NSLayoutConstraint *_floors[4];
  /// The app's data is one the device lets no one read: the pane says so, and shows nothing a person could not use.
  BOOL _shut;
}
/// The part shown, asked of the parent again; and the text its card shows.
- (void)ask;
- (void)showText:(NSString *)text;
/// Save and Add File say what they take and where they put it, as the choice changes.
- (void)nameTargets;
/// The path is a folder of the tree, as the parent last told it.
- (BOOL)isFolder:(NSString *)path;
/// The row chosen is a folder of the tree.
@property(nonatomic, readonly) BOOL chosenIsFolder;
/// The part's rows, from what the parent last told of it.
- (void)list;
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
/// The part shown filtered by the search's words, and the rows shown copied as CSV.
- (void)searched:(id)sender;
- (void)showFound;
- (void)copyCSV:(id)sender;
/// A double-click on a folder, a preferences file or a database opens or closes it, as its triangle does.
- (void)openRow:(nullable id)sender;
/// The grid, Copy as CSV under it; and Value's row, with what a write does under it.
- (NSView *)gridPart;
- (NSView *)editRow;
- (void)queried:(id)sender;
- (void)save:(id)sender;
- (void)remove:(id)sender;
- (void)reveal:(id)sender;
- (void)pull:(id)sender;
- (void)push:(id)sender;
@end

NS_ASSUME_NONNULL_END
