// The Network window's list for the files it is written in: its table's keys, its columns, and the words of each cell.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

/// The keys of the table view: Return opens the request chosen, Esc leaves it.
@interface MVNetworkTableView : NSTableView
@property(nonatomic, copy, nullable) void (^onKey)(NSString *key);
@end

/// The list's columns, each with its name in the window's language, its widths and what it sorts by.
void MVNetworkAddColumns(NSTableView *table);
/// A request's host, with the port its address names, as its column and its group show it.
NSString *MVNetworkHostOf(MVRow *row);
/// What a request's type is kept by: its key and its address, as a new capture or a HAR numbers its own from 1.
NSString *MVNetworkTypeKey(MVRow *row);
/// What a row sorts by in a column: its figures as numbers, its words as words. `told` is the type its headers named.
id MVNetworkSortValue(MVRow *row, NSString *key, NSString *_Nullable told);
/// A cell of a column, made once and used again; and filled with a row's words as it stands now.
MVNetworkCell *MVNetworkMakeCell(NSString *key);
void MVNetworkFillCell(MVNetworkCell *cell, NSString *key, MVRow *row, NSString *_Nullable told);

NS_ASSUME_NONNULL_END
