#import "Frame.h"
#import "Ground.h"
#import "Inspector.h"
#import "Poke.h"
#import "Present.h"
#import "Style.h"
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// The picture's view, exactly the device's screen: what a person's mouse, trackpad and keys land on.
@interface MVView : NSView
@property(nonatomic) CGSize picture;
@property(nonatomic) BOOL inputOn;
/// NO until a person's click, where a window starts so: that click goes no further.
@property(nonatomic) BOOL armed;
/// The controls this kind of device has.
@property(nonatomic, copy) NSArray<NSString *> *controls;
/// What a device menu's items go to.
@property(nonatomic, weak, nullable) id menuTarget;
/// The pointer's place is asked about, as the Flow pane shows.
@property(nonatomic) BOOL inspects;
/// What a click does instead of touching the device: `copy` or `assert`; nil: it touches.
@property(nonatomic, copy, nullable) NSString *clickDoes;
/// The pointer over the screen, by what a click on it does.
@property(nonatomic, readonly) NSCursor *shownCursor;
/// What the system's text input holds, before it is typed.
@property(nonatomic, copy, nullable) NSString *composing;
/// A person's mouse came down on it.
@property(nonatomic, copy, nullable) void (^onTouched)(void);
/// Its input was turned on or off, a click armed it, or what a click does changed.
@property(nonatomic, copy, nullable) void (^onInput)(void);
/// A key typed before it took any was said to go nowhere: said once.
@property(nonatomic) BOOL keyDropSaid;
@property(readonly) BOOL takesPointer;
/// Only in a key window a person has clicked, whatever reaches it: what is typed elsewhere is not a device's to have.
@property(readonly) BOOL takesKeys;
- (void)pressButton:(id)sender;
- (NSMenu *)deviceMenu;
/// A rectangle over the element named, as fractions of the picture; nil takes it away.
- (void)showMark:(nullable NSDictionary *)rect;
@end

@interface MVView (Typing) <NSTextInputClient>
/// Text from the Mac's pasteboard to the device.
- (void)paste:(nullable id)sender;
/// Text to the device, past the keyboard's own checks: for what is driven with no key at all.
- (void)typeText:(NSString *)text;
@end

/// The device around the picture. With no frame it holds the picture and nothing else.
@interface MVFrameView : NSView
@property(nonatomic, weak) MVView *screen;
@property(nonatomic) BOOL showsFrame;
@property(nonatomic) MVFrameSpec spec;
/// What the whole of it takes at this screen size.
- (CGSize)bodyFor:(CGSize)screen;
- (void)layOutScreen:(CGSize)screen in:(NSRect)place;
/// A colour around the device; none takes it away.
- (void)setEdge:(nullable NSColor *)color;
- (void)press:(nullable NSString *)name;
@end

/// Where a window of two stands in this room: on its side of the middle, tops level, and never off its left.
NSPoint MVBesideOrigin(NSRect room, NSSize size, BOOL left);
/// Where a window stands in a row of `of` across the screen, at `at` from 1: in the middle of its place, on the screen.
NSPoint MVRowOrigin(NSRect room, NSSize size, NSInteger at, NSInteger of);

typedef NS_ENUM(NSInteger, MVTone) { MVToneLive,
                                     MVToneBusy,
                                     MVToneNeedsYou,
                                     MVToneBad,
                                     MVToneFailed,
                                     MVToneYou,
                                     MVToneYours,
                                     MVToneDrop,
                                     MVTonePast };
/// A state's symbol and colour, as the capsule shows it; the ring around a device takes the same colour.
NSString *MVToneSymbol(MVTone tone);
NSColor *MVToneColor(MVTone tone);

/// All that is happening to a device, and the one thing to say of it now.
@interface MVStatusLine : NSObject
/// A note it said has run out.
@property(nonatomic, copy, nullable) void (^onChange)(void);
/// What it says now.
@property(nonatomic, readonly) NSString *stringValue;
@property(nonatomic, readonly) MVTone tone;
@property(nonatomic, copy, nullable) NSString *name;
/// What the hub's row says under the name: a window of its own has none.
@property(nonatomic, copy, nullable) NSString *about;
@property(nonatomic, copy, nullable) NSString *state;
/// The picture is live, and `state` is only how to say so.
@property(nonatomic) BOOL live;
/// A person has something to do before it can be.
@property(nonatomic) BOOL stuck;
/// What holds it up, by the name `NEEDS` has for it.
@property(nonatomic, copy, nullable) NSString *need;
/// Frames shown a second, where they move.
@property(nonatomic) double rate;
/// How a phone is joined to this Mac.
@property(nonatomic, copy, nullable) NSString *link;
/// An agent is on the device, which the ring says; and a person took it over, where what an agent does waits.
@property(nonatomic) BOOL driven;
@property(nonatomic) BOOL taken;
/// What a measure is at, and how far, as a part of 1.
@property(nonatomic, copy, nullable) NSString *measuring;
@property(nonatomic) double progress;
@property(nonatomic) BOOL recording;
/// Where a touch goes, beside another window.
@property(nonatomic, copy, nullable) NSString *pairing;
/// How a click reaches the device, where it does not yet: "View only", "Click to control".
@property(nonatomic, copy, nullable) NSString *input;
/// What a person is asked for, in the window's language: said before all but a failure, what for where the pointer rests.
@property(nonatomic, copy, nullable) NSString *waitsFor;
/// A touch goes to both.
@property(nonatomic) BOOL both;
/// What went wrong on this device, until a touch lands.
@property(nonatomic, copy, nullable) NSString *failing;
/// Words in its place for a few seconds.
- (void)say:(NSString *)note;
@end

/// A pane of glass around `content`: the system's where it has one, its nearest material where it has not.
NSView *MVGlass(NSView *content, double radius, BOOL holdsControls);
/// A pane comes or goes: a short fade, or at once for a person who asked for less motion.
void MVShowPane(NSView *pane, BOOL shown);
/// Panes that merge as they near each other, and share one pass.
NSView *MVGlassGroup(NSView *content);

/// A window as the window server composites it, to a PNG; NO if it cannot.
BOOL MVWriteWindow(NSWindow *window, NSString *file);
BOOL MVWriteWindowPart(NSWindow *window, NSRect part, NSString *file);
/// The same, the main thread held only to take it: written on a queue of its own, which tells `done` whether it was.
void MVWriteWindowLater(NSWindow *window, NSRect part, NSString *file, void (^done)(BOOL ok));
/// Every word and symbol a window shows, with where it stands from its top left: how its contrast is read off a picture.
NSArray<NSDictionary *> *MVWindowParts(NSWindow *window);

/// The symbol of what holds a device up, by the name `NEEDS` has for it.
NSString *MVNeedSymbol(NSString *_Nullable need);

/// A control's button, however deep in glass it sits.
NSButton *_Nullable MVFindControl(NSView *view, NSString *name);
/// An item of a menu that stands on a view, a row's ⋯ or a choice, by its name.
NSMenuItem *_Nullable MVFindMenuItem(NSView *view, NSString *name);
/// A view by its name, however deep.
NSView *_Nullable MVViewNamed(NSView *view, NSString *name);

/// An image file on the Mac's pasteboard.
void MVCopyImage(NSString *file);

/// A control's words and symbol, by its name.
NSString *MVControlTitle(NSString *name);
NSImage *_Nullable MVControlImage(NSString *name);
NSString *MVControlSymbol(NSString *name);
/// One menu of the table; with `names`, only what they list.
NSMenu *MVControlMenu(NSString *title, NSArray<NSString *> *_Nullable names);
/// One control's item, as its menu has it.
NSMenuItem *MVControlItem(NSString *name);
/// Every control of the table, by its name.
NSArray<NSString *> *MVControlNames(void);
/// A control a device has or has not: one of the Device menu's own.
BOOL MVDeviceControl(NSString *name);
NSMenu *MVMainMenu(NSArray<NSString *> *_Nullable names);
/// Command and an arrow kept for the field, list or tree that has the keyboard, past the menus, until the app ends.
void MVKeepArrowKeys(void);
/// The hub's: the Device menu is read as it opens, from the device chosen, by `devices`.
NSMenu *MVHubMenu(id<NSMenuDelegate> devices);
/// What a device does, then what is taken of its screen.
void MVFillDeviceMenu(NSMenu *menu, NSArray<NSString *> *_Nullable names);

typedef NS_ENUM(NSInteger, MVLiveState) { MVLiveNeutral,
                                          MVLiveGood,
                                          MVLiveWarning,
                                          MVLiveCritical };
/// How a reading stands: what a card says in words and a symbol, as well as a colour.
MVLiveState MVStateOf(NSString *field, double value);
/// How a frame rate stands. It has no right value, as a screen draws what it has to: what can be judged is whether what it
/// drew came on time, and where that is not counted it stands neutral.
MVLiveState MVFramesState(NSDictionary *sample);
/// A measure's reading, or where a device counts no frames the window's own rate; nil for none.
NSNumber *_Nullable MVReadingOf(NSDictionary *sample, NSString *field, NSNumber *_Nullable pictureRate);
/// A reading in the words a person reads it in.
NSString *MVReadingWords(double value, NSString *unit);
/// What a measure's line says it is at, in English as a person reads it, and how far along that is where it counts, as a
/// part of 1: `launch 3 of 6` is Measuring launch 3 of 6, half way. A line with no count is said as it came, its part
/// below 0; no line, nil.
NSString *_Nullable MVMeasuringWords(NSString *_Nullable line, double *part);
/// The system's rounded face, for numbers, each digit as wide as another.
NSFont *MVRoundedFont(CGFloat size, NSFontWeight weight);

static const double MVHudWidth = 188;

/// The live numbers beside the device, as glass cards; a `perf` message each second fills them.
@interface MVHud : NSView
- (void)show:(NSDictionary *)message;
/// Frames shown a second, as the window counts them: what the frame rate says where the device has no count.
- (void)setPictureRate:(double)rate;
/// What a measure's card says now.
- (NSString *)shownFor:(NSString *)field;
- (NSString *)whyFor:(NSString *)field;
@end

/// The red and the amber of a mark, never of words: the palette's own, lifted where those fall under 3:1 or read as brown.
NSColor *MVMarkRed(void);
NSColor *MVMarkAmber(void);

/// One line of a list.
@interface MVRow : NSObject
/// A small mark of how a device is, and the shape that says it where colour is not to be relied on.
@property(nonatomic, nullable) NSColor *dot;
@property(nonatomic, copy, nullable) NSString *dotShape;
@property(nonatomic, copy) NSString *title, *detail;
/// All there is to say of it, where a line has no room.
@property(nonatomic, copy, nullable) NSString *help;
@property(nonatomic, copy, nullable) NSString *symbol;
@property(nonatomic, nullable) NSColor *tint;
/// Its symbol stands on a tile of this colour, and in the tile's place a `picture` file that reads as one, as an app's icon.
@property(nonatomic, nullable) NSColor *tile;
@property(nonatomic, copy, nullable) NSString *picture;
@property(nonatomic, copy, nullable) NSString *key;
/// What a list knows it by from one telling to the next, where its title and key change: its key, or its title, unless set.
@property(nonatomic, copy, null_resettable) NSString *identity;
/// A heading over the rows beneath it, which cannot be chosen.
@property(nonatomic) BOOL header;
/// A row of one line, as a list of lines draws it: its status and its method before `line`, the words it shows in place
/// of its title, `aside` in quiet ink after them, and what stands at its end, such as how long it took. `strong` sets its status in the main ink, `spins`
/// says it is under way, `bad` that it failed, and `says` is the whole of it for a screen reader, whose eyes its mark is not.
@property(nonatomic, copy, nullable) NSString *code, *method, *line, *aside, *ends, *says;
@property(nonatomic) BOOL strong, spins, bad, kept;
/// A heading of such a list: how many rows stand under it, how many of them failed, and whether it is closed over them;
/// and of any row, how deep in a tree it stands, as a folder's file or a view's child, which a list draws as an indent.
@property(nonatomic) NSUInteger count, failed, level;
@property(nonatomic) BOOL closed;
/// What a search finds it by beside what it shows: the words for how it stands, in both of the window's languages.
@property(nonatomic, copy, nullable) NSString *finds;
/// Its line beneath wraps whole where a cut would leave a name unread.
@property(nonatomic) BOOL wraps;
/// It waits, since then: its line beneath stands as every wait does, with a spinner, and says how long once past 3 s.
@property(nonatomic, copy, nullable) NSDate *waitsSince;
/// What a button at its end says, in English: pressed, it is the list's `onButton`, and chooses nothing.
@property(nonatomic, copy, nullable) NSString *button;
/// In a sidebar its button stands only where the pointer is or the row is chosen, so that its title has the room.
@property(nonatomic) BOOL buttonWhenPointed;
/// What it was made of, for a table that sets its parts out in columns; and a request's host, read as its row is made.
@property(nonatomic, nullable) NSDictionary *entry;
/// What a person marked its request with: a colour's name and a note.
@property(nonatomic, copy, nullable) NSDictionary *mark;
@property(nonatomic, copy, nullable) NSString *host;
+ (instancetype)headerNamed:(NSString *)title;
@end

@interface MVList : NSScrollView <NSTableViewDataSource, NSTableViewDelegate>
@property(nonatomic, copy) NSArray<MVRow *> *rows;
@property(nonatomic, copy, nullable) void (^onSelect)(MVRow *_Nullable row);
/// A row is something to press, and none is ever selected: a second click on it means as much as the first.
@property(nonatomic, copy, nullable) void (^onClick)(MVRow *row);
/// A click on the row already chosen, which chooses nothing new: a folder's second click, which closes it.
@property(nonatomic, copy, nullable) void (^onClickChosen)(MVRow *row);
/// A row's own button pressed, by its `key`.
@property(nonatomic, copy, nullable) void (^onButton)(MVRow *row);
@property(nonatomic, readonly, nullable) MVRow *selected;
/// What is chosen now is chosen by a key the list was handed, an arrow's, not by a click.
@property(nonatomic, readonly) BOOL choosingByKey;
- (void)scrollToEnd;
- (void)selectKey:(nullable NSString *)key;
/// The same, the list left where it stands: a row under the fold is come to by the call above, a pass later.
- (void)selectKey:(nullable NSString *)key scrolls:(BOOL)scrolls;
/// Rows of one line each, set in columns, under headings that stay in sight as the list scrolls: for a list of many of
/// one kind. The row chosen wears the house's own mark of it, a heading clicked is `onToggle`'s, rows read again change
/// only where they differ, and a list scrolled to its end follows what comes.
- (void)useLines;
@property(nonatomic, copy, nullable) void (^onToggle)(MVRow *heading);
/// A key pressed while the list has the keyboard, and only then: `open` for Return or Space, `escape`, `delete`.
@property(nonatomic, copy, nullable) void (^onKey)(NSString *key);
/// What a screen reader offers to do with a row, beside choosing it.
@property(nonatomic, copy, nullable) NSArray<NSAccessibilityCustomAction *> * (^rowActions)(MVRow *row);
/// The row chosen comes into sight.
- (void)showSelected;
/// That row comes into sight.
- (void)showRow:(NSUInteger)at;
/// Where a row stands in its window.
- (NSPoint)pointOfRow:(NSUInteger)at;
/// What a secondary click on a row offers, and the row it was on.
@property(nonatomic, nullable) NSMenu *rowMenu;
@property(nonatomic, readonly, nullable) NSString *clickedKey;
/// Rows are matched by key or title, and what comes or goes opens or closes; else a list just shows what it is given.
- (void)letRowsArrive;
@end

/// The layers of a device's screen: its picture, a cutout where it has none, and a dimming.
@interface MVPictureLayers : NSObject
- (instancetype)initInView:(NSView *)view;
/// From any thread. Whether the layer took it.
- (BOOL)showImage:(CVImageBufferRef)image;
- (void)setDimmed:(BOOL)dimmed;
/// `cutout` is in a portrait screen's flipped coordinates; empty for none.
- (void)layOut:(CGSize)screen turns:(int)turns cutout:(CGRect)cutout;
@end

/// Where an element's rectangle stands in a view of this size: the rectangle is from the picture's top left.
NSRect MVMarkFrame(NSDictionary *rect, CGSize size);
/// Text on a pasteboard: a person's is the general one.
void MVCopyText(NSString *text, NSPasteboard *board);

/// The Inspector's least width and its most, and the one it opens at: its seven tabs are named from there in every language.
static const double MVInspectorWidth = 320, MVInspectorMostWidth = 560, MVInspectorOpens = 380;

/// The system's Inspector of one window. It holds the panes of one device at a time, and tells that device when they show or hide.
@interface MVInspectorSlot : NSObject
@property(nonatomic, readonly) NSSplitViewItem *item;
@property(nonatomic, readonly, nullable) NSView *pane;
/// Its width as a person left it, from 320 to 560 points: kept in defaults by `keptAs`, its window's kind and device.
@property(nonatomic, readonly) double width;
@property(nonatomic, copy, nullable) NSString *keptAs;
- (void)hold:(nullable NSView *)pane onMove:(nullable void (^)(void))onMove;
/// What a person chose of it for the window's device, kept by `keptAs` beside its width: whether it stands open, and the
/// pane it shows. A window kept behind keeps nothing, but where a test gave the slot a store of its own.
- (void)keep:(id)value of:(NSString *)part behind:(BOOL)behind;
- (nullable id)keptOf:(NSString *)part;
/// A window under `least` wide goes without it, and has it back when it is wide enough again.
- (void)fitWindow:(double)wide least:(double)least;
@end

/// A side of a window closes while the window is too narrow for it, and opens again only if that is what closed it.
void MVGiveWay(NSSplitViewItem *item, BOOL narrow, BOOL *gaveWay);

/// Where the chosen stand: one fills it, and two share it evenly. Its window's Inspector goes with it.
@interface MVRoomView : NSView
/// Where a stage stands of two; -1 for one alone.
- (NSInteger)sideOf:(NSView *)stage;
/// What stands behind every stage and place.
@property(nonatomic) MVBackdrop *backdrop;
@property(nonatomic) MVInspectorSlot *slot;
/// The toolbar while no device stands here.
@property(nonatomic) NSToolbar *bare;
/// What the sidebar says of a device.
@property(nonatomic, copy, nullable) NSDictionary *_Nullable (^rowOf)(NSString *serial);
/// A stage took the bar and the Inspector: the sidebar says it is the one they speak of.
@property(nonatomic, copy, nullable) void (^tookBar)(NSString *serial, BOOL paired);
/// The devices to show beside the one chosen, a menu item each; nil where none runs.
@property(nonatomic, copy, nullable) NSMenu *_Nullable (^besideMenu)(void);
/// The window of the stage that has the bar: what the menu bar's items of a device go to.
@property(nonatomic, weak, nullable) id holder;
/// What takes the room in place of a device. It stands alone: `opensAfter`, the Inspector is open again once it goes.
@property(nonatomic, nullable) NSView *place;
@property(nonatomic) BOOL opensAfter;
/// What lies over a device: a moment's hint, or what failed until it is closed.
@property(nonatomic, nullable) NSView *note;
/// A goal's steps, at the side of what stands in it.
@property(nonatomic, nullable) NSView *path;
/// Where what the room says of itself is centred: in what a goal's steps leave.
@property(nonatomic, nullable) NSLayoutConstraint *middle;
@end

/// A device's controls as the system's own toolbar.
@interface MVToolbar : NSObject <NSToolbarDelegate>
/// `groups` by what each is for: `pair`, `device`, `capture` and `view`; `kind`, its window's, `hub` or `window`, whose
/// bars a person customizes as one. A bar of no groups is not customized.
- (instancetype)initWithGroups:(NSDictionary<NSString *, NSArray<NSString *> *> *)groups kind:(NSString *)kind target:(id)target action:(SEL)action;
- (NSToolbar *)toolbar;
/// Where a person's set and whether the bar shows are kept: the app's defaults, a test's own, or none, for a window kept
/// behind, which reads none either.
@property(nonatomic, nullable) NSUserDefaults *store;
/// What stands for a control, for a word on it, or a click.
- (nullable NSButton *)buttonNamed:(NSString *)name;
/// What stands left of the capsule: the device's name, and a line under it. Its controls say the same to a screen reader.
- (void)setName:(NSString *)name about:(nullable NSString *)about;
- (void)hideInspectorSwitch:(BOOL)hidden;
@property(nonatomic, readonly) MVCapsule *capsule;
/// The view a hub's bar stands over: its end ends the title's room on a bar with no capsule, and the capsule's.
@property(nonatomic, weak, nullable) NSView *within;
/// A control's symbol now, in its own ink.
- (void)paint:(NSString *)name symbol:(NSString *)symbol color:(NSColor *)color;
@end

/// All of a device's views: the whole of a window of its own, or what stands in a room of the hub's.
@interface MVRootView : NSView <MVStaged>
/// The device it is, where a process holds more than one.
@property(nonatomic, copy, nullable) NSString *stage;
@property(nonatomic, copy, nullable) void (^onResize)(void);
/// The ground it paints in a window of its own, painted again as the Mac goes light or dark; a room paints its own.
@property(nonatomic, weak, nullable) MVBackdrop *backdrop;
@end

/// One device's stream and what shows it. A process with one has one stage, with no name.
@interface MVStage : NSObject <MVSink>
- (instancetype)initNamed:(nullable NSString *)name room:(nullable NSView *)room windowless:(BOOL)windowless;
@property(nonatomic) BOOL behind;
@property(nonatomic) BOOL poses;
/// It has gone, in a process that goes on.
@property(nonatomic, copy, nullable) void (^onGone)(void);
- (void)handle:(NSString *)op message:(NSDictionary *)m;
/// A tick needs nothing of the main thread.
- (void)tick:(NSDictionary *)message;
/// This second's numbers, which the parent hears as being this stage's.
- (NSDictionary *)report;
- (void)showReport:(NSDictionary *)report;
/// A movie being made ends with what it holds, and the parent is told, with `why` if it ended early; NO where none was
/// being made. From any thread.
- (BOOL)endRecording:(nullable NSString *)why;
@end

/// The sheet that makes a new simulator or emulator, from what the parent says can be made.
/// A system a new device may run, as a person reads it.
NSString *MVSystemName(NSDictionary *row);

@class MVPlace;

/// The window of `appdyno hub`: what its parent says is there, and what a person asks of it.
@interface MVHub : NSObject <NSWindowDelegate, NSSearchFieldDelegate, NSMenuDelegate>
- (instancetype)initWithShow:(MVShow)how poses:(BOOL)poses;
/// Where the device chosen stands.
@property(nonatomic, readonly) NSView *room;
/// What the parent was told to show.
@property(nonatomic, readonly, nullable) NSString *chosen;
- (void)show:(NSDictionary *)message;
- (void)sayNote:(NSString *)note;
/// How the device chosen is, where no picture of it stands yet.
- (void)showStatus:(NSDictionary *)message;
/// Presses a device's button as a person does.
- (void)poke:(NSDictionary *)message;
@end

@interface MVHub (Rows)
- (void)listDevices;
- (nullable NSDictionary *)rowFor:(NSString *)serial;
- (void)sayWhatMoved;
/// What the sidebar lists, for a look at it.
- (NSArray<NSString *> *)rowTitles;
- (BOOL)sidebarClosed;
@end

@interface MVHub (PlaceShown)
/// One more place under the devices, last added last.
- (void)addPlace:(MVPlace *)place;
- (void)choosePlace:(MVPlace *)place;
/// The place standing, if one is.
- (nullable NSView *)placeShown;
/// A device comes back into the room: the Inspector it had comes with it.
- (void)leavePlaceFor:(nullable NSDictionary *)device;
@end

NS_ASSUME_NONNULL_END
