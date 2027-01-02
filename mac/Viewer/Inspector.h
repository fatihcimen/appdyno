// The Inspector beside a device and the panes it holds.
#import "Choices.h"
#import "PaneTabs.h"
#import "Style.h"
#import "Viewer.h"
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@class MVAuditPane, MVDataPane, MVDesignPane, MVNetworkPane, MVPaneFrame, MVPaneHead, MVRow, MVTimeline, MVViewsPane;

/// A pane that wears the one head the Inspector's panes share: a line of what it shows and how it stands, Refresh where
/// reading again means something, which stands at its first line's end, and a band for answers.
@protocol MVHeaded <NSObject>
@property(nonatomic, readonly) MVPaneHead *head;
/// The column its parts stand in, at the heights every pane has them at.
@property(nonatomic, readonly) MVPaneFrame *column;
@end

/// A longer look at the readings, and the real measures of the app in front, which the parent runs.
@interface MVPerfPane : NSView <MVHeaded>
- (instancetype)initWithFrame:(NSRect)frame target:(id)target;
- (void)show:(NSDictionary *)message;
- (void)showMeasuring:(NSString *)line;
- (void)showMeasured:(NSDictionary *)result;
/// What was measured on this device before, newest first, and the name of the app a measure restarts.
- (void)showHistory:(NSDictionary *)message;
/// What the last measure came to, and how a line of the readings stands.
- (NSString *)lastResult;
- (BOOL)lastMarked;
- (NSString *)shownFor:(NSString *)field;
/// Measure Again stands under the results, and nothing measures now: the menu bar's item may act.
- (BOOL)offersAgain;
/// What the panel that asks for a flow to measure says: which app it starts again.
- (NSString *)journeyAsks;
/// A measure runs: the Measure menu's Stop Measuring may act, and its measures wait.
@property(nonatomic, readonly) BOOL measuring;
@end

/// Words of a pane, and a heading over them.
NSTextField *MVPaneNote(NSString *text);
NSTextField *MVPaneHeading(NSString *text);

/// What happened on this device, all of it by time or an agent's work alone, as runs of it.
@interface MVActivityPane : NSView <MVHeaded>
/// The timeline whose events it lists; none, and it lists an agent's work alone.
@property(nonatomic, weak, nullable) MVTimeline *timeline;
/// Calls as the parent tells them, under `calls`.
- (void)add:(NSDictionary *)message;
/// The newest line, for a look at what it says, how many lines stand, and where the triangle of the first, which opens
/// and closes its run, stands in its window.
- (NSString *)firstLine;
- (NSUInteger)lines;
- (NSPoint)firstLinePoint;
@end

/// Its Record Flow, for what the client does next on this device.
@interface MVActivityPane (Record)
/// A recording as the parent tells the Flow pane it: whether it runs, its steps and when it began.
- (void)showRecording:(NSDictionary *)message;
@end

/// What a person's clicks have written, and what is under the pointer, as the parent says.
@interface MVFlowPane : NSView <MVHeaded>
- (instancetype)initWithFrame:(NSRect)frame target:(id)target;
/// What a click on the device does instead of touching it; nil: it touches.
@property(nonatomic, readonly, nullable) NSString *clickDoes;
/// A person chose what a click does.
@property(nonatomic, copy, nullable) void (^onClick)(void);
/// A recording runs.
@property(nonatomic) BOOL recording;
- (void)chooseClick:(NSString *)does;
- (void)show:(NSDictionary *)message;
- (void)showElement:(NSDictionary *)message;
/// What it says now.
- (NSString *)recordTitle;
- (NSString *)elementShown;
- (NSArray<MVRow *> *)rows;
@end

/// How an answer stands, each with a symbol and a colour of its own: done; done with nothing to show for it, or what the
/// device or the app does not allow, with what to do; failed or refused; or a person's own doing, which is no alarm.
typedef NS_ENUM(NSInteger, MVAnswerTone) { MVAnswerDone,
                                           MVAnswerCaution,
                                           MVAnswerFailed,
                                           MVAnswerNote };

/// What an op answered a pane: a line of progress while it runs, then what it did, or why not and what to do.
@interface MVAnswerView : NSStackView
- (void)sending:(NSString *)words;
/// A send that may take a minute, as a trace's stop does: a spinner by its words, and how long it has taken from `since`.
- (void)sending:(NSString *)words since:(nullable NSDate *)since;
/// The parent's `answer`: a `line` of progress, or `ok` with its `text` and `hint`.
- (void)show:(NSDictionary *)message;
/// What came of an act, or why not, in words already in the Mac's language, said whole with `what` to do under them. The
/// same again, as a read by itself finds the same refusal, moves nothing and is not heard twice.
- (void)tell:(NSString *)words what:(NSString *)what tone:(MVAnswerTone)tone;
/// A send answered where something else says what came of it: it waits no more, and says nothing.
- (void)clear;
/// A send has had no answer yet; `caution`: its answer did it, with nothing to show for it.
@property(nonatomic, readonly) BOOL waiting, caution;
@property(nonatomic, readonly) MVAnswerTone tone;
@property(nonatomic, readonly) NSString *said, *hint;
/// The most its words take of a line; at first the Inspector's width.
@property(nonatomic) CGFloat widest;
@end

/// A pane that asks the parent for what it shows.
@protocol MVAsks <NSObject>
/// Where what it asks goes; none: to the parent.
@property(nonatomic, copy, nullable) void (^onSend)(NSDictionary *message);
/// The parent's answer, and what the pane lists.
- (void)show:(NSDictionary *)message;
@end

/// A pane that sends to the device by an op an agent calls, and shows what came of it.
@protocol MVSendPane <MVAsks>
/// Its first field takes the keyboard, for a person who asked for the pane.
- (void)focus;
/// What it lists, asked of the parent as it shows.
- (void)ask;
@property(nonatomic, readonly) MVAnswerView *answer;
@end

/// A pane of the Send panel, which stands as high as the pane needs.
@protocol MVSendHigh <NSObject>
/// How high it is with all it holds, and with what it cannot scroll nor go without, laid out at its width.
@property(nonatomic, readonly) double high, least;
/// What it holds has changed: in sight, by a move, where it is the links kept.
@property(nonatomic, copy, nullable) void (^onHigh)(BOOL moves);
@end

/// A field of a send pane, by the name a click finds it by: Return sends, and leaving the field does not.
NSTextField *MVSendField(NSString *name, NSString *placeholder, NSString *label, id target, SEL action);
/// The same, unseen as it is typed and never copied out of: for a token.
NSSecureTextField *MVSecretField(NSString *name, NSString *placeholder, NSString *label, id target, SEL action);
/// What a send pane asks: to its `onSend` where a test set one, else to the parent.
void MVPaneSend(NSView<MVAsks> *pane, NSDictionary *message);

/// An app's id typed in `field`, or chosen under a chevron `name` beside it, whose click asks `target` to list them.
NSView *MVAppPlate(NSTextField *field, NSString *name, id target, SEL list);

/// A link to open on the device by `open_link`, what came of it, the links opened here before and those the app named opens.
@interface MVLinkPane : NSView <MVSendPane, MVSendHigh>
/// A link in the field, as typed, and the app where one is given.
- (void)fill:(NSString *)url app:(nullable NSString *)app;
- (void)showApps:(NSDictionary *)message;
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
/// Why the device cannot tell the app's links, where it says so.
@property(nonatomic, readonly) NSString *why;
@end

/// A push to an app by `push`: the types this device takes, the fields of the one chosen or its payload, and what came of it.
@interface MVPushPane : NSView <MVSendPane, MVSendHigh>
/// For a test: what each control shows and whether it can be used, as a person would find it.
@property(nonatomic, readonly) NSDictionary *state;
/// The apps the device lists, as the Apps pane is told them.
- (void)showApps:(NSDictionary *)message;
@end

/// What a test does to the Push pane as a person would.
@interface MVPushPane (Picks)
/// A type chosen and its fields typed, by the op's names.
- (void)fill:(NSDictionary<NSString *, NSString *> *)fields;
/// An app chosen from the chevron's menu and a type from its popup, by the op's names, as a click picks them.
- (NSDictionary *)pick:(NSDictionary *)what;
@end

/// What a row of the Device pane holds: a switch, a choice, a field, a slider, or the controls of what happens once. A
/// kind before MVRowLocation has its controls on the label's line and a value the device reads.
typedef NS_ENUM(NSInteger, MVRowKind) { MVRowSwitch,
                                        MVRowChoice,
                                        MVRowField,
                                        MVRowSlider,
                                        MVRowLocation,
                                        MVRowBiometric,
                                        MVRowCall,
                                        MVRowSms };

/// Where a row's controls send what a person does with them.
@protocol MVConditionTarget <NSObject>
- (void)switched:(NSSwitch *)sender;
- (void)chosen:(NSPopUpButton *)sender;
- (void)typed:(NSTextField *)sender;
- (void)slid:(NSSlider *)sender;
- (void)pressed:(NSButton *)sender;
@end

/// One row of the Device pane: a condition by the op's name for it, its controls, and what the parent last said of it.
@interface MVConditionRow : NSObject
/// Every row, in the order they stand.
+ (NSArray<MVConditionRow *> *)rowsFor:(id<MVConditionTarget>)target;
@property(nonatomic, readonly, copy) NSString *name, *title;
/// The heading the row opens, where it opens one.
@property(nonatomic, readonly, copy, nullable) NSString *heading;
/// The device has not said it yet: the row shows a spinner where its control stands.
@property(nonatomic, readonly) BOOL unread;
@property(nonatomic, readonly) MVRowKind kind;
@property(nonatomic, readonly) NSView *view;
@property(nonatomic, readonly, nullable) NSTextField *field, *from;
@property(nonatomic, readonly, nullable) NSControl *control;
@property(nonatomic, copy, nullable) NSDictionary *said;
/// It can be changed, and was changed here, as the parent last said.
@property(nonatomic, readonly) BOOL can, changed;
/// The device's platform: a choice offers its own, and a row of another platform's stands hidden until the device is read.
@property(nonatomic, copy, nullable) NSString *platform;
- (void)fill;
- (void)enable:(BOOL)on;
/// As the parent last said it, and whether it can be changed, in one step.
- (void)stand:(BOOL)on;
/// Its state in a person's words, and for a test in the op's.
@property(nonatomic, readonly) NSString *state, *shown;
/// A change of it is on its way: the row turns a spinner of its own until the answer comes.
@property(nonatomic) BOOL pending;
/// A change the device did not take, in a person's words, under the row until it is changed again.
@property(nonatomic, copy, nullable) NSString *warning;
/// Whether the device reads `value` as the op names it, by the parent's last word; and how a person reads `value`.
- (BOOL)reads:(NSString *)value;
- (NSString *)titleFor:(NSString *)value;
@end

/// The device's conditions as it reads them, each changed by `set_device`, the op an agent calls, and put back with
/// the rest of what this session changed; what the device cannot do stands disabled, with why. Its head says what was
/// changed here, with Refresh to read the device again.
@interface MVDevicePane : NSView <MVSendPane, MVHeaded>
/// For a test: a condition set as a person sets its control, by the op's names; what it shows, or why it cannot. A
/// certificate is set by its file, as a panel gives it.
- (void)set:(NSString *)name to:(NSString *)value;
- (NSString *)shown:(NSString *)name;
/// A change sent to the parent, one at a time: the pane waits for its answer, saying `words` meanwhile.
- (void)send:(NSString *)what args:(NSDictionary *)args asked:(NSDictionary *)asked saying:(NSString *)words;
@end

/// A pane that reads the device only while it shows: it says so to the parent, as its reads cost the device.
@protocol MVWatches <MVAsks>
/// It shows, as the Inspector says.
@property(nonatomic) BOOL watching;
@end
/// Text to read, select and copy, on a card that scrolls, by the name a click finds it by: a log, a report, a request.
NSTextView *MVReadText(NSString *name, NSString *label, NSView *_Nullable *_Nonnull card);
/// Views one under another, each as wide as the column; and the same filling a pane, edge to edge.
NSStackView *MVPaneStack(NSArray<NSView *> *views, CGFloat spacing);
NSStackView *MVPaneFill(NSView *pane, NSArray<NSView *> *views, CGFloat spacing);
/// A column in what room a pane has, from its top, as wide as the pane, scrolled where it runs past it.
NSScrollView *MVPaneScroll(NSView *column);
/// Buttons side by side, each as wide as the next, across the pane.
NSStackView *MVPaneRow(NSArray<NSView *> *views);
/// A row for a check box or a wait in a column, which stretches what it holds: as wide as its words, from the leading edge.
NSStackView *MVPaneOwnWidth(NSView *view);
/// Tells the parent that a pane, by its name, reads the device or has stopped, at a level where it has one.
void MVPaneWatch(NSView<MVAsks> *pane, NSString *name, BOOL on, NSString *_Nullable level);

/// The log of the app in front as `logs` reads it, as it comes, and the app's crash reports as `crashes` gives them.
@interface MVLogPane : NSView <MVWatches, MVHeaded, MVTakesTextSize>
/// The parent's `crashes`.
- (void)showCrashes:(NSDictionary *)message;
/// What it shows now: its lines as a person reads them, and its crash reports.
@property(nonatomic, readonly) NSArray<NSString *> *shownLines;
@property(nonatomic, readonly) NSArray<MVRow *> *crashRows;
@end

/// A button that is a symbol, in its own ink in either look and in a window behind others, named for a screen reader.
@interface MVSymbolButton : MVBarButton
+ (instancetype)buttonNamed:(NSString *)name symbol:(NSString *)symbol size:(CGFloat)size label:(NSString *)label target:(id)target action:(SEL)action;
- (void)paint:(NSString *)symbol color:(NSColor *)color;
/// It waits for a read under way: a small spinner stands in its symbol's place, at full ink, and it takes no click, as a
/// Mac app's reload shows a read it began. No longer busy, it may be clicked again.
@property(nonatomic) BOOL busy;
/// The spinner it shows while busy; none until it first is.
@property(nonatomic, readonly, nullable) NSProgressIndicator *spinner;
@end

/// One choice among a few sections, each found by its name and said to a screen reader as one of a group: the section
/// chosen, and how many each holds where that is known.
@interface MVSegments : NSView
- (instancetype)initWithNames:(NSArray<NSString *> *)names titles:(NSArray<NSString *> *)titles;
@property(nonatomic) NSInteger chosen;
/// A person chose another.
@property(nonatomic, copy, nullable) void (^onChoose)(NSInteger at);
- (void)setCount:(nullable NSString *)count at:(NSInteger)at;
/// What a screen reader says for a section whose words another control of the window has.
- (void)setHeard:(NSString *)heard at:(NSInteger)at;
/// A section offered or not: one not offered takes no room, and the rest share it.
- (void)setShown:(BOOL)shown at:(NSInteger)at;
/// A section that stands and cannot be chosen now, which says why under the pointer.
- (void)setEnabled:(BOOL)enabled at:(NSInteger)at why:(nullable NSString *)why;
/// How wide it stands with each section's words whole, for a bar that is as wide as what it holds.
@property(nonatomic, readonly) CGFloat wordsWide;
@end

@class MVNetworkNarrow;

/// The words that narrow a list, and what narrows it beside them, by the scope bar over it: what failed among it, and how
/// many did.
@interface MVFilterField : NSView
@property(nonatomic, copy) NSString *words;
@property(nonatomic, readonly) MVNetworkNarrow *narrow;
@property(nonatomic) BOOL failedOnly;
@property(nonatomic) NSUInteger failed;
/// Whether anything narrows the list: words, or anything beside them.
@property(nonatomic, readonly) BOOL narrows;
/// The words or what is beside them changed; and what the scope bar changed of it, said.
@property(nonatomic, copy, nullable) void (^onChange)(void);
- (void)changed:(nullable id)sender;
/// The field takes the keyboard.
- (void)focus;
/// A person goes from it to the list: to what it found, by Return or the arrow down, or by Esc once it is empty. It says
/// whether the list took the keyboard.
@property(nonatomic, copy, nullable) BOOL (^onLeave)(BOOL toFound);
/// It takes words, where there is a list to narrow.
@property(nonatomic) BOOL enabled;
/// What it holds is looked for past the list, in the whole capture: a spinner stands in its mark's place till found.
@property(nonatomic) BOOL searching;
/// Its words are looked for in headers and bodies too, which it says of itself.
@property(nonatomic) BOOL looksInside;
/// No words and nothing beside them, told once.
- (void)clear;
@end

/// The panes of the Inspector and the Send panel, by the index `showPane:` takes.
enum { MVPanePerf,
       MVPaneFlow,
       MVPaneApps,
       MVPaneActivity,
       MVPaneLogs,
       MVPaneNetwork,
       MVPaneAccessibility,
       MVPaneDevice,
       MVPaneLinks,
       MVPanePush,
       MVPaneViews,
       MVPaneData,
       MVPaneDesign,
       MVPanes };

/// The Inspector's tabs: Events, Network, Logs, Data, Screen, Device and Performance.
enum { MVTabs = 7 };
/// The tab a pane stands under, by its place in the row; -1 for a pane of the Send panel.
NSInteger MVTabOf(NSInteger pane);
/// A tab's name, and its panes, the one it shows first first; a pane's own name, as its segment says it. In English.
NSString *MVTabTitle(NSInteger tab);
NSArray<NSNumber *> *MVTabPanes(NSInteger tab);
NSString *MVPaneTitle(NSInteger pane);
/// Every view by its name in View › Inspector, each tab and then its segments, in English.
NSArray<NSString *> *MVInspectorNames(void);
/// View › Inspector: each tab, ⌥⌘ and its number, with its segments under it, each sending `action` with `pane:` and its
/// English name as what it holds.
NSMenu *MVInspectorMenu(SEL action);

/// The stream's numbers, as this process counts them each second.
@interface MVNumbers : NSObject
@property(nonatomic, readonly) NSView *view;
- (void)showStats:(NSDictionary *)stats;
@end

/// What goes in the Inspector: a row of tabs by their names, and the segments of a tab of more than one pane under it,
/// each tab showing the pane it showed last. A pane is made the first time it is shown or told something.
@class MVAppsPane, MVSendPanel;
@interface MVInspector : NSView <MVStaged>
- (instancetype)initWithFrame:(NSRect)frame target:(id)target;
/// The device's own views, which name its stage: in the hub the Inspector stands apart from them, in the room's slot.
@property(nonatomic, weak, nullable) id<MVStaged> of;
/// Its tabs, which the slot it stands in places: in the window's bar over it, or at its top.
@property(nonatomic, readonly) MVPaneTabs *tabs;
/// The device's name as its window says it, for a window of a pane's own.
@property(nonatomic, copy, nullable) NSString *deviceName;
/// The timeline under the device, whose events its first pane lists.
@property(nonatomic, weak, nullable) MVTimeline *timeline;
/// The Network pane's own window, where it was made: it is made as it is first opened.
@property(nonatomic, readonly, nullable) NSWindow *networkWindow;
@property(nonatomic, readonly) MVPerfPane *perf;
@property(nonatomic, readonly) MVFlowPane *flow;
/// The stream's numbers, which stand in no pane of their own.
@property(nonatomic, readonly) NSView *numbers;
@property(nonatomic, readonly) MVActivityPane *activity;
@property(nonatomic, readonly) MVAppsPane *apps;
@property(nonatomic, readonly) MVLinkPane *links;
@property(nonatomic, readonly) MVPushPane *push;
/// Links and Push, in a panel of their own beside the device, made as it is first wanted.
@property(nonatomic, readonly) MVSendPanel *send;
@property(nonatomic, readonly) MVDevicePane *device;
@property(nonatomic, readonly) MVLogPane *logs;
@property(nonatomic, readonly) MVNetworkPane *network;
@property(nonatomic, readonly) MVAuditPane *audit;
@property(nonatomic, readonly) MVViewsPane *views;
@property(nonatomic, readonly) MVDataPane *data;
@property(nonatomic, readonly) MVDesignPane *design;
/// What the Flow pane's `onClick` and the Accessibility and Views panes' `onMark` are, whether that pane is made yet or not.
@property(nonatomic, copy, nullable) void (^onFlowClick)(void);
@property(nonatomic, copy, nullable) void (^onMark)(NSDictionary *_Nullable rect);
/// What the Design pane's `onCompare` is: a comparison came for the window to draw, or none.
@property(nonatomic, copy, nullable) void (^onDesign)(NSDictionary *_Nullable compared);
/// A pane by the index `showPane:` takes, where it is made: what only reads one, or puts it back, has nothing to do in one
/// never shown.
- (nullable NSView *)madePane:(NSInteger)pane;
/// A pane taken out and let go of, as its window goes: each in a pass of its own.
- (void)letGoOfPane:(NSInteger)pane;
/// The Send panel closed where it was made, as its device leaves the window.
- (void)closeSend;
/// The pane chosen put back, where the slot took it out, in the pass after: one made a moment ago stands then too, as it would.
- (void)placeChosen;
/// The pane an `answer` is for, by its name.
- (id<MVAsks>)answering:(NSString *)name;
/// Whether it shows at all, as its window says: a pane that reads the device does so only while it shows.
@property(nonatomic) BOOL open;
/// The pane chosen, by the index `showPane:` takes, and its tab.
@property(nonatomic, readonly) NSInteger chosen;
@property(nonatomic, readonly) NSInteger tab;
/// The pane chosen stands in it: one shown is placed in a pass after it is chosen, and one put back by its slot after that.
@property(nonatomic, readonly) BOOL settled;
/// Whether Performance is the pane chosen.
@property(nonatomic, readonly) BOOL readings;
/// Whether Flow is.
@property(nonatomic, readonly) BOOL flowing;
/// A pane was chosen.
@property(nonatomic, copy, nullable) void (^onPane)(void);
- (void)showPane:(NSInteger)pane;
/// The pane chosen read again as its own Refresh reads it, as ⌘R asks; it can where it has one that may be pressed now.
@property(nonatomic, readonly) BOOL canRefresh;
- (void)refreshPane;
- (void)showStats:(NSDictionary *)stats;
- (void)addActivity:(NSDictionary *)call;
/// A recording as the parent tells it: the AI Client pane's Record Flow shows it too, made now or later.
- (void)showRecording:(NSDictionary *)message;
- (void)showApps:(NSDictionary *)message;
/// For a test, as a person: the app's id typed into Filter, and its row clicked where it stands.
- (void)pokeApp:(NSString *)app;
@end

@interface MVInspector (Views)
/// The pane a name in View › Inspector shows: a segment's own, or the one its tab showed last; -1 for none.
- (NSInteger)paneNamed:(NSString *)name;
/// Whether a name in View › Inspector is the tab chosen, or its segment shown.
- (BOOL)shows:(NSString *)name;
@end

/// Edit › Find: whether the pane shown has a search to type in, and the keyboard put there.
@interface MVInspector (Find)
@property(nonatomic, readonly) BOOL canFind;
- (void)find;
@end

NS_ASSUME_NONNULL_END
