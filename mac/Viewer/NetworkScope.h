// The scope bar over the Network window's list: which of the requests stand in it, by how they went and by what they
// are, how many that is, and how they stand. What narrows the list is kept apart from what shows it, so that a request
// is judged the same wherever it is asked.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

/// The problems of a list: all of them; those refused or lost, by HTTP or on their way; and those whose GraphQL answer
/// holds errors under a good status.
typedef NS_ENUM(NSInteger, MVNetworkFault) { MVNetworkFaultAny,
                                             MVNetworkFaultCarried,
                                             MVNetworkFaultInside };

/// What narrows the list beside a person's words: how a request went, one thing at a time or a few added together; one
/// method, status, type and host, each chosen or not; and the hosts hidden.
@interface MVNetworkNarrow : NSObject
@property(nonatomic) BOOL failed, mocked, paused, kept;
/// Which of the problems, where not all of them: a choice of its own that goes with `failed`, and sets it.
@property(nonatomic) MVNetworkFault fault;
/// What is chosen of each kind, by the kind: `method`, `status`, `type`, `host`.
@property(nonatomic, readonly) NSMutableDictionary<NSString *, NSString *> *chosen;
@property(nonatomic, readonly) NSMutableOrderedSet<NSString *> *hidden;
/// What a person asks of a request field by field, each as the parent takes it, and whether any one of them is enough.
@property(nonatomic, copy) NSArray<NSDictionary<NSString *, NSString *> *> *conditions;
@property(nonatomic) BOOL anyOf;
/// The time the list is narrowed to, `from` and `to` in ms since 1970, both of it: a stretch drawn on the line over it.
@property(nonatomic, copy, nullable) NSDictionary<NSString *, NSNumber *> *range;
/// All of that as it is asked of the parent, which alone judges a request by it: nil where nothing is asked.
@property(nonatomic, readonly, nullable) NSDictionary<NSString *, id> *where;
/// The requests of the list that fit, by their keys, as the parent last answered; nil while it has not. And the conditions
/// of `where` as they may be kept on this Mac, with no value a capture hides; nil while another `where` is asked.
@property(nonatomic, copy, nullable) NSSet<NSString *> *fits;
@property(nonatomic, copy, nullable) NSArray<NSDictionary<NSString *, NSString *> *> *safe;
/// Whether anything of it narrows; and whether anything does that the parent does not know of: it knows of all the
/// problems and of the conditions.
@property(nonatomic, readonly) BOOL on, apart;
/// Whether every request it may leave is listed, however many more the capture holds: those kept all are.
@property(nonatomic, readonly) BOOL known;
/// The one thing that narrows it, `failed` or a kind of `chosen`; none where nothing does, or more than one, or another.
@property(nonatomic, readonly, nullable) NSString *alone;
/// Whether a request stands in the list: its host and its type as the list has them, each read only where it is asked.
- (BOOL)takes:(MVRow *)row host:(NSString * (^)(void))host type:(NSString * (^)(void))type;
- (void)clear;
@end

/// The kinds a request is narrowed by, in the order their menus stand.
NSArray<NSString *> *MVNetworkKinds(void);
/// What a request is of a kind: `GET`, `404`, `json`, its host. And whether it is of a choice: a status is of its class too.
BOOL MVNetworkIsOf(NSString *kind, NSString *_Nullable said, NSString *choice);

/// A button of the scope bar: its mark, its words and how many there are, on a ground of its own while it is on.
@interface MVScopeChip : MVBarButton
+ (instancetype)chipNamed:(NSString *)name words:(NSString *)words tip:(NSString *)tip target:(id)target action:(SEL)action;
/// How many, after its words; its mark, and the hue of the mark and the words where it says that something is wrong.
@property(nonatomic, copy, nullable) NSString *count, *symbol;
@property(nonatomic, nullable) NSColor *hue;
/// What a press on it does, in a link's ink after what it says.
@property(nonatomic, copy, nullable) NSString *does;
@end

/// A button of the window's toolbar: a mark and its words in the main ink, and a figure after them in the quiet one. `brief`,
/// where the window has no room for the words, it is its mark and its figure alone.
@interface MVBarAct : MVScopeChip
+ (instancetype)actNamed:(NSString *)name symbol:(NSString *)symbol words:(NSString *)words target:(id)target action:(SEL)action;
@property(nonatomic) BOOL brief;
@end

/// A choice in the toolbar that draws its own mark and words, in a hue where what is chosen is worth one: AppKit fades a
/// pop-up's in a window behind others, which this one usually is, under what can be read.
@interface MVBarPopUp : NSPopUpButton
@property(nonatomic, copy, nullable) NSString *symbol;
@property(nonatomic, nullable) NSColor *hue;
@property(nonatomic) BOOL brief;
@end

@class MVFilterField, MVNetworkWhereBar;

/// A chip that opens a menu under itself: what is chosen in it stands in the chip's own words, with a mark that clears it.
@interface MVScopeMenu : MVScopeChip
+ (instancetype)menuNamed:(NSString *)name words:(NSString *)words tip:(NSString *)tip;
/// Filled as it opens, by its delegate. `NSButton` has a `menu` of its own, of the other button's click.
@property(nonatomic, readonly) NSMenu *list;
@property(nonatomic, copy) NSString *name;
@property(nonatomic, copy, nullable) NSString *choice;
@property(nonatomic, copy, nullable) void (^onClear)(void);
/// What a press opens in the menu's place, where it has none.
@property(nonatomic, copy, nullable) void (^onOpen)(void);
- (void)clear;
@end

/// The menus of the bar: one each for a request's method, status, type and host, made as each opens from the requests
/// listed, with how many of each there are.
@interface MVScopeKinds : NSObject <NSMenuDelegate>
- (instancetype)initWithFilter:(MVFilterField *)filter list:(MVNetworkTable *)list;
@property(nonatomic, readonly) NSArray<MVScopeMenu *> *menus;
/// The four in one, where the bar has no room for each: with the chips it had no room for either.
@property(nonatomic, readonly) MVScopeMenu *one;
@property(nonatomic) NSArray<MVScopeChip *> *away;
/// The host chosen is said beside the bar, in the sidebar: `one` does not say it too.
@property(nonatomic) BOOL hostSaid;
@property(nonatomic) NSArray<MVRow *> *rows;
/// How many of the capture's requests are listed, where that is not all of them.
@property(nonatomic) NSUInteger latest;
/// The row of conditions, which adds its own items at the end of each menu.
@property(nonatomic, weak, nullable) MVNetworkWhereBar *conditions;
@property(nonatomic, copy, nullable) void (^onChange)(void);
- (void)showChosen;
@end

/// The bar: All, Problems, and Answered by a Rule, Paused and Pinned while there are any; the menus of what a request
/// is; at its end the hosts hidden, Compare while two are chosen, how many stand in the list, and the menu that groups
/// and sorts it.
@interface MVNetworkScope : NSView
- (instancetype)initWithFilter:(MVFilterField *)filter list:(MVNetworkTable *)list;
/// A deed of the pane's own, by its name: `networkByNone`, `networkCompare`.
@property(nonatomic, copy, nullable) void (^onAct)(NSString *name);
/// The requests all of it is counted of, how many the whole capture has, how many of them are problems and how many of
/// those by their GraphQL errors alone, and how many are listed where that is not all.
- (void)count:(NSArray<MVRow *> *)rows total:(NSUInteger)total failed:(NSUInteger)failed inside:(NSUInteger)inside latest:(NSUInteger)latest;
/// How many problems there are of a kind.
- (NSUInteger)countOf:(MVNetworkFault)fault;
/// How many stand in the list, in few words, and all of it said, under the pointer and to a screen reader.
- (void)say:(nullable NSString *)few whole:(nullable NSString *)whole;
/// Whether two are chosen to be compared, and why they cannot be.
- (void)compares:(BOOL)two whyOff:(nullable NSString *)why;
/// How many there are of each chip's, by its name, and of each kind of problem, by its row's in the sidebar; beside the sidebar, which says them, the bar is Filter and Group.
@property(nonatomic, readonly) NSDictionary<NSString *, NSNumber *> *counts;
@property(nonatomic) BOOL light;
/// The requests a row of the sidebar is for alone: of one chip, by its name, or to one host; every one where both are nil.
- (void)showOnly:(nullable NSString *)chip host:(nullable NSString *)host;
- (void)hide:(BOOL)hides hosts:(NSArray<NSString *> *)hosts;
/// The row of conditions under it; and the menu that it is asked from, in sight.
@property(nonatomic, weak, nullable) MVNetworkWhereBar *conditions;
@property(nonatomic, readonly) NSView *asking;
/// How the list is grouped, as its menu says; and that menu, which the pane fills.
@property(nonatomic) MVNetworkGrouping grouping;
@property(nonatomic, readonly) NSMenu *arranging;
@end

NS_ASSUME_NONNULL_END
