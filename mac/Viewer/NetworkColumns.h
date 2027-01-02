// The Network window's list for the files it is written in: its table's keys, its columns, and the words of each cell.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

/// The keys of the table view: Return opens the request chosen, Esc leaves it, and ⌘C copies its
/// address. An arrow to a side opens a group's row or closes the group a request is in, where the list has any.
@interface MVNetworkTableView : NSTableView
@property(nonatomic, copy, nullable) void (^onKey)(NSString *key);
@property(nonatomic, copy, nullable) BOOL (^onTurn)(BOOL open);
/// Whether a row stands on a band over others, and not on a stripe among them.
@property(nonatomic, copy, nullable) BOOL (^bands)(NSInteger row);
/// An arrow key moves what is chosen now, and no click does.
@property(nonatomic, readonly) BOOL moves;
@end

/// What a column's figures have past their end, in a request's row and in a group's; and how far in from the window's
/// edges the list's words stand, as the scope bar's parts over them and the card's beside them do. And how wide a mark
/// is there at the pane's own text size.
static const CGFloat MVNetworkFigureEnd = 4, MVNetworkEdge = 14, MVNetworkMarkWide = 14;

/// A group's row over its requests: its name, how many of them failed with the mark of it, and how many there are.
@interface MVNetworkGroupCell : NSTableCellView
- (void)show:(MVRow *)row;
@property(nonatomic, readonly) NSString *words;
/// A screen reader's press on it, which closes it or opens it.
@property(nonatomic, copy, nullable) void (^onPress)(NSString *name);
@end

/// The groups of a list, by their names, and which are closed over their requests. `narrowed`, all are open, and what
/// was closed is again after.
@interface MVNetworkGroups : NSObject
/// By what they are: each kind keeps what a person closed of it.
@property(nonatomic) MVNetworkGrouping grouping;
@property(nonatomic) BOOL narrowed;
@property(nonatomic, readonly) BOOL anyClosed, allClosed;
- (void)turn:(NSString *)name;
/// What was done on the device, by its number, for the rows of a list grouped by that; none where nothing is known of it,
/// as of a HAR's, whose requests then stand under no row.
@property(nonatomic, copy, nullable) NSDictionary *acts;
/// Whether it was closed.
- (BOOL)open:(NSString *)name;
- (void)closeAll:(BOOL)closed;
/// The requests under a row for each group, as `MVNetworkSplit` told them apart: the hosts by their names, against them
/// where `down`, and the endpoints in the order of `names`; and each one's requests as it has them, or none where it is
/// closed. What is of no group stands first, under none. A group's row counts the whole capture's of it where `counted`
/// has them, else what is listed.
- (NSArray<MVRow *> *)rowsOf:(NSDictionary<NSString *, NSArray<MVRow *> *> *)split named:(NSArray<NSString *> *)names counted:(NSArray<NSNumber *> *_Nullable (^NS_NOESCAPE)(NSString *name))counted down:(BOOL)down;
/// Every request of the rows last made, in their order, those under a closed group too.
@property(nonatomic, readonly) NSArray<MVRow *> *requests;
@end

/// What the list's groups are turned by: its own rows taken again, and a press on one.
@interface MVNetworkTable ()
@property(nonatomic, readonly) MVNetworkGroups *groups;
- (void)take:(NSArray<MVRow *> *)rows;
/// The place in `shown` of a row by its key.
- (NSUInteger)indexOfKey:(NSString *)key;
/// A cell filled with a row's words as they stand now.
- (void)fill:(MVNetworkCell *)cell key:(NSString *)key row:(MVRow *)row;
/// Each path leads with its host, as `needsHosts` said last.
@property(nonatomic) BOOL hosts;
@end
/// Where a request went, in a list that has no column for it.
@interface MVNetworkTable (Hosts)
/// Whether its rows went to more than one host with nothing in it to say which: no column, and no row over those of one.
@property(nonatomic, readonly) BOOL needsHosts;
/// Its paths set right as a column comes or goes, in the rows it holds; and the host of one, drawn before it or only heard.
- (void)leadPaths;
- (void)lead:(MVNetworkCell *)cell of:(MVRow *)row;
@end
@interface MVNetworkTable (Turned)
/// A press on a group's row closes it over its requests or opens it, and one with Option every group.
- (void)pressed:(nullable id)sender;
/// The groups of these requests opened: what is to be chosen or shown stands in the list. And whether any was closed,
/// for rows that are to be made again anyway.
- (void)reveal:(NSArray<NSString *> *)keys;
- (BOOL)opens:(NSArray<NSString *> *)keys;
/// Those of these keys that are listed chosen, the last added last, as the one a card shows; none where none is.
- (void)chooseKeys:(NSArray<NSString *> *)keys;
/// The name of the group a request stands under, as the list is grouped.
- (NSString *)groupOf:(MVRow *)row;
/// The closed group whose row the arrow keys came to.
@property(nonatomic, readonly, nullable) MVRow *head;
/// Opened, the first of its requests is chosen; and closed, the group the request chosen is in, whose row is.
- (BOOL)turnTo:(BOOL)open;
- (BOOL)bands:(NSInteger)at;
@end

/// When a request began and how long it took, both in milliseconds: no number where it does not say when, and `open`
/// while it is under way.
typedef struct {
  double at, ms;
  BOOL open;
} MVNetworkSpan;
MVNetworkSpan MVNetworkSpanOf(MVRow *row);

/// A request's bar in the column of times: where it stands in its cell, whether others ran at the same time, which a line
/// at the cell's edge joins it to, and whether it goes on past what is shown.
@interface MVNetworkSpanCell : MVNetworkCell
@property(nonatomic, readonly) NSRect bar;
@property(nonatomic, readonly) BOOL joined, open;
@end

/// When each request listed ran, on one scale, so that a bar twice as long took twice the time. By when they began, those
/// that ran at the same time stand where each began among them; in any other order all begin at the start.
NS_SWIFT_UI_ACTOR
@interface MVNetworkTimeline : NSObject
- (instancetype)initWithColumn:(NSTableColumn *)column;
/// The requests listed, worked out once a cell of them is filled: a list whose column is hidden costs nothing.
- (void)take:(NSArray<MVRow *> *)rows inOrder:(BOOL)inOrder;
- (void)fill:(MVNetworkSpanCell *)cell row:(MVRow *)row;
@end

/// The columns by the keys they sort by, in the order they stand at first; the list's width from which each stands in it
/// before a person chose, 0 in every list and less than none only once asked for; how wide it starts, both at the pane's
/// own text size; and whether it is one no person hides.
NSArray<NSString *> *MVNetworkColumnKeys(void);
double MVNetworkColumnRoom(NSString *key);
double MVNetworkColumnStart(NSString *key);
/// What stands before its words in a cell, in the first column of the list too.
double MVNetworkWordsIn(NSString *key);
/// Its name in the window's language: the table has more in one's heading.
NSString *MVNetworkColumnName(NSString *key);
BOOL MVNetworkColumnStays(NSString *key);
/// The list's columns, each with its name in the window's language, its widths and what it sorts by.
void MVNetworkAddColumns(NSTableView *table);
/// Those a person added, by their keys, and no other of them: what is new stands last.
void MVNetworkSetOwnColumns(NSTableView *table, NSArray<NSString *> *keys);
/// The columns' names over the rows: small and quiet, the one the list is sorted by in the main ink.
void MVNetworkNameColumns(NSTableView *table);
/// Each column's least, most and width at the text size chosen, its width grown by `grown`: a width a person set grows as
/// its text did.
void MVNetworkSizeColumns(NSTableView *table, double grown);
/// The width in which each of these rows' words in a column stand whole, a path's after its host where `hosts`.
double MVNetworkFitWide(NSTableColumn *column, NSArray<MVRow *> *rows, BOOL hosts, NSString *_Nullable (^told)(MVRow *row));
/// The host a request's path is led by where the list needs one: none where its words are no path.
NSString *_Nullable MVNetworkLeadHost(MVRow *row);
/// Whether a request has a mark in the list: one under way has none there, as its status says so.
BOOL MVNetworkMarked(MVRow *row);
/// A request's host, with the port its address names, as its column and its group show it.
NSString *MVNetworkHostOf(MVRow *row);
/// The endpoint a request is of, as the parent names it: `GET api.test/orders/{id}`. None for what has no address.
NSString *MVNetworkEndpointOf(MVRow *row);
/// What was done on the device as told before, by its number, with what a list tells of it now; the group a request is of
/// by that; and what its card says it came after, none where it came of its own.
NSDictionary *MVNetworkActsWith(NSDictionary *_Nullable before, id _Nullable told);
NSString *MVNetworkActKey(NSDictionary *_Nullable entry);
NSString *_Nullable MVNetworkCame(NSDictionary *entry, NSDictionary *_Nullable acts);
/// How long a request took, in milliseconds, and less than none while it is under way or where a rule ended it.
double MVNetworkOwnMs(MVRow *row);
/// What a request's type is kept by: its key and its address, as a new capture or a HAR numbers its own from 1.
NSString *MVNetworkTypeKey(MVRow *row);
/// A request's path, or what its row says where its address names none.
NSString *MVNetworkPathOf(MVRow *row);
/// The rows by what a column says of them, its figures as numbers and its words as words, those alike as each began.
/// `told` is the type a row's headers named, and in a column a person added what the parent told of it there.
NSArray<MVRow *> *MVNetworkSorted(NSArray<MVRow *> *rows, NSString *key, BOOL up, NSString *_Nullable (^told)(MVRow *row));
/// The rows told apart by a name each has, in their order, none a name of its own: each name as it came first, and under it
/// its rows.
NSArray<NSString *> *MVNetworkSplit(NSArray<MVRow *> *rows, NSString * (^nameOf)(MVRow *row), NSDictionary<NSString *, NSArray<MVRow *> *> *_Nonnull *_Nonnull split);
/// A cell of a column, made once and used again; and filled with a row's words as it stands now.
MVNetworkCell *MVNetworkMakeCell(NSString *key);
/// A group's figures stand under the columns they are of, and are drawn again as those move.
void MVNetworkDrawGroups(NSTableView *table);
void MVNetworkFillCell(MVNetworkCell *cell, NSString *key, MVRow *row, NSString *_Nullable told);
/// When a request began, by this Mac's clock: to the millisecond, or to a tenth of a second where `brief`.
NSString *MVNetworkClock(NSString *_Nullable at, BOOL brief);

NS_ASSUME_NONNULL_END
