// The hub's parts, for the files it is split across.
#import "Dragon.h"
#import "HubNetwork.h"
#import "Lighter.h"
#import "Paths.h"
#import "Peers.h"
#import "Place.h"
#import "Recent.h"
#import "Tests.h"
#import "Wait.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

NSString *MVSystemTitle(NSDictionary *row);
NSString *MVInstalledSystems(NSDictionary *choices, NSArray<NSDictionary *> *systems);

extern NSString *const MVFoldKey;
extern NSString *const MVKindKey;
/// The line that says there is no phone yet, whose click goes to Connect a Phone.
extern NSString *const MVPhoneKey;
extern NSString *const MVMakingKey;
extern NSString *const MVPlaceKey;
/// A line about the search itself, which is no device.
extern NSString *const MVSearchKey;

/// A device as `MVDeviceRow` says it, how it stands said first beneath its name, as the sidebar lists it. The bar over a
/// device has its row without that, as its capsule says how it stands.
MVRow *MVListedRow(NSDictionary *device);
/// A person has it, whose agent waits until it is handed back.
BOOL MVDeviceTaken(NSDictionary *device);
NSString *MVDeviceSymbol(NSDictionary *device);
/// A simulator's name, and the system it holds, which it carries in brackets.
NSArray<NSString *> *MVNamedParts(NSString *name);
/// The actions of the items under `menu` that go to the first that answers, as the hub does.
NSSet<NSString *> *MVHubActions(NSMenu *menu, id hub);

@interface MVRoomView (Stages)
/// The devices' stages that stand in it.
@property(nonatomic, readonly) NSArray<NSView *> *stages;
@end

@interface MVRoomView ()
/// A page just left: hidden, however the room lays out, until it is taken out a pass or two later.
@property(nonatomic, weak, nullable) NSView *gone;
/// What its window is called while no device has the bar.
@property(nonatomic, copy, nullable) NSString *title;
@end

/// A device chosen again in the hub stands at once as it was last seen, until the parent attaches its stream.
@interface MVWindow (Still)
/// What the parent attached it with last, of the device's look alone: its bar, its Inspector and its input wait for a stream.
- (void)standStill:(NSDictionary *)attach;
@end

@interface MVStage (Still)
+ (BOOL)hasStill:(NSString *)name;
+ (void)keepStillsOf:(NSArray<NSDictionary *> *)devices;
- (void)keepStill;
- (void)showStill;
- (BOOL)isStill;
- (void)putAway;
/// What a stage forgotten held, as steps a pass each: its Inspector's panes, then its window.
- (NSArray<dispatch_block_t> *)lettingGo;
@end

/// A device left in the hub's room, its stream kept going out of sight until it is chosen again or the parent ends it.
@interface MVStage (Kept)
- (void)keep;
- (void)keepFromStart;
- (void)stand;
- (BOOL)isKept;
- (BOOL)stands;
@end

/// The process's own: a stage for each device it shows, in the hub's room where there is one.
@interface MVApp : NSObject <NSApplicationDelegate>
- (void)setBehind:(BOOL)behind;
- (void)setPoses:(BOOL)poses;
- (void)openHub:(BOOL)focus;
- (instancetype)initWithWindow:(BOOL)window;
- (void)receive:(NSDictionary *)message;
/// A line of the parent's, on the main thread.
- (void)handle:(NSString *)op message:(NSDictionary *)m;
- (void)endRecordings;
- (nullable MVStage *)stageNamed:(nullable NSString *)name;
@end

/// A failure in a person's words: what went wrong, then what to do.
NSString *MVProblemWords(NSDictionary *problem);

/// The sheet that makes a simulator or an emulator: it stands at once, and asks the hub what can be made.
@interface MVNewDevice : NSObject
- (void)askIn:(NSWindow *)window kind:(NSString *)kind;
/// Made, and coming a pass after: a second ask meanwhile would stand a second sheet behind it.
@property(nonatomic, readonly) BOOL opening;
/// What the hub said can be made, by kind; or why nothing can.
- (void)heard:(NSDictionary *)choices;
/// Why Create failed, said in the sheet, which stays.
- (void)failed:(nullable NSDictionary *)problem;
/// How far along making one is, as its download goes.
- (void)making:(NSDictionary *)making;
- (void)done;
- (void)create:(nullable id)sender;
- (void)setName:(NSString *)name;
/// Its name for what it asked the hub to make last, which what the hub says of that making carries.
@property(nonatomic, readonly, copy, nullable) NSString *ask;
/// Told as Download and Create is pressed, which closes the sheet: what downloads goes on on a row of its own, by the
/// name it was asked by, with what the person reads it as and its size.
@property(nonatomic, copy, nullable) void (^onDownload)(NSString *ask, NSString *kind, NSString *title, double bytes);
@end

/// A device being made whose system downloads first, as its row in the sidebar shows it.
@interface MVMaking : NSObject
@property(nonatomic, copy) NSString *ask, *kind, *title;
/// What it downloads in all, in bytes, as the sheet said it; and since when.
@property(nonatomic) double bytes;
@property(nonatomic, copy) NSDate *since;
/// How far along, from 0 to 1; nil while that is not known, as it unpacks.
@property(nonatomic, copy, nullable) NSNumber *part;
/// How it ended, in words, and whether that was a failure; and the device made, until the list has it.
@property(nonatomic, copy, nullable) NSString *ended, *madeAs;
@property(nonatomic) BOOL failed, stopping;
/// When its row goes once it ended: a test sets it back rather than wait.
@property(nonatomic, copy, nullable) NSDate *ends;
@end

@interface MVHub () {
  MVOffscreenWindow *_window;
  MVList *_list;
  /// The places, in a list of their own under the devices': however many devices there are, each stays in sight.
  MVList *_placeList;
  NSSearchField *_search;
  /// The rows were last listed for words in it; and words typed since have yet to be listed for.
  BOOL _searches, _searchDue;
  NSDictionary *_shown;
  NSArray<NSDictionary *> *_devices;
  NSArray *_kinds;
  NSMutableSet<NSString *> *_folds;
  /// A device asked to start, said so until it runs, and one just made, chosen once it is listed; and one the menu bar's
  /// item chose before the hub listed it, by its serial.
  NSString *_starting, *_made, *_wanted;
  /// The device a row's menu was opened for, by its id: rows come and go under an open menu.
  NSString *_menuKey;
  /// When it was asked to start: the room and its row count how long it has taken from here.
  NSDate *_startingSince;
  NSView *_room;
  NSTextField *_name, *_about;
  /// What the room says while the device chosen starts, in the place of its words.
  MVWaitView *_starts;
  MVAccentButton *_start;
  NSButton *_new, *_again;
  /// Connect a Phone, a click away in the empty room wherever the room's own button does something else.
  NSButton *_phone;
  /// The way from a device shut down to the first that runs.
  NSButton *_go;
  MVInk *_mark;
  /// Over the room's words in the mark's place, while this Mac has no device at all.
  MVDragon *_dragon;
  NSString *_held;
  NSStackView *_column;
  /// What there is to choose, listed in the empty room, and what its rows said as they were drawn.
  NSStackView *_offers;
  NSString *_offersDrawn;
  NSString *_chosen;
  /// The two asked for side by side last, till another device is chosen.
  NSArray<NSString *> *_pairAsked;
  MVNewDevice *_asking;
  /// The sheet of a device's features, and its name for what it asked last, which the answer carries.
  MVLighterSheet *_lighter;
  NSString *_lighterAsk;
  /// The devices being made whose systems download, each on its row, by the name the sheet asked for it by.
  NSMutableDictionary<NSString *, MVMaking *> *_makings;
  MVToolbar *_bare;
  NSDictionary *_left;
  NSMutableArray<MVPlace *> *_places;
  NSView *_placeShown;
  NSString *_placeKey;
  NSDictionary *_lastDevice;
  MVClientsPane *_clients;
  MVHelpPane *_help;
  MVConnectPane *_connect;
  MVTestsPane *_tests;
  /// The device Tests asked for, by its id, until it stands in the room, and what is then done in its window.
  NSString *_standWaits;
  void (^_whenStands)(MVWindow *window);
  MVPathPane *_path;
  /// The device a goal was just asked to open on: its answer stands that device up.
  NSString *_pathOpening;
  /// Connect a Phone, a page of its own no row of the workspace names.
  MVPlace *_connectPlace;
  /// Network, first of the places, its page, and the device it was chosen on, whose window comes once that one stands.
  MVPlace *_networkPlace;
  MVNetworkPlace *_network;
  NSDictionary *_networkWaits;
  BOOL _placeByItself;
  /// A row is being marked as chosen, by no person: what stands over the device it names stays.
  BOOL _marks;
  /// Network's row was last listed as one that opens a window.
  BOOL _saysWindow;
  NSString *_opening;
  NSView *_note;
  NSSplitViewItem *_sidebarItem;
  /// How the window comes in, once it is whole; and what reached the hub before it was open, to be done then, in order.
  MVShow _shows;
  NSMutableArray<dispatch_block_t> *_waiting;
  BOOL _opened;
  BOOL _sidebarGaveWay;
  /// The devices that ran at the last list, by id: who came and who left is said against them.
  NSDictionary<NSString *, NSDictionary *> *_seen;
  /// The welcome, a page of the room's own that no row of the sidebar names, while it stands.
  NSView *_welcome;
  /// The welcome waits for the first list: where a device runs then, the room is the device's.
  BOOL _welcomeWaits;
  /// The steps of a first run an AI client ticks, as the parent last said them.
  NSDictionary *_started;
  /// An AI client of this Mac has Appdyno in its settings, as the clients were last heard.
  BOOL _clientAdded;
  /// Its name as it is shown: one that has called, before one that was added.
  NSString *_clientNamed;
  /// The sidebar's head, and the tip that stands in it under the search, while one does.
  NSStackView *_sideHead;
  NSView *_tip;
}
- (void)showDevice:(nullable NSDictionary *)device;
/// The window named by what it shows, and the app's other windows told where that turned.
- (void)sayTitle:(NSString *)title;
/// A row of the sidebar chosen, as a click chooses it.
- (void)chose:(nullable MVRow *)row;
/// The parent told once of the device to stream, or of none.
- (void)tellChosen:(nullable NSString *)serial;
/// Told of each device the parent is told to stream, or of none, as it is told.
@property(nonatomic, copy, nullable) void (^onChosen)(NSString *_Nullable serial);
- (void)choose:(nullable NSString *)key;
- (nullable NSDictionary *)deviceKeyed:(nullable NSString *)key;
/// The row of what the room shows is the one chosen; none, where no row is its.
- (void)markChosen;
- (void)markChosenScrolling:(BOOL)scrolls;
/// A simulator or an emulator is listed, running or not: a phone is the Connect guide's to wait for.
- (BOOL)hasVirtual;
/// The hub's window, or one of the app's by its identifier, as a device's Network window is `appdynoNetwork:<serial>`;
/// the sheet on it where one stands. A snapshot is of it.
- (nullable NSWindow *)windowNamed:(nullable NSString *)name;
/// The room, the sidebar and the bar, made off the window; and put in it, at the size they were laid out for.
- (NSSplitViewController *)makeParts;
- (void)holdParts:(NSSplitViewController *)split;
@end

/// The places' own list, and Network, the one of them that opens a window.
@interface MVHub (PlaceList)
/// Made once, under the devices' list, which the arrow keys go on from.
- (void)makePlaceList;
- (void)listPlaces;
/// Lists them again where what a click on Network does has changed, as a device is chosen first, or is shut down.
- (void)sayWhatOpens;
/// The row of that key chosen, and none in the other list.
- (void)markKey:(nullable NSString *)key scrolls:(BOOL)scrolls;
/// The device Network opens a window of, and whether it opens one or is a page.
@property(nonatomic, readonly, nullable) NSDictionary *networkDevice;
@property(nonatomic, readonly) BOOL networkOpens;
/// Whether a row of it opens a window as things stand: Network once a device that runs was chosen.
- (BOOL)opensWindow:(MVRow *)row;
/// The Network window of the device chosen last, which comes back into the room for it; NO with none that runs.
- (BOOL)openNetworkHere;
/// The same for the device chosen on Network's page, once it stands in the room.
- (void)openNetworkWaiting;
- (MVNetworkPlace *)networkPane;
/// Its page told the list again, where it was made.
- (void)fillNetwork;
@end

/// Tests' page, and what the hub does for it.
@interface MVHub (Tests)
@property(nonatomic, readonly) MVTestsPane *testsPane;
/// What Tests asked for of a device, done once it stands.
- (void)standWaiting;
@end

/// The hub's own keys: its sidebar's search, and its first eight devices by number.
@interface MVHub (Keys) <MVNumbered>
- (void)searchDevices:(nullable id)sender;
/// Edit › Find: the pane shown's search, where it has one; else the sidebar's.
- (void)find;
/// The devices as the sidebar lists them, as a search narrows them.
- (NSArray<MVRow *> *)deviceRows;
/// The list by what stands in the search now, where a letter typed has yet to reach it: before its rows are read.
- (void)listSearched;
/// The app's windows in other processes hear what it lists, where that changed.
- (void)sayDevices;
- (void)hearPeers;
/// The window forward, as another window of the app or a click on the Dock tile asks: once it is open.
- (void)comeForward;
@end

/// The empty room's list of what there is to choose.
@interface MVHub (Offers)
- (NSStackView *)offersList;
/// The device chosen by its name, how it stands and what its button does; with none, what to do next.
- (void)sayRoomOf:(nullable NSDictionary *)device;
/// As the list says it now, where no device is chosen.
- (void)standOffers;
@end

/// What a person asks of a device from the hub, in a file of its own.
@interface MVHub (Acts) <NSMenuItemValidation, MVFileOpener>
/// The window of the device chosen, which the menu bar's device items go to; nil with none, with a place, or while it
/// connects, and why there is none.
- (nullable MVWindow *)holder;
@property(nonatomic, readonly) NSString *whyNoHolder;
/// The device the parent was told last to stream, by its serial; nil with none, or a place.
- (nullable NSString *)chosenSerial;
/// Whether a stream that comes stands here: that of the device chosen, or of one of the two asked for side by side. Any
/// other was left while it opened.
- (BOOL)awaits:(NSString *)serial paired:(BOOL)paired;
/// A device kept ready stands, as a click on its row stands it.
- (void)bringForward:(NSString *)serial;
/// The same, for the menu bar's item, whose choice may come before the hub lists the device: chosen once it is listed.
- (void)want:(NSString *)serial;
- (void)askNew:(NSButton *)sender;
/// What the sidebar's + offers: a simulator, an emulator, or a phone connected.
- (NSMenu *)newMenu;
- (void)startClicked:(nullable id)sender;
- (void)besideClicked:(nullable id)sender;
- (void)openClicked:(nullable id)sender;
- (void)shutDownClicked:(nullable id)sender;
- (void)ask:(NSString *)kind;
- (void)power:(nullable id)sender;
- (void)connectPhone:(nullable id)sender;
- (void)openDocument:(nullable id)sender;
- (void)control:(nullable id)sender;
- (void)heardMade:(NSDictionary *)made;
- (void)chooseMade;
- (void)chooseWanted;
- (MVWaitView *)startWait:(MVWaitView *)wait;
- (void)stopStarting:(nullable id)sender;
- (void)rowPressed:(MVRow *)row;
/// Starts a shut-down device, said where its Start was until it runs.
- (void)start:(NSDictionary *)device;
- (void)showAgain;
- (void)togglePower:(nullable id)sender;
- (void)openWindow:(nullable id)sender;
- (NSArray<NSDictionary *> *)others;
/// The running devices to show beside the one chosen, a menu item each; nil where none runs.
- (nullable NSMenu *)besideMenu;
- (void)pairWith:(nullable NSDictionary *)device;
- (void)sideBySide:(nullable id)sender;
@end

/// The room's own button by what this Mac holds, and the first steps a person takes, ticked by what is so.
@interface MVHub (Start)
/// The room's button says what it does now: Start the newest lean simulator or else emulator, New Simulator…, New
/// Emulator… or Connect a Phone. A device chosen says its own.
- (NSString *)primaryTitle;
/// The one that button starts; nil where it does something else.
- (nullable NSDictionary *)leanToStart;
/// What this Mac can make, a simulator before an emulator.
@property(nonatomic, readonly, nullable) NSString *newDeviceKind;
/// The other platform available on this Mac, if any, for the welcome's secondary action.
@property(nonatomic, readonly, nullable) NSString *otherDeviceKind;
/// The room's button connects a phone: this Mac has no lean simulator shut down and can make no device.
@property(nonatomic, readonly) BOOL primaryConnects;
- (void)doPrimary:(nullable id)sender;
/// What the parent said of the first steps, kept once done.
- (void)heardStarted:(nullable NSDictionary *)started;
/// Which clients have Appdyno, of what the parent said of them.
- (void)heardClients:(NSDictionary *)message;
/// The three first steps, for a stepper: done, the one to do now, or later, and what each not done is for.
@property(nonatomic, readonly) NSArray<NSDictionary *> *startedItems;
/// A device that runs and needs nothing of a person, the one chosen before another.
@property(nonatomic, readonly, nullable) NSDictionary *runsNow;
/// What is on its way to being the first device, in the words of its wait: one that starts, or one that downloads.
@property(nonatomic, readonly, nullable) NSString *startingSaid;
@property(nonatomic, readonly, nullable) NSDate *startingSince;
/// It is a start the hub began, which it can end; a download has its Stop in the sidebar.
@property(nonatomic, readonly) BOOL canStopStart;
/// Each step done, by what this Mac said and what the app kept.
@property(nonatomic, readonly) NSArray<NSNumber *> *startedDone;
/// No kind is still being listed: what is listed is all there is.
@property(nonatomic, readonly) BOOL listWhole;
/// Whether this Mac makes `kind`: a simulator, an emulator.
- (BOOL)makes:(NSString *)kind;
/// The first simulator or emulator that runs, which the room shows by itself; a phone only when a person chooses it.
- (nullable NSDictionary *)firstRunning;
@end

/// The hub's window a pass at a time, off screen until its first frame is whole, and its pages after.
@interface MVHub (Open)
- (void)openInPasses;
- (void)fillSidebar;
/// What reaches the hub from outside it before it is open waits for that, and is done then, in the order it came.
- (void)whenOpen:(dispatch_block_t)then;
@property(nonatomic, readonly) BOOL opened;
@end

/// The hub's tips, each once, under the sidebar's search.
@interface MVHub (Tips)
/// The first tip that fits what the hub holds, where none was shown today, at a calm moment after this pass: never in it.
- (void)offerTip;
- (void)closeTip:(nullable id)sender;
/// A key the window heard: Esc puts a tip away, and is taken by that.
- (BOOL)tipHeardKey:(NSEvent *)event;
/// The tip that stands, by its name: `numbers`, `search`, `open`.
@property(nonatomic, readonly, nullable) NSString *tipShown;
@end
/// A hub kept behind for a test offers tips only once this says so.
void MVTipsBehind(BOOL shown);

/// A device whose system downloads goes on on its own row from the press of Download and Create, while the hub answers.
@interface MVHub (Making)
- (void)beginMaking:(NSString *)ask kind:(NSString *)kind title:(NSString *)title bytes:(double)bytes;
/// How far along one is: its row's, where it has one; the sheet's, where it is the sheet's own.
- (void)heardMaking:(NSDictionary *)making;
/// What one came to, said on its row: NO where it has none.
- (BOOL)madeOnRow:(NSDictionary *)made;
- (void)stopMaking:(NSString *)ask;
/// A kind's rows of what is being made, that a search finds; one whose device the list has gives way to it.
- (NSArray<MVRow *> *)makingRowsOf:(NSString *)kind words:(NSString *)words;
/// One that downloads, by its name.
@property(nonatomic, readonly, nullable) NSString *makingNow;
/// The rows whose end is past go.
- (void)forgetEnded;
@end

NS_ASSUME_NONNULL_END
