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

/// The list's columns, each with its name in the window's language, its widths and what it sorts by.
void MVNetworkAddColumns(NSTableView *table);
/// Each column's least, most and width at the text size chosen, its width grown by `grown`: a width a person set grows as
/// its text did.
void MVNetworkSizeColumns(NSTableView *table, double grown);
/// Beside a request open in a narrow window the path has the room of what matters least there: the type, which the card
/// says too, goes, and the time is told to the second.
void MVNetworkNarrowColumns(NSTableView *table);
/// Before the table is squeezed to a narrow list's width: each column but the path to come to its own room there at once.
/// Set one at a time, each moved every cell after it, in every row held.
void MVNetworkReadyNarrow(NSTableView *table);
/// The least a narrow list takes, the same however its columns stand as it is asked.
double MVNetworkNarrowWide(NSTableView *table);
/// And as they were, by the widths taken before.
NSDictionary<NSString *, NSNumber *> *MVNetworkColumnWidths(NSTableView *table);
/// Widths kept at one text size, at one `grown` times as large.
NSDictionary<NSString *, NSNumber *> *MVNetworkGrownWidths(NSDictionary<NSString *, NSNumber *> *widths, double grown);
void MVNetworkWidenColumns(NSTableView *table, NSDictionary<NSString *, NSNumber *> *widths);
/// A request's host, with the port its address names, as its column and its group show it.
NSString *MVNetworkHostOf(MVRow *row);
/// What a request's type is kept by: its key and its address, as a new capture or a HAR numbers its own from 1.
NSString *MVNetworkTypeKey(MVRow *row);
/// What a row sorts by in a column: its figures as numbers, its words as words. `told` is the type its headers named.
id MVNetworkSortValue(MVRow *row, NSString *key, NSString *_Nullable told);
/// A cell of a column, made once and used again; and filled with a row's words as it stands now.
MVNetworkCell *MVNetworkMakeCell(NSString *key);
void MVNetworkFillCell(MVNetworkCell *cell, NSString *key, MVRow *row, NSString *_Nullable told, BOOL brief);
/// When a request began, by this Mac's clock: to the millisecond, or to the second where `brief`.
NSString *MVNetworkClock(NSString *_Nullable at, BOOL brief);

NS_ASSUME_NONNULL_END
