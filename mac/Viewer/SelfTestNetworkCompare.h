// What the checks of two requests compared share: the checks themselves, and a comparison as the parent tells one, for
// those that time or picture it, held to rows it shows. And the checks of what a colour says in the window,
// and of its keys.
#import "NetworkEditor.h"
#import "NetworkPane.h"

NS_ASSUME_NONNULL_BEGIN

void MVCheckNetworkCompare(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// One meaning to a colour in the list, the card and a JSON body, on the flat ground they stand on.
void MVCheckNetworkInk(MVNetworkPane *pane);
/// The one look of a row chosen, in each of the window's lists, with the keyboard in the list and without.
void MVCheckNetworkChosen(void);
/// How far what a view draws stands from its ground, from its own drawing over its window's page.
double MVReadsAlone(NSView *view);
/// The same in its window as it is drawn whole, over what stands under the view.
double MVReadsInWindow(NSView *view);
/// The list as another capture, a HAR or what was kept of a capture takes the place of the one before.
void MVCheckNetworkNext(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// The window by the keyboard, and the menu of a row.
void MVCheckNetworkKeys(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// A request sent again from this Mac, as it was and through the card's editor, `editor`, which the checks of a held one
/// leave closed.
void MVCheckNetworkRepeat(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent, MVRequestEditor *editor);
/// The editor by itself: its query and its address, its headers pasted, its JSON set out, and its room.
void MVCheckNetworkEditor(void);
/// A new request, from the menu to its row in the list.
void MVCheckNetworkNew(void);
/// The header rows of an editor under a view, a line each; and other rows in their place, written as a person writes
/// them: each a name and a value.
NSString *MVHeaderLines(NSView *view);
void MVWriteHeaders(NSView *view, NSArray<NSArray<NSString *> *> *rows);
/// Words in a field as a person types them, its delegate told.
void MVTypeIn(NSTextField *_Nullable field, NSString *words);
/// Each part of the window by itself, in a window of its own: those below, one after another.
void MVCheckNetworkParts(void);
/// The window's regions: its toolbar, its scope bar, its list and its card, at each size it takes.
void MVCheckNetworkLayout(void);
/// The window's toolbar: what stands in it at each width, what each does and says, and what is kept of a person's own.
void MVCheckNetworkBar(void);
/// The list's hosts folded: by a press, from the menu bar, and what no fold hides.
void MVCheckNetworkFolds(void);
/// Each group's row as wide as the list and as high as it is to be, right under the row before it: `when`, in words.
void MVCheckNetworkGroupsHigh(MVNetworkTable *list, NSString *when);
/// The list under a row for each endpoint: off at first, what a row says of its calls, and its rows by the keyboard.
void MVCheckNetworkEndpoints(void);
/// What each request came after: the line of its card, and the list under a row for each act.
void MVCheckNetworkCame(void);
/// The scope bar over the list: its chips, its menus, the hosts hidden, and its room in either language.
void MVCheckNetworkScope(void);
/// The conditions of the list: their form, their row, what the parent answers, and those kept under a name.
void MVCheckNetworkWhere(void);
/// A part of the form that stands open over the window, by its name.
NSView *_Nullable MVNetworkFormPart(NSString *name);
/// A cURL command pasted in a new request.
void MVCheckNetworkCurl(void);
/// When the requests came, over the list: a stretch of time taken on it.
void MVCheckNetworkSpread(void);
/// The columns a person adds: asked, filled, sorted, kept and removed.
void MVCheckNetworkOwn(void);
/// The sidebar: its rows and what each chooses; and where it stands, with the bar over the list as it is beside it.
void MVCheckNetworkSources(void);
void MVCheckNetworkSourcesRoom(void);
/// The sidebar of a pane, what its rows say, and the numbers of the requests in its list.
MVNetworkSources *MVSourcesOf(MVNetworkPane *pane);
NSString *MVSourcesSaid(MVNetworkPane *pane);
NSString *MVListedKeys(MVNetworkPane *pane);
/// The sidebar as the sweep looks at it: an iPhone's capture with its services open, a host hidden, and one that failed.
void MVSweepNetworkSources(MVNetworkPane *pane);
/// The list's columns by its width and by a person's choice.
void MVCheckNetworkColumns(void);
/// The line its words stand on down the window's left, the column of marks, and the host a path is led by.
void MVCheckNetworkLead(void);
/// Where the first ink of a part of the list stands, or the last where `ends`, from the left of `over`; less than none
/// where nothing is drawn.
double MVNetworkInkAt(NSView *drawn, NSRect box, NSView *over, BOOL ends);
/// The column that shows when each request ran, and which ran at the same time.
void MVCheckNetworkTimeline(void);
/// What a person keeps of the requests, and the requests chosen saved.
void MVCheckNetworkKeep(void);
/// A colour and a note put on requests.
void MVCheckNetworkMarks(void);
/// A request sent again several times.
void MVCheckNetworkRuns(void);
/// What stands in the window with no list in it, and a HAR file dropped on it.
void MVCheckNetworkRoom(void);
/// A file held over a view, on a board of its own, which `boards` keeps to be let go: a test never touches the Mac's own.
id MVTestDropOf(NSString *path, NSMutableArray<NSPasteboard *> *boards);
/// A request open in the window as the sweep looks at it, at each size: beside the list, or under it in a narrow window.
void MVSweepNetworkOpen(MVNetworkPane *pane);
/// The window's forms and rows as the sweep looks at them, over the requests it has shown.
void MVSweepNetworkMore(MVNetworkPane *pane);
/// A view by its name under another.
NSView *_Nullable MVFindNamed(NSView *view, NSString *name);
/// Two requests as the list has them, the earlier first, whose answers differ in the prices of `count` items.
NSDictionary *MVNetworkComparison(NSDictionary *was, NSDictionary *now, NSInteger count);
/// How many rows the card shows of a comparison, its heads among them; none while another tab shows.
NSInteger MVNetworkComparedRows(MVNetworkPane *pane);

NS_ASSUME_NONNULL_END
