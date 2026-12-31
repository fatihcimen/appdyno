#import "Network.h"
#import "SelfTestDesign.h"
#import "SelfTestSettings.h"
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// Whether a person asked for more than colour, as the test says: 1 or 0, or -1 for the Mac's own setting.
void MVTestWithoutColor(int on);
/// Whether a person asked for more contrast, and whether a screen reader is on, in the same way.
void MVTestStrongContrast(int on);
void MVTestReadsAloud(int on);
void MVCheckDots(void);

@interface MVTestFrame : NSObject
@property(nonatomic) NSData *data;
@property(nonatomic) BOOL key;
@end

/// `count` frames in Annex B, a keyframe every `keyEvery`; nil where this Mac has no such encoder.
NSArray<MVTestFrame *> *_Nullable MVEncodeFrames(BOOL hevc, int count, int keyEvery);

/// Runs the checks; the process's exit code.
int MVSelfTest(NSString *_Nullable fixtures);
/// Writes encoded test frames to stdout, for a stand-in agent: `[u32 length][u8 key][bytes]`.
int MVEncodeFixture(NSString *codec, int frames);

/// A check's line; one that fails after a click its group could not post is skipped, saying why.
void MVCheck(NSString *name, BOOL ok, NSString *_Nullable detail);
void MVTestMotion(void);
void MVSkip(NSString *name, NSString *why);
/// A group of checks begins: no click of it was refused yet.
void MVClicksAnew(void);
/// Each window of the viewer's a group ordered in and left, not among `before`, closed: a hub's or a device's own, whose
/// check is done with it. The app's own windows, made once and kept, stand as the group left them.
void MVCloseLeft(NSArray<NSWindow *> *before);
/// Why the clicks of this group reach nothing, where one could not be posted; nil where none was refused.
NSString *_Nullable MVClicksRefused(void);

/// A sink that counts, and lets a check wait until a count is reached.
@interface MVTestSink : NSObject <MVSink>
@property(atomic) int images, surfaces, sizes;
@property(atomic, copy, nullable) NSString *lost;
@property(atomic) CGSize lastSize;
@property(atomic, copy, nullable) NSString *lastCodec;
@property(atomic) OSType lastFormat;
@property(atomic, nullable) id lastImage;
@property(atomic, nullable) id lastSurface;
@property(atomic) int keyRequests, lastFailures;
/// The capture time each picture came out with.
@property(atomic, readonly) NSCountedSet<NSNumber *> *captured;
- (BOOL)waitForKeyRequests:(int)count;
- (BOOL)waitForImages:(int)count;
- (BOOL)waitForLost;
@end

void MVCheckPixels(void);
void MVCheckPipe(void);
void MVCheckRecorder(void);
void MVCheckKeyboard(void);
void MVCheckFrame(void);
/// A window's ring and chosen tab, in its new look as its look turns.
void MVCheckLook(void);
/// What a window stands on; MVCheckFrame's, in its turn.
void MVCheckGround(void);
/// A click's answer, where macOS posts it and where it does not, and a sheet posed as key; MVCheckFrame's, in turn.
void MVCheckClickAnswer(void);
void MVCheckSheetPose(void);
/// The one part every wait is shown with: a spinner or a bar, its words, its time past 3 s, its Stop, and its clock.
void MVCheckWaits(void);
/// The one toast of a window: at the foot of the part it is of, over what stands there, spoken, its action, its time, less motion.
void MVCheckToast(void);
/// SelfTestTitles.m's: the titles the app draws itself, and what its searches ask for, read with the window behind others.
void MVCheckTitles(void);
/// The one head of the Inspector's panes: its line, its Refresh or none, ⌘R, a refusal whole in its band, the primary at the foot.
void MVCheckPaneHeads(void);
/// Parts the panes share, each by itself: the empty card's height at its width, and Copy of rows.
void MVCheckPaneParts(void);
void MVCheckPerfPane(void);
/// The Performance pane's live readings: whose they are, a chart's scale, a state in words, why one is not read.
void MVCheckReadings(void);
/// The Performance pane's results judged: a journey by the gate, a kept run by the runs before it.
void MVCheckPerfVerdicts(void);
/// A colour as its sRGB parts: a tint is a dynamic colour, equal to another only by what it draws.
NSString *MVColorParts(NSColor *color);
void MVCheckFlow(void);
/// The Flow pane's Export menu: the YAML by the agent's own export, and the line that runs the flow in CI.
void MVCheckFlowExport(void);
void MVCheckSelect(void);
void MVCheckShell(void);
/// The Inspector's width: from 320 to 560 points, and kept by its window's kind and device.
void MVCheckInspectorWidth(void);
/// The Activity pane: runs and calls in a person's words, thousands listed, a search, the keyboard and a screen reader.
void MVCheckActivity(void);
/// The AI Client's times against their budgets: 200 runs listed, a search over them and a call that comes.
void MVCheckActivitySpeed(void);
/// The AI Client pane's Record Flow: said before it starts, and while it records, what it records, its steps and its time.
void MVCheckActivityRecord(void);
/// The AI Client pane's rows at the text's size chosen: 38 points at the panes' own, taller at once at a larger one.
void MVCheckActivitySize(void);
void MVCheckStill(void);
/// A device quit with every pane and its Network window open: each is freed once its passes of letting go are through.
void MVCheckFreed(void);
/// A device that folds: the display the parent names is the one shown, whatever the other presents.
void MVCheckFold(void);
/// Devices kept ready in the hub's room: one chosen again stands in the pass of the choice.
void MVCheckKept(void);
void MVCheckPlaces(void);
/// A goal's steps beside its device, and Help's way to them.
void MVCheckPaths(void);
/// Every word of the window's own under `view` that shows and is cut, or stands past `pane`'s edges.
void MVCutWords(NSView *view, NSView *pane, NSMutableArray<NSString *> *found);
void MVCheckConnect(void);
/// The hub's sections of devices, their Start, and the sheet that makes one.
void MVCheckHubDevices(void);
/// What reaches the hub as it opens waits for the open, and is done then, in order.
void MVCheckHubOpen(void);
/// The New sheet's systems: to download with its size, here with the disk it takes, and a runtime from Apple.
void MVCheckNewSystems(void);
/// Help, Report a Problem: the report asked of the hub, shown whole, copied and opened only by a click.
void MVCheckProblem(void);
void MVCheckLinks(void);
void MVCheckPush(void);
/// Return begins a line in the Push form's Body and Data, and ⌘Return sends from any field.
void MVCheckPushLines(void);
void MVCheckDevice(void);
@class MVDevicePane, MVHub, MVList, MVNetworkPane, MVWindow;
/// The Device pane's Trust a Certificate: its row, its sheets, its badge.
void MVCheckCertificate(MVWindow *window, MVDevicePane *pane, NSMutableArray<NSDictionary *> *sent);
/// The Device pane's fold, filter, queue and presets, on the same pane.
void MVCheckDeviceSettings(MVWindow *window, MVDevicePane *pane, NSMutableArray<NSDictionary *> *sent);
/// The Device pane's times against their budgets: every row filtered as a person types, and its fold opened.
void MVCheckDeviceSpeed(void);
/// A paired iPhone card's details opened by a click, as fast as a person does not feel.
void MVCheckNetworkPhoneSpeed(void);
/// The Device pane's pictures past its first: its fold opened, a filter typed, and Save Current…'s popover.
void MVSweepDevice(MVWindow *window);
/// The Performance pane's 30 kept results listed, and a second's readings drawn.
void MVCheckPerfSpeed(void);
/// The Performance pane with no app of the person's in front.
void MVSweepPerf(MVWindow *window);
/// The Flow pane recording, where Stop saves it, and a replay failed with all it said open.
void MVSweepFlow(MVWindow *window);
/// The Flow Recording pane's times: 500 steps recorded, a replay failed, and Show Details.
void MVCheckFlowSpeed(void);
/// A device's window with its Send panel on Push, each message its pane sends kept in `sent`, where given.
MVWindow *MVPushWindow(NSMutableArray<NSDictionary *> *_Nullable sent);
/// What the sheet on a window says, its words and its buttons, and its buttons whose words are cut; ended with
/// `answer`, or left where none.
NSArray<NSString *> *MVSheetSays(MVWindow *window, NSModalResponse answer, NSString *_Nullable *_Nullable cut);
void MVCheckPanes(void);
/// A row's first click in a window of an app not in front: anywhere on the row chooses it, its menu and tooltip kept.
void MVCheckRowFirstClick(MVWindow *window);
/// The app's own question, a device that waits for a person, and the hub's switch for telling one.
void MVCheckAsk(void);
void MVCheckWelcome(NSString *_Nullable fixtures);
/// The welcome's stage: its movie, and its word centred alone or with the dragon.
void MVCheckWelcomeStage(NSString *_Nullable fixtures);
/// What this Mac can make, as the hub's list says it: a kind that cannot says why.
NSArray *MVTestKinds(BOOL simulators, BOOL emulators);
/// The welcome's three steps all stand in the hub's room.
BOOL MVWelcomeStepsStand(MVHub *hub);
/// The hub's tips: each once, one a day, at a calm moment, put away by Esc or its button, and none that takes the keyboard.
void MVCheckTips(void);
/// The first run's pictures: the welcome and the room in each state a first run meets, and Connect a Phone looking and building;
/// with `dragon`, the welcome too as a person sees it, the movie's last frame beside its word.
void MVSweepFirstRun(NSAppearanceName appearance, NSSize size, NSURL *_Nullable dragon);
/// The welcome's movie, beside the fixtures as a hub's parent names it; nil with no fixtures, or where it is not there.
NSURL *_Nullable MVTestWelcomeMovie(NSString *_Nullable fixtures);
/// The run page: a run's page behind, Share and Run Again by real clicks, what each asks of the hub.
void MVCheckRunPage(void);
/// The pool in Tests: what `pool status` says, Boot, Shut Down and Remove by real clicks, the run sheet, lanes as they go.
void MVCheckPool(void);
/// What a person does to the hub, timed from the act to the window drawn.
void MVCheckSpeed(void);
/// The Logs, Data and Views panes with a long session's data, each act against its own budget.
void MVCheckPanesSpeed(void);
/// From an act to the window drawn and its layers committed, the main thread's whole part, in ms.
double MVShownMs(NSWindow *_Nullable window, void (^act)(void));
/// Lists shown in a process that made and freed many views before, against a new one's (`SelfTestAged.m`).
void MVCheckAged(void);
/// The arithmetic a window rests on: a turned picture's corners, a point of the view as the device's and a Mac key as
/// the device's, and the stream's counts.
void MVCheckTurns(void);
void MVCheckInputMaths(void);
void MVCheckStats(void);
/// A time of this Mac's, judged where APPDYNO_SPEED_BUDGETS asks and the Mac is not busy, and said everywhere else.
void MVJudgeTime(NSString *name, BOOL ok, NSString *detail);
/// A pass of the main thread a person feels as a hitch, while a device streams. AppKit's wait as it shows a press by a key
/// or VoiceOver, up to a tenth of a second for the next event in its tracking mode, is not one: frames keep drawing
/// through it, a key arriving ends it and a parent's line runs in it. The app's own work in a press is held to 16 ms,
/// by SelfTestPress.m.
static const double kStallMs = 100;
/// A press's own work in ms, its whole less the time the main thread slept in it, in AppKit's waits for the next event as
/// it shows the press; the whole, how many times AppKit waited, and the longest the main thread stayed awake in it.
double MVPressOwnMs(void (^press)(void), double *_Nullable whole, NSUInteger *_Nullable waits, double *_Nullable longest);
/// A press by a key and by VoiceOver on each kind of button the app shows.
void MVCheckPressSpeed(void);
/// How smoothly the hub moves as a person moves it, a pass of the main thread at a time.
void MVCheckSmooth(NSString *_Nullable fixtures);
/// The longest pass of the main thread, by its CPU time in ms, from `act` until `seconds` have run, a sheet's slide a
/// pass a frame; and all of them said.
double MVLongestHold(double seconds, void (^act)(void), NSString *_Nullable __autoreleasing *_Nullable said);
/// The longest pass of the main thread, by its length in ms, from `act` to the end of `rest`, cut as MVLongestHold cuts
/// them: a sheet's slide a pass a frame. The speed checks' ruler. Each pass's length and CPU are added to `passes`.
double MVLongestPassMs(NSMutableArray<NSArray<NSNumber *> *> *_Nullable passes, void (^act)(void), void (^rest)(void));
/// Every surface in both languages and looks, small and large: words whole, controls named, and pictures where asked.
void MVCheckSweep(NSString *_Nullable fixtures);
/// A button's or a menu item's words as the Mac writes them: title case, but for short words inside and names.
BOOL MVTitleCased(NSString *title);
/// The menus' keys against the Mac's own: none the system keeps, and each standard key with its meaning.
void MVCheckKeys(void);
/// The menus in each state of the app, their twins in the menu bar, and the keys the keyboard step set, as they act.
void MVCheckMenuWalk(void);
/// What the arrow keys' monitor takes of a key, in ns, at its longest of a letter and Command and Up on the mirror and on a
/// list; and what it read.
double MVArrowKeyCost(NSString *_Nonnull __autoreleasing *_Nonnull said);
/// That cost judged, as a release's sweep judges the window's times.
void MVCheckArrowCost(void);
/// The hub's every menu read as a person opens it, then a device gone back to by ⌘ and its number, each device's room made
/// once before: the longest pass of the main thread in that, in ms, and what it was.
double MVMenuHold(NSString *_Nonnull __autoreleasing *_Nonnull said);
/// The bar a person customizes, kept for its window's kind, and each menu item's state as its device's is.
void MVCheckBar(void);
/// Tests and Help keep the device chosen, and Measure While I Test lets it go; each one's head names its device in a pop-up.
void MVCheckPlaceDevice(void);
/// What a rule found against what was known to break it before 1.6: none new, and none known that is fixed. `found`
/// holds each by its key, with the words said of it.
void MVCheckKnown(NSString *name, NSDictionary<NSString *, NSString *> *found, NSSet<NSString *> *known);
/// Each found by its own words.
NSDictionary<NSString *, NSString *> *MVSaidAsIs(NSArray<NSString *> *found);
/// A surface looked at as the sweep looks at each: its words whole, its controls named, its picture where asked for.
void MVSweepLook(NSWindow *window, NSString *surface);
/// A surface that was to stand and did not, said as its fault.
void MVSweepMissing(NSString *surface);
/// A window waited for until it stands: each Inspector's pane laid out and each part it adds a pass at a time come; kept
/// by `named` where it does not in 3 s, and each such checked. A device's body in a window it stands for the first time
/// is drawn again, so that each of its pictures is of a later draw.
void MVSweepStand(NSWindow *window, NSString *named);
void MVStillCheck(void);
/// A window held still for a picture: what moves to an end stood at its end, what moves on and on, a spinner, at its
/// start, and a caret and a floating scroller put away; and let go after it.
NSArray *MVSweepHold(NSWindow *window);
void MVSweepLetGo(NSArray *held);
/// A popover's content as the window server has it on `fill`, its picture's flat ground; NULL, and kept by `name`, where
/// the fill never stood under it. Its glass, off every screen, is dark: a light popover's words were pictured on it.
CGImageRef _Nullable MVFlatWordsCreate(NSWindow *popover, NSColor *fill, NSString *name) CF_RETURNS_RETAINED;
void MVFlatCheck(void);
/// The rules a surface is held to besides its words and names, begun again for a sweep, looked for on each root of a
/// surface (its words in `english` only), and checked against what was known before 1.6.
void MVRulesBegin(void);
void MVRulesLook(NSArray<NSView *> *roots, NSString *surface, BOOL english);
void MVRulesCheck(void);
/// The picture of a surface, and beside it its labels, where pictures are asked for (APPDYNO_SWEEP_LOOK).
void MVSweepPicture(NSWindow *window, NSString *surface, NSString *variant, NSArray<NSView *> *roots);
/// Each run of a button's title in a colour of the app's own, as a label of its own beside a picture; and its trial.
void MVTitleRunLabels(NSButton *button, NSWindow *window, NSMutableArray<NSDictionary *> *labels);
/// The Flow pane's details, a text view that a person sees as words: each line a label as a field's words are, read for
/// contrast where it shows whole, and in `stuck` where no scroll of the details brings it clear. No other scroll view's.
void MVDetailLabels(NSScrollView *scroll, NSWindow *window, NSMutableArray<NSDictionary *> *labels, NSMutableArray<NSString *> *stuck);
/// The Flow pane's details, a replay failed, met as labels in the picture of `surface` the sweep has just written.
void MVCheckDetailsRead(NSString *surface);
/// What is under the pointer in the Flow pane: its words, what it is, what a click does, its contrast; nothing a tool writes.
void MVCheckFlowElement(MVFlowPane *pane);
void MVCheckTitleRuns(void);
/// Each of those pictures its window whole, at its backing scale.
void MVPicturesCheck(void);
/// What a device's window shows besides a live picture: its state cards, a person asked for, an approval and the rest.
void MVSweepStates(NSAppearanceName appearance, NSSize size);
/// The Inspector's Apps, Logs, Data and Accessibility panes past their first state, and what Accessibility asks first;
/// with `large`, the log and the data at Large text too.
void MVSweepPanes(NSAppearanceName appearance, NSSize size, BOOL large);
void MVCheckHevc444(NSString *_Nullable fixtures);
/// The Views pane, on the fixture's UIKit screen as a simulator's probe read it.
void MVCheckViews(NSString *_Nullable fixtures);
@class MVViewsScene;
/// How fast its 3D turns, at 100 to 2,000 views, and what a turn moves; MVCheckViews's, in its turn.
void MVCheckViewsTurn(MVViewsScene *scene);
/// A screen of about `count` views, cards in a column as a feed has them; and a picture of it, each view in a colour.
NSArray<NSDictionary *> *MVViewsMany(NSUInteger count);
NSImage *MVViewsPainted(NSArray<NSDictionary *> *views, CGSize screen);
/// The Views pane's outline on 3,000 views, a row closed kept so, its search and ⌘F, Face Front, its hint and its split.
void MVCheckViewsTree(MVWindow *window);
/// The split's divider at `divider` drawn `by` points along its axis, toward its end where positive, by the events a mouse
/// sends: the split view tracks them as it would a hand's.
void MVDragDivider(NSSplitView *split, NSInteger divider, CGFloat by);
/// 3,000 views read and shown, read again with a row closed, and searched: the main thread's time for each, in ms, and
/// the rows each left.
NSDictionary<NSString *, NSNumber *> *MVViewsTimes(MVWindow *window);
/// The outline of the Data and Views panes: open rows and the choice kept by key, its filter, ⌥ opening all, thousands.
void MVCheckOutline(void);
/// The Data pane: its parts, its tree, a preview of each kind, an edit as the person's own, real values behind a click.
void MVCheckData(void);
@class MVDataPane;
/// The Data pane with a big app's data, each within a hitch; its search and ⌘F, Copy as CSV, and what a write does.
void MVCheckDataBig(MVWindow *window, MVDataPane *pane);
void MVCheckDataTrust(MVWindow *window, MVDataPane *pane);
/// A query's 5,000 rows shown and scrolled to the last, then their text made Large and Small again: the main thread's
/// time for each, in ms, and whether each size reached the grid and the files.
NSDictionary *MVDataGridTimes(MVWindow *window, MVDataPane *pane);
/// The preferences of a group's own beside the run's, by name, which whoever started the run takes away with them.
NSString *MVTestDomain(NSString *group);
/// What a window says to its parent goes to `tap` in place of stdout, until nil; a check's line goes out still.
void MVTapEmits(void (^_Nullable tap)(NSDictionary *message));
/// Lets what was sent reach a window kept behind.
void MVPump(double seconds);
/// The same until `done` says, for `seconds` at most: a timer on a host under load fires late. Whether it said.
BOOL MVPumpUntil(double seconds, BOOL (^done)(void));
/// How a control stands under `within`, as a person finds it: gone, elsewhere, hidden, waits (no click) or stands.
NSString *MVFoundAs(NSView *_Nullable control, NSView *within);
@class MVActivityPane;
/// The same until the Activity pane lists `lines` rows, for 5 s at most: what it is told is listed on a later pass.
BOOL MVPumpUntilLines(MVActivityPane *pane, NSUInteger lines);
/// The same until the hub is open, its window whole and its pages made, for 5 s at most.
void MVPumpUntilOpen(MVHub *hub);
/// The sheet on `window` once it has slid into place, its frame the same on two passes in a row, for 5 s at most, and
/// how long that took in `ms`. Nil where none came. It checks that no window of the app stands on a screen then.
NSWindow *_Nullable MVSheetIn(NSWindow *window, double *_Nullable ms);
/// Kept behind, no window of the app stands on a screen, where a person would see it: by its frame on one, and shown
/// there. `after` says what came before.
void MVCheckNoneOnScreen(NSString *after);
/// `act` with `sheet` answering as the key window, as it is under a person's hand, and as it was after: an app kept
/// behind is never active and its sheets never key.
void MVSheetPoseKey(NSWindow *sheet, void (^act)(void));
/// A hub kept behind, made and open: its open comes in passes of the main thread, and a check reads it whole.
MVHub *MVOpenHub(BOOL poses);
/// Return, as the keyboard sends it, to whatever has the window's keyboard.
void MVPressReturn(NSWindow *window);
/// A real click on the row of that title, for a check that claims it, read by MVCheckRowClick: in a list, or the Network
/// window's table, which take the same calls. NO where macOS posts no click of this process, and nothing is chosen; NO,
/// and a failure, where no row has that title.
BOOL MVPokeListRow(id list, NSString *title);
/// The same on the hub's sidebar.
BOOL MVPokeRow(MVHub *hub, NSString *title);
/// The row of that title chosen for what a check reads after it, by the list's own calls and no click: a list whose rows
/// are pressed, as the hub's are, by its press; any other by its choosing. No check that reads it claims a click. A
/// failure where no row has that title.
void MVChooseRowForSetUp(id list, NSString *title);
/// The same on the hub's sidebar.
void MVChooseHubRowForSetUp(MVHub *hub, NSString *title);
/// The hub's window, or the sheet on it, as its parts: each one's words, as a snapshot gives them.
NSArray<NSDictionary *> *MVHubParts(MVHub *hub);
/// The whole of the Network pane's window, its toolbar with it.
NSView *MVNetworkTop(MVNetworkPane *pane);
/// The Accessibility pane, shown: its states, its findings and what it asks of the parent, which `sent` holds.
void MVCheckAudit(MVWindow *window, NSMutableArray<NSDictionary *> *sent);
/// The Accessibility pane's words, none cut at the Inspector's width in either language, 300 findings in a frame's
/// budget, and a contrast in a person's figures.
void MVCheckAuditFits(void);
/// Every label and button of a pane's own under `view` that shows and has not the room for its words, or stands past the
/// pane's edge, as `words (has of needs at)`.
void MVWordsCut(NSView *view, NSView *pane, NSMutableArray<NSString *> *found);
/// The Logs pane as a busy app fills it: thousands of lines, each with its time and level, kept up with in a pass each.
void MVCheckBusyLog(MVWindow *window);
/// Its search on 10,000 lines: counted, marked and timed, what was read kept at the top, and ⌘F into it.
void MVCheckLogFind(MVWindow *window);
/// A log of 10,000 lines coming, a search of one letter over what it keeps, and its text made Large and Small again: the
/// longest each held the main thread, in ms, and what the checks of them read.
NSDictionary<NSString *, NSNumber *> *MVLogTimes(MVWindow *window);
/// Words typed in the Logs pane's search, until the log made under them shows: the longest the main thread was held.
double MVLogSearch(MVLogPane *pane, NSString *words);
/// What `act` does to the Logs pane, until the log it makes shows: the longest the main thread was held.
double MVLogHeld(MVLogPane *pane, void (^act)(void));
/// The Apps pane's rows and controls as a person reads them: what each row says, and Install's checkbox under it.
void MVCheckAppsRead(MVWindow *window);
/// An app dropped on a window is installed on its device.
void MVCheckInstall(MVWindow *window);
/// Whether words say an app conforms, complies or passes, in English or Turkish: no check's words may.
BOOL MVClaimsConformance(NSString *words);
/// The Network pane, shown: its states, a capture, the list and what narrows it; `sent` is what the pane has asked of its parent.
void MVCheckNetwork(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// The card of the request chosen, from its parts.
void MVCheckNetworkCard(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts);
/// A capture this window stopped that the parent keeps: its requests whole, Save HAR and Clear List.
void MVCheckNetworkKept(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// What the parent answered to Start, said in the Inspector's summary as in the window's foot.
void MVCheckNetworkSaid(MVNetworkPane *pane);
/// Whether a part shows, whole, inside another; and a picture of the window as it stands, into the folder
/// APPDYNO_NETPANE_LOOK names, for a state to be judged by eye: with no folder named it does nothing.
BOOL MVStands(NSView *part, NSView *pane);
void MVLook(MVWindow *window, NSString *name);
/// That nothing of it is cut in its window at its least size, in English and in Turkish; and what was refused, at its foot.
void MVCheckNetworkFits(MVWindow *window, MVNetworkPane *pane);
/// Its table with many requests: the one chosen in sight and kept, and the latest 200 read again and thousands scrolled, in time.
void MVCheckNetworkTable(MVWindow *window, MVNetworkPane *pane);
/// Its rows, one for each way a request can stand, its columns sorted, and what each offers a screen reader.
void MVCheckNetworkRows(MVWindow *window, MVNetworkPane *pane);
/// A request as the parent tells one, by its number, method, address, status and time; and the titles of the rows listed.
NSDictionary *MVNetworkRequest(NSInteger number, NSString *method, NSString *url, NSInteger status, NSInteger ms);
NSString *MVNetworkTitles(MVNetworkPane *pane);
/// Its list under a row for each host, counted; and with 5,000 requests, what a person opens and groups, in time.
void MVCheckNetworkGroup(MVWindow *window, MVNetworkPane *pane);
/// A capture's first rows in a pane of its own: whether it made no card while it had none (`none`), and its card made
/// in a pass after the rows, out of the window till a request opened on it (`made`): that pass in ms (`ms`), and what
/// the process held before and after it (`beforeMb`, `afterMb`).
NSDictionary<NSString *, NSNumber *> *MVNetworkCardAhead(void);
/// With 5,000 requests listed, in ms, each its longest pass: a request opened (`opened`, the most of it chosen
/// `chosen`, its parts come `parts` and its answer chosen by a posted click `answer`, `came` whether it was), its body's
/// shape by a posted click (`shape`, `shapeCame` whether it was), each chosen anew by a key's press (`pressed`,
/// `shapePressed`), two compared (`compared`, the rows its sheet shows `comparedRows`, its passes in `passes`), the list
/// grouped by host (`byHost`), by endpoint (`byEndpoint`) and back (`byTime`); and `grouped`, whether a row for each
/// stood over its own with the two chosen kept.
NSDictionary<NSString *, NSNumber *> *MVNetworkManyTimes(MVNetworkPane *pane, NSString *_Nullable __autoreleasing *_Nullable passes);
/// Its rules, by the probe.
void MVCheckNetworkRules(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// A capture an agent shares: who made what, the whole counted and found, the Stop question, and the list by time.
void MVCheckNetworkShared(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// A socket's messages, a capture by appdyno's own proxy, and a HAR file opened over a capture.
void MVCheckNetworkMessages(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// A request a rule holds: its row, its editor, and what Continue and Fail send.
void MVCheckNetworkHeld(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// The page that connects an iPhone over Wi-Fi: its code, its steps, whom it paired, and when it leaves; and its looks.
void MVCheckNetworkPhone(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
void MVSweepNetworkPhone(MVNetworkPane *pane);
/// What the card shows beside its bodies, `SelfTestNetworkCard.h`: how the time was spent; and a HAR opened.
void MVCheckNetworkViews(MVWindow *window, MVNetworkPane *pane, NSDictionary *parts);
void MVCheckNetworkHar(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// What the window says and offers by where its list came from: a capture kept or not past its stop, and a HAR over one.
void MVCheckNetworkSource(MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// Before the first picture: the card over the device, its way out once it takes long, and what the Inspector names.
void MVCheckConnecting(void);
/// How long a wait for a picture is long, for a check; 0 for the window's own.
void MVTestSlowConnect(double seconds);
/// Rows of one path told apart by their query, their GraphQL operation and its errors, each answer's type beside them.
void MVCheckNetworkApart(MVNetworkPane *pane);
/// A search in an open HAR: by its rows at once, then in its headers and bodies, and an empty result's way out.
void MVCheckNetworkFind(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// What is done to one request, by the same list in its card's Actions, a row's menu and the menu bar: each sent as an
/// agent's op takes it, a request in a window of its own, two compared, a JSON body's shape, and File's HAR items; in
/// time with 2,000 requests listed.
void MVCheckNetworkActs(MVWindow *window, MVNetworkPane *pane, NSMutableArray<NSDictionary *> *sent);
/// A capture by the probe that keeps headers and bodies, with these requests, as the parent tells it.
NSDictionary *MVNetworkProbing(NSArray<NSDictionary *> *entries);
/// How long `step` takes, drawn, in milliseconds.
double MVNetworkTimed(NSWindow *window, void (^step)(void));
/// The text view of that name under a view.
NSTextView *_Nullable MVFindText(NSView *view, NSString *name);
/// Whether the menu bar's item of that name acts now, on the request chosen, as the Network window being key asks it.
BOOL MVNetworkOffers(MVNetworkPane *pane, NSString *name);
/// Its surfaces for the sweep: a long reason, Actions open, a request in its own window, two compared, a body's shape.
void MVSweepNetworkActs(MVNetworkPane *pane);
/// A long reason's card opened first, made ahead as a capture's rows showed, against one made as it opened.
void MVCheckCardAheadStands(void);
/// The commands the rows of Tests run, on the hub Connect a Phone's checks leave.
void MVCheckTools(MVHub *hub);
/// A check of what a real click on a table's row did: said by name, with why, where macOS posts no click of this process.
void MVCheckRowClick(NSString *name, BOOL ok, NSString *_Nullable detail);
/// The same of a real click on a button in a table's row, as an outline's triangle: a control in a row may take a click
/// this test sends where the row does not.
void MVCheckRowButtonClick(NSString *name, BOOL ok, NSString *_Nullable detail);

NS_ASSUME_NONNULL_END
