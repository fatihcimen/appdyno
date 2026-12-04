// The Inspector beside a device and the panes it holds.
#import "Style.h"
#import "Viewer.h"
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@class MVAuditPane, MVDataPane, MVRow, MVViewsPane;

/// A longer look at the readings, and the real measures of the app in front, which the parent runs.
@interface MVPerfPane : NSView
- (instancetype)initWithFrame:(NSRect)frame target:(id)target;
- (void)setPictureRate:(double)rate;
- (void)show:(NSDictionary *)message;
- (void)showMeasuring:(NSString *)line;
- (void)showMeasured:(NSDictionary *)result;
/// What was measured on this device before, newest first, and the name of the app a measure restarts.
- (void)showHistory:(NSDictionary *)message;
/// What the last measure came to, and how a line of the readings stands.
- (NSString *)lastResult;
- (BOOL)lastMarked;
- (NSString *)shownFor:(NSString *)field;
@end

/// Words of a pane, and a heading over them.
NSTextField *MVPaneNote(NSString *text);
NSTextField *MVPaneHeading(NSString *text);

/// What an agent did on this device, as runs of work.
@interface MVActivityPane : NSView
- (void)add:(NSDictionary *)call;
/// The newest line, for a look at what it says, how many lines stand, and where the first is in its window.
- (NSString *)firstLine;
- (NSUInteger)lines;
- (NSPoint)firstLinePoint;
@end

/// What a person's clicks have written, and what is under the pointer, as the parent says.
@interface MVFlowPane : NSView
- (instancetype)initWithFrame:(NSRect)frame target:(id)target;
/// What a click on the device does instead of touching it; nil: it touches.
@property(nonatomic, readonly, nullable) NSString *clickDoes;
/// A person chose what a click does.
@property(nonatomic, copy, nullable) void (^onClick)(void);
/// The window says what the pointer is over.
@property(nonatomic) BOOL looking;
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

/// What an op answered a pane: a line of progress while it runs, then what it did, or why not and what to do.
@interface MVAnswerView : NSStackView
- (void)sending:(NSString *)words;
/// The parent's `answer`: a `line` of progress, or `ok` with its `text` and `hint`.
- (void)show:(NSDictionary *)message;
/// A send has had no answer yet.
@property(nonatomic, readonly) BOOL waiting;
@property(nonatomic, readonly) NSString *said, *hint;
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

/// A field of a send pane, by the name a click finds it by: Return sends, and leaving the field does not.
NSTextField *MVSendField(NSString *name, NSString *placeholder, NSString *label, id target, SEL action);
/// The same, unseen as it is typed and never copied out of: for a token.
NSSecureTextField *MVSecretField(NSString *name, NSString *placeholder, NSString *label, id target, SEL action);
/// What a send pane asks: to its `onSend` where a test set one, else to the parent.
void MVPaneSend(NSView<MVAsks> *pane, NSDictionary *message);

/// The apps a device listed, as dictionaries with an id, by their names as a person reads them: a UI test's runner is none.
NSArray<NSDictionary *> *MVOfferedApps(id _Nullable apps);
/// An app's id typed in `field`, or chosen under a chevron `name` beside it, popped under the plate: a menu of the app in
/// `front`, the person's `own`, then the rest `listed`, each once, `chosen` checked, a pick sent to `target` as `action`.
NSView *MVAppPlate(NSTextField *field, NSString *name, id target, SEL list);
NSMenu *MVAppsMenu(NSString *_Nullable front, NSArray<NSDictionary *> *_Nullable own, NSArray<NSDictionary *> *_Nullable listed, NSString *_Nullable chosen, id target, SEL action);
void MVPopAppsMenu(NSMenu *menu, NSView *plate);

/// A link to open on the device by `open_link`, what came of it, the links opened here before and those the app named opens.
@interface MVLinkPane : NSView <MVSendPane>
/// A link in the field, as typed, and the app where one is given.
- (void)fill:(NSString *)url app:(nullable NSString *)app;
- (void)showApps:(NSDictionary *)message;
@property(nonatomic, readonly) NSArray<MVRow *> *rows;
/// Why the device cannot tell the app's links, where it says so.
@property(nonatomic, readonly) NSString *why;
@end

/// A push to an app by `push`: the types this device takes, the fields of the one chosen or its payload, and what came of it.
@interface MVPushPane : NSView <MVSendPane>
/// For a test: a type chosen and its fields typed, by the op's names.
- (void)fill:(NSDictionary<NSString *, NSString *> *)fields;
/// For a test: what each control shows and whether it can be used, as a person would find it.
@property(nonatomic, readonly) NSDictionary *state;
/// For a test: an app chosen from the chevron's menu and a type from its popup, by the op's names, as a click picks them.
- (NSDictionary *)pick:(NSDictionary *)what;
/// The apps the device lists, as the Apps pane is told them.
- (void)showApps:(NSDictionary *)message;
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
/// the rest of what this session changed; what the device cannot do stands disabled, with why.
@interface MVDevicePane : NSView <MVSendPane>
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
/// Buttons side by side, each as wide as the next, across the pane.
NSStackView *MVPaneRow(NSArray<NSView *> *views);
/// Tells the parent that a pane, by its name, reads the device or has stopped, at a level where it has one.
void MVPaneWatch(NSView<MVAsks> *pane, NSString *name, BOOL on, NSString *_Nullable level);

/// The log of the app in front as `logs` reads it, as it comes, and the app's crash reports as `crashes` gives them.
@interface MVLogPane : NSView <MVWatches>
/// The parent's `crashes`.
- (void)showCrashes:(NSDictionary *)message;
/// What it shows now: its lines as a person reads them, and its crash reports.
@property(nonatomic, readonly) NSArray<NSString *> *shownLines;
@property(nonatomic, readonly) NSArray<MVRow *> *crashRows;
@end

/// The rules the probe holds for the app's requests, as `network` `mock` lists them: one added, changed, turned off
/// and on, or removed here is set by that op.
/// A request's row in the pane's list, its host left to the heading it stands under, and one still under way as that;
/// its figures in a line; the key a person's choice of it is kept by; and rows under a heading for each host.
MVRow *MVNetworkRow(NSDictionary *entry, NSUInteger at);
NSString *MVNetworkFigures(NSDictionary *entry);
NSString *MVNetworkKey(NSDictionary *entry, NSUInteger at);
/// Rows under the heading of their host, each heading with how many it has and how many failed, or as `whole` counts the
/// whole capture by host where given; a host in `closed` keeps its heading alone.
NSArray<MVRow *> *MVNetworkGrouped(NSArray<MVRow *> *rows, NSSet<NSString *> *_Nullable closed, NSDictionary *_Nullable whole);
/// How many of the rows failed.
NSUInteger MVNetworkBad(NSArray<MVRow *> *rows);
/// Whether a request failed: refused by its server or lost on its way, and not by a rule's doing.
BOOL MVNetworkFailed(NSDictionary *entry);
/// How long and how much, as a person reads them: ms, then seconds, then minutes; B, KB, MB to three figures.
NSString *MVNetworkTook(double ms);
NSString *MVNetworkSize(double bytes);
/// A request's phases as the session measured them, each a name here, its milliseconds and its key; and what it says of its connection.
NSArray<NSArray *> *MVNetworkPhases(NSDictionary *timings);
NSString *MVNetworkConnection(NSDictionary *timings);
/// Why a request's detail has no headers and bodies, where it has none.
NSString *_Nullable MVNetworkNotKept(NSDictionary *detail);
/// One request whole as text, from the parts the parent gives, each part named in the Mac's language.
NSString *MVNetworkDetailText(NSDictionary *detail);

/// A way a rule fails a request, and a rule whole, as a person reads them: what it takes, and then what it does.
NSString *MVNetworkFailWord(NSString *fail);
NSString *MVNetworkRuleSentence(NSDictionary *rule);

/// A rule as fields, each under its name, with its line for who would rather type it. The parent reads a line into
/// them and writes them as one.
@interface MVNetworkRuleForm : NSView
/// A field changed; and enter was pressed in one.
@property(nonatomic, copy, nullable) void (^onEdit)(void);
@property(nonatomic, copy, nullable) void (^onSubmit)(void);
/// What the fields hold, by the names the parent reads a rule's parts by: none for one left empty.
@property(nonatomic, readonly) NSDictionary<NSString *, NSString *> *fields;
/// The rule's line, whether it shows, and whether it was typed in last: then it is what is saved, and not the fields.
@property(nonatomic, copy) NSString *line;
@property(nonatomic) BOOL asText;
@property(nonatomic, readonly) BOOL typed;
- (void)show:(nullable NSDictionary *)fields line:(nullable NSString *)line;
@end

/// The probe's rules, each as a sentence with its switch; one chosen, or a new one, opens under the list to be written.
@interface MVNetworkRules : NSView
/// Where a change goes: one rule saved, removed or switched, by its name.
@property(nonatomic, copy, nullable) void (^onSend)(NSDictionary *message);
/// A rule made of a request's answer was added: the person goes back to the request.
@property(nonatomic, copy, nullable) void (^onDone)(void);
/// The parent's rules, each with its line, its parts, what it took, and whether it is off.
- (void)show:(NSArray<NSDictionary *> *)rules;
/// A rule opened to be added, as one made of a request's answer, by its line and its parts.
- (void)fill:(NSString *)line fields:(nullable NSDictionary *)fields;
/// What the capture holds beside its rules: whether a failed request fails an action, and one no rule takes fails.
- (void)showStrict:(BOOL)strict unmatched:(BOOL)fails;
@property(nonatomic, readonly) MVNetworkRuleForm *form;
@property(nonatomic, readonly) NSUInteger count;
/// What each rule's row says, whole.
@property(nonatomic, readonly) NSArray<NSString *> *says;
/// A rule is open under the list; it went from the list by another's doing, and the pane says so; it was made of a request's answer.
@property(nonatomic, readonly) BOOL editing, moved, fromRequest;
@end

/// A button that is a symbol, in its own ink in either look and in a window behind others, named for a screen reader.
@interface MVSymbolButton : MVBarButton
+ (instancetype)buttonNamed:(NSString *)name symbol:(NSString *)symbol size:(CGFloat)size label:(NSString *)label target:(id)target action:(SEL)action;
- (void)paint:(NSString *)symbol color:(NSColor *)color;
@end

/// One choice among a few sections, each found by its name and said to a screen reader as one of a group: the section
/// chosen, and how many each holds where that is known.
@interface MVSegments : NSView
- (instancetype)initWithNames:(NSArray<NSString *> *)names titles:(NSArray<NSString *> *)titles small:(BOOL)small;
@property(nonatomic) NSInteger chosen;
/// A person chose another.
@property(nonatomic, copy, nullable) void (^onChoose)(NSInteger at);
- (void)setCount:(nullable NSString *)count at:(NSInteger)at;
/// A section offered or not: one not offered takes no room, and the rest share it.
- (void)setShown:(BOOL)shown at:(NSInteger)at;
@end

/// The words that narrow a list, with the scope of what failed beside them: its count, and whether it is on.
@interface MVFilterField : NSView
@property(nonatomic, copy) NSString *words;
@property(nonatomic) BOOL failedOnly;
@property(nonatomic) NSUInteger failed;
/// The words or the scope changed.
@property(nonatomic, copy, nullable) void (^onChange)(void);
/// The field takes the keyboard.
- (void)focus;
@end

/// A request's headers, each group under its name, and a body as it was sent, set out to be read where it is JSON.
NSAttributedString *MVNetworkHeadersText(NSArray<NSArray *> *groups);
NSAttributedString *MVNetworkBodyText(NSString *text);
NSString *MVNetworkBodyKind(NSString *text);
/// A socket's or a stream's messages as the parent gives them: each with when, which way, what and how long, then its
/// text; how many there are and match; why there are none to show; and the field whose words the op chooses them by.
NSAttributedString *MVNetworkMessagesText(NSArray *messages);
NSString *MVNetworkMessagesCount(NSDictionary *said);
NSString *_Nullable MVNetworkMessagesNone(NSDictionary *_Nullable said, NSDictionary *entry, BOOL live);
NSSearchField *MVNetworkMessagesFind(id target, SEL action);

/// One request on a card: how it ended and what there is to do with it, its address, how its time was spent, and its
/// headers, what it sent and what came back, one at a time.
@interface MVNetworkDetailView : NSView
/// The request as the list has it, shown at once; `reading` while its parts are asked for.
- (void)showEntry:(NSDictionary *)entry reading:(BOOL)reading;
/// Its parts, as the parent gives them.
- (void)showParts:(NSDictionary *)parts;
/// A capture runs, so that the request can be copied and mocked; real values show; and it has the whole pane.
@property(nonatomic) BOOL live, real, full;
/// Why it has no headers and bodies to show, where the pane knows: the capture ended, or was started without them.
@property(nonatomic, copy, nullable) NSString *why;
/// Why what acts on it is off, where not that the capture ended; and the request forgotten, as another source's come.
@property(nonatomic, copy, nullable) NSString *offWhy;
- (void)forget;
/// A button of its head was pressed, by its name: `networkCurl`, `networkMockFrom`, `networkFull`.
@property(nonatomic, copy, nullable) void (^onAct)(NSString *name);
/// A request a rule holds: its parts as the parent gives them, to edit; and what it is let go with, or failed by.
- (void)showHeld:(NSDictionary *)held;
@property(nonatomic, copy, nullable) void (^onHeld)(NSDictionary *control);
/// A request's parts to edit and send again from this Mac, as the parent gives them: its editor opens on them.
- (void)showRepeat:(NSDictionary *)form;
/// The section that shows: headers, request, response, messages. All it holds as text; its head; and what its well shows.
@property(nonatomic, readonly) NSInteger section;
@property(nonatomic, readonly) NSString *text, *head, *shown;
/// A socket's or a stream's messages, as the parent gives them for the request shown; and the words they are sought by.
- (void)showMessages:(NSDictionary *)said;
@property(nonatomic, readonly) NSString *messageWords;
@end

/// A pane with a control of its own on the line of its name, which the Inspector places there while the pane shows.
@protocol MVTitled <NSObject>
@property(nonatomic, readonly) NSView *titleTool;
@end

/// The app's requests as `capture_network` gives them, the ways this device has to see them, and what a person needs
/// where none. By the probe it also keeps headers and bodies, holds rules and slows the app's network.
@interface MVNetworkPane : NSView <MVWatches, MVTitled>
@property(nonatomic, readonly) MVAnswerView *answer;
/// The requests listed, without the headings of their hosts.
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

/// The question the pane asks where a stop ends rules, a speed or another's capture.
@interface MVNetworkPane (Stop)
/// Stop pressed: asked first where it ends what a person may not mean to lose, else stopped at once.
- (void)askStop;
/// Whether the window may close now: no, while it asks first, where closing ends a capture it started that holds what it did not make.
- (BOOL)closes;
@end
/// The same of every Network pane in a window, as it closes or the app quits: no, while one asks first.
BOOL MVCapturesClose(NSWindow *window);

/// The panes of the Inspector, by the index `showPane:` takes, in the order their symbols stand.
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
       MVPanes };

/// The stream's numbers, as this process counts them each second.
@interface MVNumbers : NSObject
@property(nonatomic, readonly) NSView *view;
- (void)showStats:(NSDictionary *)stats;
@end

/// What goes in the Inspector: a row of symbols, one to a pane, and the name of the one chosen on a line of its own. A pane
/// is made the first time it is shown or told something.
@class MVAppsPane;
@interface MVInspector : NSView <MVStaged>
- (instancetype)initWithFrame:(NSRect)frame target:(id)target;
/// The device's own views, which name its stage: in the hub the Inspector stands apart from them, in the room's slot.
@property(nonatomic, weak, nullable) id<MVStaged> of;
@property(nonatomic, readonly) MVPerfPane *perf;
@property(nonatomic, readonly) MVFlowPane *flow;
/// The stream's numbers, which stand in no pane of their own.
@property(nonatomic, readonly) NSView *numbers;
@property(nonatomic, readonly) MVActivityPane *activity;
@property(nonatomic, readonly) MVAppsPane *apps;
@property(nonatomic, readonly) MVLinkPane *links;
@property(nonatomic, readonly) MVPushPane *push;
@property(nonatomic, readonly) MVDevicePane *device;
@property(nonatomic, readonly) MVLogPane *logs;
@property(nonatomic, readonly) MVNetworkPane *network;
@property(nonatomic, readonly) MVAuditPane *audit;
@property(nonatomic, readonly) MVViewsPane *views;
@property(nonatomic, readonly) MVDataPane *data;
/// What the Flow pane's `onClick` and the Accessibility and Views panes' `onMark` are, whether that pane is made yet or not.
@property(nonatomic, copy, nullable) void (^onFlowClick)(void);
@property(nonatomic, copy, nullable) void (^onMark)(NSDictionary *_Nullable rect);
/// A pane by the index `showPane:` takes, where it is made: what only reads one, or puts it back, has nothing to do in one
/// never shown.
- (nullable NSView *)madePane:(NSInteger)pane;
/// A pane taken out and let go of, as its window goes: each in a pass of its own.
- (void)letGoOfPane:(NSInteger)pane;
/// The pane chosen put back, where the slot took it out: one made a moment ago stands in the pass after, as it would.
- (void)placeChosen;
/// The pane an `answer` is for, by its name.
- (id<MVAsks>)answering:(NSString *)name;
/// Whether it shows at all, as its window says: a pane that reads the device does so only while it shows.
@property(nonatomic) BOOL open;
/// The pane chosen, by the index `showPane:` takes.
@property(nonatomic, readonly) NSInteger chosen;
/// Whether Performance is the pane chosen.
@property(nonatomic, readonly) BOOL readings;
/// Whether Flow is.
@property(nonatomic, readonly) BOOL flowing;
/// A pane was chosen.
@property(nonatomic, copy, nullable) void (^onPane)(void);
- (void)showPane:(NSInteger)pane;
- (void)showStats:(NSDictionary *)stats;
- (void)addActivity:(NSDictionary *)call;
- (void)showApps:(NSDictionary *)message;
/// For a test, as a person: the app's id typed into Filter, and its row clicked where it stands.
- (void)pokeApp:(NSString *)app;
@end

NS_ASSUME_NONNULL_END
