// The Network pane and what it is made of: the side of it in the Inspector, the window of its own it stands in, its
// table of requests, the card that opens one and what it asks before a stop.
#import "Inspector.h"
#import "NetworkRules.h"

NS_ASSUME_NONNULL_BEGIN

/// How the list is grouped: not at all, as at first, or under a row for each host, each endpoint, or each thing done on
/// the device before the requests.
typedef NS_ENUM(NSInteger, MVNetworkGrouping) { MVNetworkGroupingNone,
                                                MVNetworkGroupingHost,
                                                MVNetworkGroupingEndpoint,
                                                MVNetworkGroupingAct };

/// Plain HTTP text shared by the rule and pause editors. The caller sizes the enclosing view.
NSTextView *MVNetworkEditor(NSString *label, NSString *identifier, NSView *_Nonnull __strong *_Nonnull well);

/// A request's row in the pane's list, and one still under way as that; its figures in a line; and the key a person's
/// choice of it is kept by.
MVRow *MVNetworkRow(NSDictionary *entry, NSUInteger at);
/// An address as the parent writes it, `•••` where a value is hidden, for NSURL to read: what no address may hold is
/// escaped, as a Mac below 14 does not do by itself and takes the whole for no address.
NSString *MVNetworkPlain(id _Nullable address);
NSString *MVNetworkFigures(NSDictionary *entry);
/// What a row says after its path to tell it from others of the same: its GraphQL operation, or what of its query differs;
/// the errors inside an answer whose status is good; and why one never had an answer.
NSString *_Nullable MVNetworkAside(NSDictionary *entry);
NSString *MVNetworkKey(NSDictionary *entry, NSUInteger at);
/// Where the request of a key stands in a list, by its number and not by its number written out: a list of thousands is
/// looked through several times for each request a person opens.
NSUInteger MVNetworkPlaceOf(NSArray<NSDictionary *> *entries, NSString *_Nullable key);
/// The words a person typed, each as rows are matched by it.
NSArray<NSString *> *MVNetworkWords(NSString *typed);
/// How many of the rows are problems; and how many of those by their GraphQL errors alone.
NSUInteger MVNetworkBad(NSArray<MVRow *> *rows);
NSUInteger MVNetworkInsides(NSArray<MVRow *> *rows);
/// How many of the rows are under way.
NSUInteger MVNetworkUnderWay(NSArray<MVRow *> *rows);
/// Whether a request is a problem, as one painted red is: refused by its server, lost on its way, or answered with GraphQL
/// errors; and not where a rule, a person or the throttle gave it that end. The parent counts a capture by the same rule.
BOOL MVNetworkProblem(NSDictionary *entry);
/// Whether it is one by its GraphQL errors alone: its status is good, and part of its answer may be.
BOOL MVNetworkInside(NSDictionary *entry);
/// Whether its server answered it and nothing went wrong, by no rule's, person's or throttle's doing: what one that is a
/// problem is set beside.
BOOL MVNetworkWorked(NSDictionary *entry);
/// Whether its answer began, so that it has a status, and then broke off: on its way or by a rule that cuts it, and not as
/// the app let go of it. A stream that ended is none.
BOOL MVNetworkBroke(NSDictionary *entry);
/// Whether a rule answered, failed, changed or sent it elsewhere, as its purple mark says; and whether one holds it now.
BOOL MVNetworkByRule(NSDictionary *_Nullable entry);
BOOL MVNetworkPaused(NSDictionary *_Nullable entry);
/// The hue of a status that is more than a figure: what failed, what a rule answered, what waits for a person; none for
/// the rest. And a method's ink, blue where it writes.
NSColor *_Nullable MVNetworkStatusHue(NSDictionary *entry);
NSColor *MVNetworkMethodInk(NSString *_Nullable method);
/// How long and how much, as a person reads them: ms, then seconds, then minutes; B, KB, MB to three figures.
NSString *MVNetworkTook(double ms);
NSString *MVNetworkSize(double bytes);
/// A request's phases as the session measured them, each a name here, its milliseconds and its key; and what it says of its connection.
NSArray<NSArray *> *MVNetworkPhases(NSDictionary *timings);
NSString *MVNetworkConnection(NSDictionary *timings);
/// Why a request's detail has no headers and bodies, where it has none.
NSString *_Nullable MVNetworkNotKept(NSDictionary *detail);
/// What came back of a request, by the facts its card is drawn from: its answer whole, its answer begun and cut off,
/// nothing before it ended, no server reached, or ended by a rule or the throttle before an answer.
typedef NS_ENUM(NSInteger, MVNetworkEnd) { MVNetworkEndWhole,
                                           MVNetworkEndCut,
                                           MVNetworkEndNothing,
                                           MVNetworkEndUnreached,
                                           MVNetworkEndByRule };
MVNetworkEnd MVNetworkEndOf(NSDictionary *entry);
/// One request whole as text, from the parts the parent gives, each part named in the Mac's language.
NSString *MVNetworkDetailText(NSDictionary *detail);

/// A cell of the Network window's list, which draws its words itself: a screen of rows whose cells were fields of their
/// own held the main thread past 100 ms as a HAR of thousands first showed. Each column's cell keeps its alignment, its
/// cut and its mark's room; a row chosen in a window in front has its words in the selection's own colour.
@interface MVNetworkCell : NSTableCellView <MVFitsWords>
- (instancetype)initWithKey:(NSString *)key font:(NSFont *)font alignment:(NSTextAlignment)alignment cut:(NSLineBreakMode)cut marked:(BOOL)marked;
- (void)showWords:(NSString *)words ink:(NSColor *)ink font:(NSFont *)font mark:(nullable NSImage *)mark;
@property(nonatomic, readonly, copy) NSString *words;
@property(nonatomic, readonly) NSFont *font;
@property(nonatomic, readonly, nullable) NSImage *mark;
/// What stands after its words in quiet ink, whole while they have the room, and in no more than its part where not.
@property(nonatomic, copy, nullable) NSString *aside;
/// What a request asked, right after its path in quiet ink, in no more room than the path leaves it.
@property(nonatomic, copy, nullable) NSString *query;
/// How many letters its words begin with that only lead to the rest, as `/v2/` does: those are in quiet ink too.
@property(nonatomic) NSUInteger lead;
/// Where it went, in quiet ink right before its path, in a list that shows it nowhere else: cut with the path.
@property(nonatomic, copy, nullable) NSString *host;
/// Where it went, for a screen reader alone, in a list narrowed to that one host: a person sees it over the list.
@property(nonatomic, copy, nullable) NSString *heardHost;
/// Words its server sent where the window's own stand, which the column may cut as it cuts an address.
@property(nonatomic) BOOL theirs;
/// A cross after its words, heard as cut off: a status whose answer began and broke.
@property(nonatomic) BOOL broken;
/// Its words on a small ground of their own hue, for a status that is more than a figure; an outline on a row chosen.
@property(nonatomic) BOOL chip;
/// The mark of a request a person keeps, at the end of its path.
@property(nonatomic) BOOL kept;
/// The sign of a person's note on it, before that mark.
@property(nonatomic) BOOL noted;
@property(nonatomic, readonly) NSColor *ink;
@end

/// A row of it, which draws its cells again as it is chosen: in a window behind others the selection is grey, where the
/// hues are too faint, and no cell is told.
@interface MVNetworkRowView : NSTableRowView
/// The rule open would take this request.
@property(nonatomic) BOOL taken;
/// The colour a person marked it with, on all of its ground and at its start.
@property(nonatomic, nullable) NSColor *hue;
/// What a screen reader has of the row, and how it stands.
- (void)wear:(MVRow *)row taken:(BOOL)taken;
/// What a screen reader is offered to do to it, asked for as it asks: made with each row, it was a part of every pass that
/// listed rows, for the few who hear them.
@property(nonatomic, copy, nullable) NSArray<NSAccessibilityCustomAction *> * (^offers)(void);
@end

/// The Network window's requests, a row to each, in columns a person sorts by: the same few calls a list takes, so that
/// the pane chooses, reads and menus its rows as it did one.
@interface MVNetworkTable : NSScrollView <NSTableViewDataSource, NSTableViewDelegate>
/// The requests it lists, in the order they stand: sorted as the table is, under a row for each group where grouped,
/// which is none of these.
@property(nonatomic, copy) NSArray<MVRow *> *rows;
@property(nonatomic) MVNetworkGrouping grouping;
/// Each host's requests and each endpoint's, as the parent counted the whole capture's: a group's row says those where
/// set, and what is listed of it where not, as a list a person narrowed has it.
@property(nonatomic, copy, nullable) NSDictionary *counts;
/// Narrowed to one host, which the sidebar or the bar over the list says, taken with the next rows: none of its own says
/// it again, neither in a column nor before its path.
@property(nonatomic) BOOL oneHost;
/// Every row as the table stands, the groups' among them.
@property(nonatomic, readonly) NSArray<MVRow *> *shown;
@property(nonatomic, copy, nullable) void (^onSelect)(MVRow *_Nullable row);
/// `open` for Return or a double click, `escape`, `delete`.
@property(nonatomic, copy, nullable) void (^onKey)(NSString *key);
@property(nonatomic, copy, nullable) NSArray<NSAccessibilityCustomAction *> * (^rowActions)(MVRow *row);
@property(nonatomic, nullable) NSMenu *rowMenu;
@property(nonatomic, readonly, nullable) NSString *clickedKey;
@property(nonatomic, readonly, nullable) MVRow *selected;
/// Every row chosen, by its key, in the order they stand: a person chooses two to compare them.
@property(nonatomic, readonly) NSArray<NSString *> *selectedKeys;
- (void)selectKeys:(NSArray<NSString *> *)keys;
@property(nonatomic, readonly) NSTableView *tableView;
/// The least a narrow list takes with every column of it in sight; and the menu of its columns' names.
@property(nonatomic, readonly) double leastWide;
/// It took the text size chosen, at which its columns need more room, or less.
@property(nonatomic, copy, nullable) void (^onSize)(void);
@property(nonatomic, readonly) NSMenu *columnMenu;
/// The column the rows are sorted by, by its key: `at` as each began, `host`, `status` and the rest.
@property(nonatomic, readonly) NSString *sortKey;
/// By a column, the way a first click on its name sorts: the longest and the largest first, and the rest from their least.
- (void)sortBy:(NSString *)key;
- (void)selectKey:(nullable NSString *)key;
/// The requests a rule open would take, by their keys, each with a bar in a rule's colour at its row's start: a row made
/// or read again takes its own, and who sets them marks those that stand.
@property(nonatomic, copy, nullable) NSSet<NSString *> *taken;
/// A request's type, as its column says it.
- (NSString *)typeOf:(MVRow *)row;
/// What came back is of this content type, as its headers said once read.
- (void)setType:(NSString *)type ofKey:(NSString *)key;
@end
/// What of it is in sight, a request by its place in `rows`: its group is opened first where it is closed.
@interface MVNetworkTable (Places)
- (void)showSelected;
- (void)showRow:(NSUInteger)at;
- (NSPoint)pointOfRow:(NSUInteger)at;
- (void)scrollToEnd;
@end
/// Its groups, each closed over its requests or open.
@interface MVNetworkTable (Groups)
/// Whether a person's words or the scope bar narrow the list: no group is closed over what was looked for.
@property(nonatomic) BOOL narrowed;
@property(nonatomic, readonly) BOOL allClosed;
- (void)closeAll:(BOOL)closed;
- (void)turnGroup:(NSString *)name;
@end
/// A request's kind in its usual short name: `json`, `png`, a socket; from the content type its headers told where read,
/// and `theirs` where it is no name of the window's own but the last part of a type the server named. The window's own
/// names, which the list's column has the room for, in the window's language.
NSString *MVNetworkTypeOf(NSDictionary *entry, NSString *_Nullable told, BOOL *_Nullable theirs);
NSArray<NSString *> *MVNetworkTypeWords(void);

/// What can be done to one request, written once: each by the name the parent takes it by, in a person's order. A
/// menu of them, each item named by its deed with its words and its key, aimed at `target`; a deed's words, as a copy
/// made with real values says it; and an item of such a menu set to say so, on where `allowed`.
NSArray<NSString *> *MVNetworkDeedNames(void);
NSMenu *MVNetworkDeedsMenu(NSString *title, id _Nullable target, SEL action);
NSString *MVNetworkDeedTitle(NSString *name, BOOL real);
/// Whether it copies a request as code that makes it again.
BOOL MVNetworkCopies(NSString *name);
BOOL MVNetworkDeedValid(NSMenuItem *item, NSString *_Nullable whyOff, BOOL real);
/// The Network window's own items in a menu bar while it is key, and out of it as it is not: the Network menu, of each
/// deed aimed at `target`, which takes `deedChosen:`, `menuChosen:` and `fileChosen:`, then More's and a JSON tree's
/// copies; and in File, Save HAR….
void MVNetworkMenuJoin(NSMenu *bar, id target);
void MVNetworkMenuLeave(NSMenu *bar);
/// The pane's More, for the whole capture: Clear List and Show Real Values, each sending `menuChosen:`.
NSArray<NSMenuItem *> *MVNetworkMoreItems(id target);
/// How the list may be grouped, what closes every group or opens it again, and what it may be sorted by, put in the menu
/// over the list, as the menu bar has them; and a way of grouping by the name of its item.
void MVNetworkArrange(NSMenu *menu, id target);
NSString *MVNetworkGroupingName(MVNetworkGrouping grouping);
/// What the window's toolbar has, by its name there, as an item of a menu: a deed, sending `menuChosen:`, or a menu of
/// what may be chosen, which `target` fills as it opens.
NSMenuItem *MVNetworkBarItem(NSString *name, id target);

/// A socket's or a stream's messages as the parent gives them: each with when, which way, what and how long, then its
/// text; how many there are and match; and why there are none to show.
NSAttributedString *MVNetworkMessagesText(NSArray *messages);
NSString *MVNetworkMessagesCount(NSDictionary *said);
NSString *_Nullable MVNetworkMessagesNone(NSDictionary *_Nullable said, NSDictionary *entry, BOOL live);

@class MVCardChanges;
/// One request on a card: how it ended and what there is to do with it, its address, how its time was spent, and its
/// headers, what it sent and what came back, one at a time.
@interface MVNetworkDetailView : NSView
/// The request as the list has it, shown at once; `reading` while its parts are asked for.
- (void)showEntry:(NSDictionary *)entry reading:(BOOL)reading;
/// Its parts, as the parent gives them.
- (void)showParts:(NSDictionary *)parts;
/// Its parts gone from it, and what was said of it beside another: real values, turned off or gone with their capture.
- (void)forgetParts;
/// A capture runs, so that the request can be copied and mocked; and real values show.
@property(nonatomic) BOOL live, real;
/// Why it has no headers and bodies to show, where the pane knows: the capture ended, or was started without them.
@property(nonatomic, copy, nullable) NSString *why;
/// Why what acts on it is off, where not that the capture ended; and the request forgotten, as another source's come.
@property(nonatomic, copy, nullable) NSString *offWhy;
- (void)forget;
/// A deed of its head was chosen, by its name, or its messages are asked for: `networkCurl`, `networkMessages`.
@property(nonatomic, copy, nullable) void (^onAct)(NSString *name);
/// What a person does with a value of a body it shows: `networkOnlyValue` with the value itself, `networkMockFrom` with
/// its path; and `networkAnswerLike` with the key of a request whose answer a rule is to give this one.
@property(nonatomic, copy, nullable) void (^onValue)(NSString *name, NSString *said);
/// What a person makes of one field of the request, by the name of what is made of it: `networkWhere`, a condition of the
/// list. The field is as a condition is of it: `header` or `json`, its name or its path, and its value where that shows.
@property(nonatomic, copy, nullable) void (^onField)(NSString *name, NSDictionary<NSString *, NSString *> *field);
/// The words the list was searched by, which the find of a body begins with.
@property(nonatomic, copy, nullable) NSString *listWords;
/// Why a deed of its head does not act on the request it shows now, as the pane says; nil where it does.
@property(nonatomic, copy, nullable) NSString *_Nullable (^whyOff)(NSString *name);
/// What its editors send, as the parent takes it; and a new request was sent or cancelled.
@property(nonatomic, copy, nullable) void (^onHeld)(NSDictionary *control);
@property(nonatomic, copy, nullable) void (^onWritten)(void);
/// The tab that shows, by its page's name; set, the one the next request opens on. And the next tab, or the one before.
@property(nonatomic, copy) NSString *tab;
/// The one a person chose last, which may have nothing of the request that shows.
@property(nonatomic, readonly) NSString *lastTab;
- (void)stepTab:(NSInteger)places;
/// The request beside an earlier one, told whom it can be compared with before it is shown; and what differs of two.
@property(nonatomic, readonly) MVCardChanges *changes;
- (void)showCompare:(NSDictionary *)compared;
/// Changes opened, as a press on its tab opens it; and for this request alone, the next one opening where a person was.
- (void)openChanges;
- (void)peekChanges;
/// It has tabs to go between: a request, and not one held or edited in their place.
@property(nonatomic, readonly) BOOL tabs;
/// What of the request holds the words the list was searched by, as the parent names it: the next request opens there.
@property(nonatomic, copy, nullable) NSString *foundIn;
/// All it holds as text; its head; and what its well shows.
@property(nonatomic, readonly) NSString *text, *head, *shown;
/// A socket's or a stream's messages, as the parent gives them for the request shown; and the words they are sought by.
- (void)showMessages:(NSDictionary *)said;
@property(nonatomic, readonly) NSString *messageWords;
/// Edit's find in the page that shows, by a text finder's action, or in the messages; and whether one would find there.
- (void)find:(NSTextFinderAction)action;
- (BOOL)finds:(NSTextFinderAction)action;
@end

/// The editor that stands in the card's place: of a request a rule holds, of one sent again, and of a new one.
@interface MVNetworkDetailView (Edits)
/// The parts of a request a rule holds, as the parent gives them, to edit; and those of one to send again from this Mac,
/// whose editor opens on them.
- (void)showHeld:(NSDictionary *)held;
- (void)showRepeat:(NSDictionary *)form;
/// A new request, its address begun with `address`; and left for another request, what was written kept.
- (void)showNew:(NSString *)address;
- (void)leaveNew;
@property(nonatomic, readonly) BOOL writes;
/// The parent answered what its editor sent: sent, it closes; refused, it says why and stands as it was typed. NO where
/// the answer is to another act.
- (BOOL)editorAnswered:(NSDictionary *)answer;
@end

/// The app's requests as `capture_network` gives them, the ways this device has to see them, and what a person needs
/// where none. By the probe it also keeps headers and bodies, holds rules and slows the app's network.
@interface MVNetworkPane : NSView <MVWatches>
@property(nonatomic, readonly) MVAnswerView *answer;
/// The requests listed, in the order they stand.
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
/// What it says of the capture, and of the request chosen.
@property(nonatomic, readonly) NSString *said, *detail;
/// What it says under the filter: that it lists the latest of more requests, that the capture ended, that nothing matches.
@property(nonatomic, readonly) NSString *note;
@property(nonatomic, readonly) MVNetworkRules *rules;
@property(nonatomic, readonly) MVFilterField *filter;
/// A person chose to see real values: held while the capture runs in this window, and never kept.
@property(nonatomic, readonly) BOOL real;
/// An item of the pane's own menu, by the name the parent takes it by: `networkSave`, `networkClear`, `networkReal`.
- (void)choose:(NSString *)name;
/// The filter takes the keyboard, where it shows.
- (void)focusFilter;
@end

/// Its own window, one to a device, which it fills under a toolbar of the capture's controls: made with the pane, and
/// shown as a person or a poke asks. What it holds stays as the window closes; it closes and lets go of the pane as its
/// device goes.
@class MVEmptyState, MVNetworkSide;
/// What its summary in the Inspector says: how the capture stands, the way to start or stop it where there is one, what
/// the card says while nothing is listed, how many requests, and the latest few, the newest first.
@interface MVNetworkPane (Side)
@property(nonatomic, readonly) NSString *stateSaid;
@property(nonatomic, readonly, nullable) NSString *goTitle;
@property(nonatomic, readonly) NSString *cardTitle, *cardWords;
/// The card's words, its mark and its wait, said in the Inspector's own as well.
- (void)sayIn:(MVEmptyState *)room;
@property(nonatomic, readonly) NSUInteger total;
@property(nonatomic, readonly) BOOL capturing;
- (NSArray<MVRow *> *)latest:(NSUInteger)count;
@end

/// The window of its own the pane stands in, one to each device, and whether it reads the device. The window is made the
/// first time it is wanted: made with the pane, it held the pass that first showed the summary 30 ms of 40.
@interface MVNetworkPane (Home)
@property(nonatomic, readonly) NSWindow *home;
/// The window where it was made, and none where it was not: asking makes nothing.
@property(nonatomic, readonly, nullable) NSWindow *madeHome;
@property(nonatomic, weak, nullable) MVNetworkSide *side;
/// The view the pane stands in, which names its device from the first, and which its window holds once made.
- (void)makeRoot;
- (void)openWindow:(BOOL)open;
/// Opened as a person asks for it, and `then` done in it: one first made is made in this pass and shown in the next.
- (void)openWindowThen:(nullable dispatch_block_t)then;
- (void)leaveHome;
/// The name a window of a HAR file alone goes by, with no device and no Inspector: set before the window is made. It has
/// nothing of a capture's, and closes with its file; and what is told as it closes.
@property(nonatomic, copy, nullable) NSString *fileAlone;
@property(nonatomic, copy, nullable) void (^onClosed)(void);
/// Whether its summary shows in the Inspector: the pane reads the device while that or its window shows.
@property(nonatomic) BOOL summaryShown;
- (void)watchAgain;
@end

/// The Network pane's place in the Inspector: how the capture stands, the latest requests, and the way to the window
/// where they are read whole. It makes the pane, which stands in that window.
@interface MVNetworkSide : NSView <MVHeaded>
@property(nonatomic, readonly) MVNetworkPane *pane;
@property(nonatomic) BOOL watching;
/// The pane said something new: all of it, or how its capture stands alone, as its time ticks.
- (void)showPane;
- (void)showState;
/// Where the parent's answer to what the pane sent is said in the Inspector, as the window's foot says it.
@property(nonatomic, readonly) MVAnswerView *answer;
/// The window it is in, or the Inspector's where it is not placed yet: what it says in passing is said there.
@property(nonatomic, readonly, nullable) NSWindow *hostWindow;
/// The device's name, for the window's title.
@property(nonatomic, readonly, nullable) NSString *deviceName;
@end

/// What a press does at once, and what takes it back.
@interface MVNetworkPane (Stop)
/// The capture ended by the parent.
- (void)stop;
/// Whether the answer is to that Stop and the line over the list says it; and the line told what stands: that the list is
/// `over` a capture that stopped, and what is kept for the next one.
- (BOOL)saysStop:(NSDictionary *)answer;
- (void)sayKept:(BOOL)over;
/// Whether the answer is of a deed that can be taken back, which is then said with that in a line of its window.
- (BOOL)offersBack:(NSDictionary *)answer;
@end

NS_ASSUME_NONNULL_END
