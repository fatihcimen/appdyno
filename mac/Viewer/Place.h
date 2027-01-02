// What the hub's places are made of: AI Clients and Help, which take the room and hold no device.
#import "Passes.h"
#import "Style.h"
#import "Window.h"
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@class MVClientsPane, MVConnectPane, MVHelpPane, MVRow, MVToolRows;

/// A button in a colour of its own in any window, in one of three weights. Filled is the one act a page or a window is
/// for, one in sight at most. On the accent's tint, a quiet one with a `hue`, is the act of a pane beside a window that has
/// its own. `quiet` alone is every other. `begins` gives a filled one the gradient, which is the first run's; `tall` is for
/// the one act that leads a page. One that cannot be pressed is a plain plate, whichever it is.
@interface MVAccentButton : MVBarButton <MVOver>
@property(nonatomic) BOOL quiet;
@property(nonatomic) BOOL begins;
@property(nonatomic) BOOL tall;
@property(nonatomic, nullable) NSColor *hue;
@end

/// A list that ticks itself, on one line from what is done to what is later. An item has `title`, `state` (`done`, `now`,
/// `later`, or `runs` for one under way), may say more under its title (`detail`, and `wrong` for why it was not done), and
/// may have a control at its `end`.
@interface MVStepper : NSStackView
- (void)showItems:(NSArray<NSDictionary *> *)items;
@end
MVStepper *MVNewStepper(void);

/// A colour darkened only as far as white words on it need, for this window's look.
NSColor *MVFillFor(NSColor *color);
/// A tinted square with a symbol, as a part of a page wears it.
NSView *MVTile(NSString *symbol, NSColor *color, CGFloat side);
/// A picture file as a tile, as an app's icon stands: the tile of `color` where the file reads as no picture.
NSView *MVPictureTile(NSString *file, NSColor *color, CGFloat side);
/// A word of how something stands, in a capsule, with its symbol.
NSView *MVChip(NSString *symbol, NSString *words, NSColor *color);
void MVChipSay(NSView *chip, NSString *words);
/// A new view arrives: a fade, and a short slide for a person who has not asked for less motion.
void MVSlideIn(NSView *view, double from);

/// A place of the sidebar that is no device: chosen, it takes the room.
@interface MVPlace : NSObject
@property(nonatomic, copy) NSString *title;
@property(nonatomic, copy) NSString *symbol;
/// Its page, made by `make` as it is first asked for.
@property(nonatomic) NSView *view;
@property(nonatomic, copy, nullable) NSView * (^make)(void);
@end

/// AI Clients and Help, each a place of the hub.
@interface MVHub (Places)
- (void)addOwnPlaces;
/// Where this Mac has no device at all and can make none, Connect a Phone stands, by itself.
- (void)offerConnect;
/// The app in front of the last device, asked of the parent for a page whose requests name it.
- (void)askFront;
- (void)goTo:(NSString *)title;
/// View › a place, by its title: there with the sidebar put away too.
- (void)openPlace:(NSMenuItem *)item;
- (BOOL)standsAt:(NSString *)title;
/// A phone listed by now that got ready, and what to try on it.
- (void)openWaiting;
- (void)leaveNote;
/// What failed, said over the live picture, where the room's own words stand hidden.
- (void)sayOverPicture:(NSString *)said;
/// Each page of the hub's own, made as it is first asked for.
@property(nonatomic, readonly) MVConnectPane *connectPane;
@property(nonatomic, readonly) MVHelpPane *helpPane;
@property(nonatomic, readonly) MVClientsPane *clientsPane;
/// The device the places act on as the list says it is now, and the list their heads offer.
- (void)fillPlaces;
/// A device chosen at a place's head.
- (void)placeChose:(NSDictionary *)device;
/// What the parent says of clients.
- (void)showClients:(NSDictionary *)message;
- (void)openHelp:(nullable id)sender;
- (void)pokeClick:(NSString *)name;
- (void)pokeRow:(NSString *)title;
- (void)pokeBoard;
@end

/// The first launch's welcome, in the hub's room: the dragon's moment, and under it from the start the three things to do
/// first, each ticked once done, wherever it was done.
@interface MVHub (Welcome)
/// Once for this Mac's user, in the first room a person sees with nothing in it: never again by itself. It waits for the
/// hub's first list; where a device runs then, the room is the device's, and the welcome waits for the next launch.
- (void)welcomeOnce;
/// The hub's list came whole, no kind still being listed: the welcome that waited for it stands, where the room has
/// nothing in it.
- (void)welcomeIfWaiting;
/// Help → Welcome, whenever it is asked for: it plays again, over whatever stood in the room, which stays behind it.
- (void)openWelcome:(nullable id)sender;
/// What the welcome's button asked for: `first`, the room's own button; `open`, the device that runs; a kind to make one
/// of; or a place's title. A device started or made from it stands behind it.
- (void)welcomeChose:(NSString *)step;
- (void)standBehind:(NSDictionary *)device;
/// The device behind it takes the room, where it stands.
- (void)leaveWelcome;
/// What the parent said of the clients, for its second step; and what failed, for its first.
- (void)welcomeHeard:(NSDictionary *)message;
- (void)welcomeFailed:(NSString *)said;
/// The welcome leaves, and the room shows what it would without it.
- (void)skipWelcome:(nullable id)sender;
/// Its steps ticked as the list now says, the one to do now open, and its first button named as the room's.
- (void)tickWelcome;
/// While it stands in the room, for a test.
@property(nonatomic, readonly, nullable) NSView *welcomePage;
@end
/// The welcome's movie for a test, which no parent names one to; nil, and it is the parent's again.
void MVWelcomeMovie(NSURL *_Nullable movie);

/// Opens a page or a file outside this window, as a person's click asks; a window kept behind only notes it.
void MVOpenOutside(NSString *where);
NSString *_Nullable MVLastOpened(void);

/// What a scroll view scrolls, laid out from its top down.
@interface MVPageView : NSView
@end

/// What an empty field asks for, in the quiet ink every other word of the app has: the system's own is under 4:1.
void MVFieldHint(NSTextField *field, NSString *words);

/// A page of one column, as wide as it reads well, that scrolls in what room it has.
NSScrollView *MVPlacePage(NSView *column);
/// A column's views past its first `shown`, each added in a pass of its own once the column is first in a window: a
/// place's first pass lays out and draws what stands at its top, where each paragraph that wraps is laid out twice.
void MVPlaceLater(NSStackView *column, NSUInteger shown);
/// The column's next view, made as well as added in a pass of its own, after those of `MVPlaceLater`: what few open.
void MVPlaceMadeLater(NSStackView *column, NSView * (^make)(void));
/// Words that wrap to the page, to as many lines as they take.
NSTextField *MVParagraph(NSString *text, MVStyle style);
/// A client's Test, a line for each of its steps; `act` stands at the end of the one it is of: what puts right the one that
/// failed, or has the screen read of the device a step names.
NSView *MVClientSteps(NSArray<NSDictionary *> *steps, NSButton *_Nullable act);
/// Words of a client, where what stands in backticks is a thing to type.
NSTextField *MVNoteText(NSString *text);
/// A column of views, each as wide as the column.
NSStackView *MVPlaceColumn(NSArray<NSView *> *views, CGFloat spacing);
/// A control of a place, by the name a real click finds it by; it answers the first click, as this window is seldom the key one.
NSButton *MVPlaceButton(NSString *title, NSString *name, id target, SEL action);
/// The one a person came to a pane of the Inspector for, on the accent's tint; at most one in a pane. The filled one is for
/// what a whole window is there to begin.
NSButton *MVPlaceMain(NSString *title, NSString *name, id target, SEL action);
/// A button of a kind that draws itself and says its own size, sized to that: `buttonWithTitle:` and its kin size each by
/// the system's cell first, which on macOS 26 is a layout of its own at half a millisecond a button.
id MVMadeButton(Class kind, NSString *title, id _Nullable target, SEL _Nullable action);
/// A checkbox, laid out by its window: `checkboxWithTitle:` sizes it first by the system's cell, on macOS 26 a layout of
/// SwiftUI's at nearly two milliseconds a box.
NSButton *MVCheckbox(NSString *title, id target, SEL action);
/// The one button of a row or card a person came for.
MVAccentButton *MVPlacePrimary(NSString *title, NSString *name, id target, SEL action);
/// The one act of an empty state: what a person does there first.
MVAccentButton *MVPlaceBegin(NSString *title, NSString *name, id target, SEL action);
/// The button as a screen reader says it, with what it is of, where a page has several of one word.
NSButton *MVSaidOf(NSButton *button, NSString *what);
/// A ground a little off the page's for what belongs together, `tall` above and below what it holds.
NSView *MVCard(NSView *content, CGFloat tall);
/// The same, with `wide` at its sides.
NSView *MVCardInset(NSView *content, CGFloat tall, CGFloat wide);
/// `content` in `holder`, in from each of its edges by this much; the holder. A column as wide as its parts takes no
/// insets of its own at their sides: it stands them at its trailing edge.
NSView *MVInsetIn(NSView *holder, NSView *content, NSEdgeInsets by);
/// What belongs to the row above it.
NSView *MVIndented(NSView *view, CGFloat left);
/// What lies over a device for a moment, on a solid ground of its own.
@interface MVNoteView : NSView
@end
NSView *MVNote(NSView *content);
/// Words that take the room they have, with what is pressed at the row's end.
NSView *MVPlaceRow(NSView *words, NSArray<NSView *> *ends);
/// A line between the rows of a card.
NSView *MVSeparator(void);
/// What a field or an editor stands on. While a person types in it, its edge has the colour the system's own fields wear.
NSView *MVPlate(void);
/// A field on a card, on a plate of the palette's: the system's bezel is a black slab on a dark card.
NSView *MVFieldPlate(NSTextField *field, NSView *_Nullable end);
/// A scrolling editor with the same fill and outline as a single-line field.
NSView *MVEditorPlate(NSScrollView *scroll);
/// A word to the parent, for AI Clients and Help alike.
void MVAskClients(NSString *what, NSDictionary *more);
/// A self test hears those words itself, as it has no parent.
void MVTapAsks(void (^_Nullable tap)(NSDictionary *message));
/// The app last named as in front of a device: a place stands where no device does, and a prompt still needs its name.
void MVNoteFrontApp(NSString *_Nullable name, NSString *_Nullable appId);
NSString *_Nullable MVFrontApp(void);
/// The same app by its id, as a command takes it: what was measured is kept by the id, and by a name nothing is found.
NSString *_Nullable MVFrontAppId(void);
/// Text as it is typed or stored, to be read exactly and selected.
NSTextField *MVCodeText(NSString *text);
/// A picture, from its file's path or its bytes, decoded no larger than a view of `points` draws it on this Mac's
/// sharpest screen, at the size in points it says it is; and its own size in pixels. A phone's screen or a photo decoded
/// whole is many times what such a view shows. Nil where it holds none.
NSImage *_Nullable MVPictureFitting(id source, NSSize points, CGSize *_Nullable pixels);
/// How large a picture is in pixels as it stands, read from how its bytes begin; zero where they are no picture's.
CGSize MVPictureSize(NSData *bytes);
/// Where a copy goes: nowhere a person would meet it, for a window kept behind for a test.
NSPasteboard *MVPlaceBoard(void);
void MVPlaceBehind(BOOL behind);
/// Where a window kept behind for a test stands: far from every screen a Mac can have.
extern const double MVOffscreenAt;
BOOL MVPlaceIsBehind(void);
/// Says on a button that its copy was made, for a moment and to a screen reader too.
void MVSayCopied(NSButton *button);
/// The hub's two languages, as the parent sends a client's own words.
NSString *MVSaid(NSDictionary *said);

/// AI Clients: what to ask of one, every client in the list, how it truly stands, and what a person can do about it.
@interface MVClientsPane : NSView
/// All the parent says of clients, whole or a part at a time.
- (void)show:(NSDictionary *)message;
/// The device last chosen, which a client's Test names first as one whose screen can be read, and its app: what the
/// requests to copy are of.
- (void)fillDevice:(nullable NSDictionary *)device app:(nullable NSString *)app;
/// A command under way that a request here began: the sample app's.
- (void)heardRun:(NSDictionary *)run;
/// What `doctor` found, for Help.
@property(nonatomic, copy, nullable) void (^onDoctor)(NSArray<NSDictionary *> *checks);
@end

/// Help: what to do when something fails, and what each thing means, a topic a row that opens in place.
NS_SWIFT_UI_ACTOR
@interface MVHelpPane : NSView
/// Goes to another place of the hub, by its title.
@property(nonatomic, copy, nullable) void (^onPlace)(NSString *title);
/// The device and the app a request names; nil for each that is not known.
- (void)fillDevice:(nullable NSDictionary *)device app:(nullable NSString *)app;
/// The Inspector's pane that stood open as Help was asked for, which leads the page; -1 for none.
- (void)fillOpen:(NSInteger)pane;
- (void)showDoctor:(NSArray<NSDictionary *> *)checks;
@end

/// A step's picture: a plain phone and what to do on it, drawn here. VoiceOver reads the words beside it, which say it.
@interface MVStepPicture : NSView
@property(nonatomic, copy, nullable) NSString *step;
@end

/// Connect a Phone's card for going without a cable: once for each phone, by what `appdyno pair` does.
@interface MVWifiCard : NSObject
@property(nonatomic, readonly) NSView *view;
- (void)show:(NSDictionary *)guide;
- (void)heard:(NSDictionary *)run;
@end

/// Connect a Phone's card for appdyno's helper app on an iPhone: its team, and its build as it goes.
@interface MVRunnerCard : NSObject
@property(nonatomic, readonly) NSView *view;
/// Its Build Helper App takes no colour, where the step above asks for it.
@property(nonatomic) BOOL quiet;
/// Another step comes first: it does not stand yet.
@property(nonatomic) BOOL waits;
- (void)show:(NSDictionary *)guide;
- (void)heard:(NSDictionary *)run;
@end

/// Connect a Phone: the phone's current step, moved on by what the parent reads of it, over the names of them all.
@interface MVConnectPane : NSView
- (void)show:(NSDictionary *)guide;
- (void)heard:(NSDictionary *)run;
/// A phone seen unready here got ready.
@property(nonatomic, copy, nullable) void (^onReady)(NSString *serial);
/// A person pressed Open.
@property(nonatomic, copy, nullable) void (^onOpen)(NSString *serial);
@property(nonatomic, copy, nullable) void (^onNew)(NSString *kind);
@property(nonatomic, copy, nullable) void (^onPlace)(NSString *title);
@end

/// A row that runs one command, with what came of it last.
@interface MVToolRow : NSObject
- (instancetype)initWithAbout:(NSArray<NSString *> *)about owner:(id)owner run:(SEL)run open:(SEL)open;
@property(nonatomic, readonly) NSView *view;
@property(nonatomic, readonly) MVAccentButton *button;
/// The command it runs, by its name in the hub's table.
@property(nonatomic, readonly, copy) NSString *name;
@property(nonatomic, readonly, copy) NSString *needs, *verb;
@property(nonatomic, copy, nullable) NSString *running, *file;
/// All its command said, its last run's or this one's.
@property(nonatomic, readonly, copy) NSString *said;
/// Its details were shown or put away.
@property(nonatomic, copy, nullable) dispatch_block_t onSize;
/// Its button now does what its preview showed.
@property(nonatomic) BOOL armed;
/// What its page is for: its button is filled, but while a run of it is under way.
@property(nonatomic) BOOL main;
/// What it lacks, in a word: it cannot run, and its button, dimmed, says why under the pointer and to VoiceOver.
- (void)needs:(nullable NSString *)lack;
- (void)began:(NSDictionary *)run device:(nullable NSString *)device;
- (void)heardText:(NSString *)text;
- (void)ended:(NSDictionary *)run;
- (void)armAs:(NSString *)title;
/// More of what came of a run, under its result and over its details.
- (void)putUnder:(NSView *)more;
@end

/// The pool in Tests: its devices and who holds them, how many of each kind Boot brings up, and a run's lanes as they go.
NS_SWIFT_UI_ACTOR
@interface MVPoolPane : NSObject
@property(nonatomic, readonly) NSView *view;
/// What the parent says of the pool: `pool status --json`, with what this Mac can copy (`bases`) and what runs (`running`).
- (void)show:(NSDictionary *)pool;
@property(nonatomic, readonly) NSDictionary *pool;
@property(nonatomic, readonly) NSUInteger size;
/// The device chosen last, by its id: what a kind's first is copied from, where it is one this Mac can copy.
@property(nonatomic, copy, nullable) NSString *chosen;
/// A person set a kind's target anew.
@property(nonatomic, copy, nullable) dispatch_block_t onCount;
/// What Boot waits for, in a word: the pool to be read, something to copy, or a target; nil once it can run.
@property(nonatomic, readonly, nullable) NSString *lacks;
/// What Boot asks with: each kind's count, and what its first is copied from where the pool has none of it.
- (NSDictionary *)asked;
/// A run in lanes as it goes.
- (void)heard:(NSDictionary *)run;
/// For a test: each lane's newest line after its name, then the run's own last lines.
@property(nonatomic, readonly) NSArray<NSString *> *laneLines;
@property(nonatomic, readonly) NSString *stands;
@property(nonatomic, readonly) BOOL isAwaited;
@end

/// The sheet a run in lanes starts from: what it asks is given to `done`, once, if it is not cancelled.
NS_SWIFT_UI_ACTOR
@interface MVRunSheet : NSObject
- (void)askIn:(NSWindow *)window folder:(NSString *)folder pool:(NSDictionary *)pool done:(void (^)(NSDictionary *asked))done;
@end

/// A pop-up as wide as the widest of the titles it will hold, or of those it holds while none are told, measured as text.
/// It stands at the system's own size.
@interface MVTitlesPopUp : NSPopUpButton
@property(nonatomic, copy, nullable) NSArray<NSString *> *titles;
@end

/// What a device is: the name it was given, and beneath it its system and model, as the bar over it says.
MVRow *MVDeviceRow(NSDictionary *device);

/// The pop-up at a hub place's head of the device it acts on: `MVFillDeviceChoice` lists `devices`, `chosen` checked,
/// and dims those `may` refuses.
NSPopUpButton *MVDeviceChoice(id target, SEL action);
void MVFillDeviceChoice(NSPopUpButton *choice, NSArray<NSDictionary *> *devices, NSDictionary *_Nullable chosen, BOOL (^_Nullable may)(NSDictionary *device));

NS_ASSUME_NONNULL_END
