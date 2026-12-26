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
typedef NS_CLOSED_ENUM(NSInteger, MVDataPart) { MVDataFiles,
                                                MVDataPrefs,
                                                MVDataSql };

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

/// What a person does in it, by the buttons and fields that do it.
@interface MVDataPane (Acts)
/// For a test, as a person: real values shown or hidden; the key chosen set to `value`, or removed with none, past the
/// question a removal asks; a file of this Mac pushed into the folder chosen; a query run on the database chosen.
- (void)showReal:(BOOL)on;
- (void)setChosen:(nullable NSString *)value;
- (void)pushFile:(NSString *)file;
- (void)query:(NSString *)text;
/// A file a person picked to push, asked first where the app has one of its name in the folder chosen.
- (void)pushPicked:(NSString *)file;
/// A double-click on a folder, a preferences file or a database opens or closes it, as its triangle does.
- (void)openRow:(nullable id)sender;
- (void)remove:(nullable id)sender;
@end

NS_ASSUME_NONNULL_END
