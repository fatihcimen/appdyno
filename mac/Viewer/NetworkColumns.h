// The Network window's list for the files it is written in: its table's keys, its columns, and the words of each cell.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

/// The keys of the table view: Return opens the request chosen, Esc leaves it, and ⌘C copies its
/// address.
@interface MVNetworkTableView : NSTableView
@property(nonatomic, copy, nullable) void (^onKey)(NSString *key);
@end

/// A host's row over its requests: its name, how many of them failed with the mark of it, and how many there are.
@interface MVNetworkGroupCell : NSTableCellView
- (void)show:(MVRow *)row;
@property(nonatomic, readonly) NSString *words;
/// A screen reader's press on it, which closes it or opens it.
@property(nonatomic, copy, nullable) void (^onPress)(NSString *host);
@end
/// A host's row, which is no request: its name, its counts, and the words a screen reader has of it.
MVRow *MVNetworkGroupRow(NSString *host, NSUInteger count, NSUInteger failed);

/// The hosts of a list grouped by them, and which are closed over their requests. `narrowed`, all are open, and what was
/// closed is again after.
@interface MVNetworkHosts : NSObject
@property(nonatomic) BOOL narrowed;
@property(nonatomic, readonly) BOOL anyClosed, allClosed;
- (void)turn:(NSString *)host;
/// Whether it was closed.
- (BOOL)open:(NSString *)host;
- (void)closeAll:(BOOL)closed;
/// The requests under a row for each host: the hosts by their names, against them where `down`, and each host's requests
/// as `rows` has them, or none where it is closed. What went to no host stands first, under none. A host's row counts
/// the whole capture's of it where `counts` has them, else what is listed. `all` is every request in that order, those
/// under a closed host too.
- (NSArray<MVRow *> *)rowsOf:(NSArray<MVRow *> *)rows by:(NSString * (^)(MVRow *row))hostOf counts:(nullable NSDictionary<NSString *, NSArray<NSNumber *> *> *)counts down:(BOOL)down all:(NSArray<MVRow *> *_Nonnull *_Nonnull)all;
@end

/// What the list's hosts are turned by: its own rows taken again, and a press on one.
@interface MVNetworkTable ()
@property(nonatomic, readonly) MVNetworkHosts *groups;
- (void)take:(NSArray<MVRow *> *)rows;
@end
@interface MVNetworkTable (Turned)
/// A press on a host's row closes it over its requests or opens it, and one with Option every host.
- (void)pressed:(nullable id)sender;
/// The hosts of these requests opened: what is to be chosen or shown stands in the list.
- (void)reveal:(NSArray<NSString *> *)keys;
@end

/// Where a column shows before a person chose: in every list, in a wide one, or once asked for.
typedef NS_ENUM(NSInteger, MVNetworkColumnShow) { MVNetworkColumnAlways,
                                                  MVNetworkColumnWide,
                                                  MVNetworkColumnAsked };

/// The columns by the keys they sort by, in the order they stand at first; where each shows, how wide it starts at the
/// pane's own text size, and whether it is one no person hides.
NSArray<NSString *> *MVNetworkColumnKeys(void);
MVNetworkColumnShow MVNetworkColumnShows(NSString *key);
double MVNetworkColumnStart(NSString *key);
BOOL MVNetworkColumnStays(NSString *key);
/// The list's columns, each with its name in the window's language, its widths and what it sorts by.
void MVNetworkAddColumns(NSTableView *table);
/// The columns' names over the rows: small and quiet, the one the list is sorted by in the main ink.
void MVNetworkNameColumns(NSTableView *table);
/// Each column's least, most and width at the text size chosen, its width grown by `grown`: a width a person set grows as
/// its text did.
void MVNetworkSizeColumns(NSTableView *table, double grown);
/// The width in which each of these rows' words in a column stand whole.
double MVNetworkFitWide(NSTableColumn *column, NSArray<MVRow *> *rows, NSString *_Nullable (^told)(MVRow *row));
/// A request's host, with the port its address names, as its column and its group show it.
NSString *MVNetworkHostOf(MVRow *row);
/// What a request's type is kept by: its key and its address, as a new capture or a HAR numbers its own from 1.
NSString *MVNetworkTypeKey(MVRow *row);
/// What a row sorts by in a column: its figures as numbers, its words as words. `told` is the type its headers named.
id MVNetworkSortValue(MVRow *row, NSString *key, NSString *_Nullable told);
/// A cell of a column, made once and used again; and filled with a row's words as it stands now.
MVNetworkCell *MVNetworkMakeCell(NSString *key);
void MVNetworkFillCell(MVNetworkCell *cell, NSString *key, MVRow *row, NSString *_Nullable told);
/// When a request began, by this Mac's clock: to the millisecond, or to a tenth of a second where `brief`.
NSString *MVNetworkClock(NSString *_Nullable at, BOOL brief);

NS_ASSUME_NONNULL_END
