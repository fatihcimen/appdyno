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
@end
/// A host's row, which is no request: its name, its counts, and the words a screen reader has of it.
MVRow *MVNetworkGroupRow(NSString *host, NSUInteger count, NSUInteger failed);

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
