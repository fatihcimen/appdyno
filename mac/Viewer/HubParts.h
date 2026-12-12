// The hub's parts, for the files it is split across.
#import "Paths.h"
#import "Peers.h"
#import "Place.h"
#import "Wait.h"
#import "Window.h"

NS_ASSUME_NONNULL_BEGIN

extern NSString *const MVFoldKey;
extern NSString *const MVKindKey;
extern NSString *const MVMakingKey;
extern NSString *const MVPlaceKey;

/// What a device is: the name it was given, and beneath it its system and model, as the bar over it says.
MVRow *MVDeviceRow(NSDictionary *device);
/// The same as the sidebar lists it, how it stands said first beneath its name. The bar over a device has its row without
/// that, as its capsule says how it stands.
MVRow *MVListedRow(NSDictionary *device);
NSString *MVDeviceSymbol(NSDictionary *device);
/// A simulator's name, and the system it holds, which it carries in brackets.
NSArray<NSString *> *MVNamedParts(NSString *name);

@interface MVRoomView (Stages)
/// The devices' stages that stand in it.
@property(nonatomic, readonly) NSArray<NSView *> *stages;
@end

@interface MVRoomView ()
/// A page just left: hidden, however the room lays out, until it is taken out a pass or two later.
@property(nonatomic, weak, nullable) NSView *gone;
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
  NSSearchField *_search;
  NSDictionary *_shown;
  NSArray<NSDictionary *> *_devices;
  NSArray *_kinds;
  NSMutableSet<NSString *> *_folds;
  /// A device asked to start, said so until it runs, and one just made, chosen once it is listed.
  NSString *_starting, *_made;
  /// When it was asked to start: the room and its row count how long it has taken from here.
  NSDate *_startingSince;
  NSView *_room;
  NSTextField *_name, *_about;
  /// What the room says while the device chosen starts, in the place of its words.
  MVWaitView *_starts;
  NSButton *_start, *_new, *_again;
  MVInk *_mark;
  NSString *_held;
  NSStackView *_column;
  NSString *_chosen;
  MVNewDevice *_asking;
  /// The devices being made whose systems download, each on its row, by the name the sheet asked for it by.
  NSMutableDictionary<NSString *, MVMaking *> *_makings;
  MVToolbar *_bare;
  NSDictionary *_left;
  NSMutableArray<MVPlace *> *_places;
  NSView *_placeShown;
  NSString *_placeKey;
  BOOL _inspectorWasOpen;
  NSDictionary *_lastDevice;
  MVClientsPane *_clients;
  MVHelpPane *_help;
  MVConnectPane *_connect;
  MVToolsPane *_tools;
  MVGoalsPane *_goals;
  MVPathPane *_path;
  /// The device a goal was just asked to open on: its answer stands that device up.
  NSString *_pathOpening;
  MVPlace *_connectPlace;
  BOOL _placeByItself;
  NSString *_opening;
  NSView *_note;
  NSSplitViewItem *_sidebarItem;
  BOOL _sidebarGaveWay;
  NSSet<NSString *> *_seen;
  NSDictionary<NSString *, NSString *> *_seenNames;
}
- (void)showDevice:(nullable NSDictionary *)device;
/// A row of the sidebar chosen, as a click chooses it.
- (void)chose:(nullable MVRow *)row;
/// The parent told once of the device to stream, or of none.
- (void)tellChosen:(nullable NSString *)serial;
/// Told of each device the parent is told to stream, or of none, as it is told.
@property(nonatomic, copy, nullable) void (^onChosen)(NSString *_Nullable serial);
- (void)choose:(nullable NSString *)key;
- (nullable NSDictionary *)deviceKeyed:(nullable NSString *)key;
/// A simulator or an emulator is listed, running or not: a phone is the Connect guide's to wait for.
- (BOOL)hasVirtual;
/// The hub's window, or one of the app's by its identifier, as a device's Network window is `appdynoNetwork:<serial>`;
/// the sheet on it where one stands. A snapshot is of it.
- (nullable NSWindow *)windowNamed:(nullable NSString *)name;
@end

/// The hub's own keys: its sidebar's search, and its first eight devices by number.
@interface MVHub (Keys) <MVNumbered>
- (void)searchDevices:(nullable id)sender;
/// Edit › Find: the pane shown's search, where it has one; else the sidebar's.
- (void)find;
/// The devices as the sidebar lists them, as a search narrows them.
- (NSArray<MVRow *> *)deviceRows;
/// The app's windows in other processes hear what it lists, where that changed.
- (void)sayDevices;
@end

/// What a person asks of a device from the hub, in a file of its own.
@interface MVHub (Acts) <NSMenuItemValidation>
/// The window of the device chosen, which the menu bar's device items go to; nil with none, or a place.
- (nullable MVWindow *)holder;
/// The device the parent was told last to stream, by its serial; nil with none, or a place.
- (nullable NSString *)chosenSerial;
/// A device kept ready stands, as a click on its row stands it.
- (void)bringForward:(NSString *)serial;
- (void)askNew:(NSButton *)sender;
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
- (MVWaitView *)startWait:(MVWaitView *)wait;
- (void)stopStarting:(nullable id)sender;
- (void)rowPressed:(MVRow *)row;
- (void)togglePower:(nullable id)sender;
- (void)openWindow:(nullable id)sender;
- (NSArray<NSDictionary *> *)others;
/// The running devices to show beside the one chosen, a menu item each; nil where none runs.
- (nullable NSMenu *)besideMenu;
- (void)pairWith:(nullable NSDictionary *)device;
- (void)sideBySide:(nullable id)sender;
@end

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
/// The rows whose end is past go.
- (void)forgetEnded;
@end

NS_ASSUME_NONNULL_END
