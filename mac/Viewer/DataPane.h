// The Inspector's Data pane: the files, preferences and databases of the app it shows, as `transfer_files` reads them, a
// file's preview, a preference set or removed as the person's own, and a file pulled to the Desktop or pushed in.
#import "Inspector.h"

NS_ASSUME_NONNULL_BEGIN

/// The parts of the pane, by the index its sections stand in.
typedef NS_ENUM(NSInteger, MVDataPart) { MVDataFiles,
                                         MVDataPrefs,
                                         MVDataSql };

/// The rows of a tree of files: each entry the parent lists, under folders that are all open, indented by how deep it
/// stands, a folder with what its files come to.
NSArray<MVRow *> *MVDataTreeRows(NSArray<NSDictionary *> *entries, NSSet<NSString *> *open);

@interface MVDataPane : NSView <MVWatches>
/// The part shown, and a part chosen as a person chooses its section.
@property(nonatomic, readonly) MVDataPart part;
- (void)choosePart:(MVDataPart)part;
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
/// What it says of the app and of the last thing done, and what its preview shows.
@property(nonatomic, readonly) NSString *said, *preview;
/// Real values show: a person's choice, held while the pane shows and never kept.
@property(nonatomic, readonly) BOOL real;
/// A row chosen by its key, as a click chooses it: a folder opens or closes, a file or a table shows, a key is to edit.
- (void)choose:(NSString *)key;
/// For a test, as a person: real values shown or hidden; the key chosen set to `value`, or removed with none, past the
/// question a removal asks; a file of this Mac pushed into the folder chosen; a query run on the database chosen.
- (void)showReal:(BOOL)on;
- (void)setChosen:(nullable NSString *)value;
- (void)pushFile:(NSString *)file;
- (void)query:(NSString *)text;
/// Reveal in Finder opens Finder; off, for a test, what it would show is only kept.
@property(nonatomic) BOOL reveals;
@property(nonatomic, readonly, nullable) NSString *revealed;
@end

NS_ASSUME_NONNULL_END
