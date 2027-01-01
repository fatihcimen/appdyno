// A window's parts, for the files it is split across.
#import "Viewer.h"
#import "Window.h"
#import <stdatomic.h>

NS_ASSUME_NONNULL_BEGIN

@class MVAgentStrip, MVDesignShow, MVMoments, MVPastScreen, MVTimeline;

@interface MVWindow () {
  MVOffscreenWindow *_window;
  BOOL _hosted;
  NSView *_stage;
  MVFrameView *_frame;
  MVView *_view;
  MVInspector *_inspector;
  MVInspectorSlot *_slot;
  MVToolbar *_bar;
  NSToolbar *_toolbar;
  MVHud *_hud;
  NSTextField *_sideName;
  BOOL _hudding, _reading, _recording, _waitingForPerson;
  /// Select Element is on: the next click copies what names the element there.
  BOOL _selecting;
  /// The network is read for what this window shows; and no one can see it, which its parent was told.
  BOOL _readsNetwork, _unseen;
  __weak MVRoomView *_room;
  MVRootView *_root;
  MVBackdrop *_backdrop;
  NSInteger _side;
  MVStatusLine *_line;
  MVPictureLayers *_layers;
  CGSize _picture;
  double _zoom;
  int _turns;
  /// Stats seconds running in which the picture moved.
  int _moving;
  NSString *_name, *_kind;
  NSDictionary *_look;
  NSPopover *_numbers;
  /// Its picture is one from before it was kept, until the next is taken, on any thread: it stands dimmed until then.
  atomic_bool _stale;
  /// No picture was drawn yet, and no state told: an empty bezel says that it connects until either.
  atomic_bool _awaited;
  dispatch_block_t _onPicture;
  /// The Inspector a person left for this device was put back, as the window first held it.
  BOOL _keptBack;
  /// A person's zoom, or one kept from before: the window may be as narrow as its least, where it opens no narrower than
  /// a toolbar's controls need.
  BOOL _zoomChosen;
  /// A design compared with the screen, drawn over the device with the compare bar under it, once one is.
  MVDesignShow *_design;
  /// The agent at the device's foot, once there was one or a person asked for it; and the device's apps, told before it.
  MVAgentStrip *_agent;
  NSDictionary *_apps;
  /// What happened on the device, at its foot, with the screens it showed and the one looked at over its picture.
  MVTimeline *_timeline;
  MVMoments *_moments;
  MVPastScreen *_past;
  /// How much of the device is read for the timeline, as the parent was last told.
  NSString *_timelineRead;
  /// It stands as its stream last left it, and no stream of it came yet.
  BOOL _standsStill;
}
- (double)fitZoom;
- (void)setZoom:(double)zoom;
- (void)setFrameShown:(BOOL)shown;
- (void)toggleInspector;
- (void)layoutPicture;
- (void)toggleHud;
@end

/// What only its window tells the line.
@interface MVStatusLine ()
/// The device's flow is recorded.
@property(nonatomic) BOOL flow;
/// What letting go of what is held over the device does, while something it takes is.
@property(nonatomic, copy, nullable) NSString *over;
/// A screen it showed earlier stands over the device's picture.
@property(nonatomic) BOOL past;
@end

/// The least a bar's title stands at.
static const double MVTitleLeast = 40;

/// The title's lines, which say when their window changed its size: the room the bar leaves them changes with it.
@interface MVTitleLines : NSStackView
@property(nonatomic, copy, nullable) void (^onRoom)(void);
@end

/// A device's bar, kept by the room it leaves for the next device with the same controls.
@interface MVToolbar () {
  NSDictionary<NSString *, NSArray<NSString *> *> *_groups;
  // its window's, which holds it: held strongly, the two kept each other and every device window ever shown
  __weak id _target;
  SEL _action;
  NSMutableDictionary<NSString *, NSButton *> *_buttons;
  NSToolbar *_made;
  /// What stands on it now is the app's doing, which keeps nothing of a person's.
  BOOL _applying;
  /// A person changed what stands on it while the palette was up: kept as the palette goes.
  BOOL _changed;
  NSUInteger _keptAt;
  id _watchSheet;
  /// Hidden by a person, where the bar has no store to keep it in.
  BOOL _hiddenHere;
  /// The device's name over its model, the lines that hold them, and how wide those stand.
  NSTextField *_name, *_about;
  MVTitleLines *_lines;
  NSLayoutConstraint *_titleWide;
  /// What is recorded now, by the control that stops it.
  NSMutableSet<NSString *> *_records;
  /// The room over the device in a window of its own, and whether the Inspector stands open beside it.
  double _over;
  BOOL _beside;
}
@property(nonatomic, readonly) NSDictionary<NSString *, NSArray<NSString *> *> *groups;
@property(nonatomic, readonly) NSString *kind;
/// What a person may put on it besides its groups, a control alone each: the window's to say.
@property(nonatomic, copy) NSArray<NSString *> *singles;
/// A person changed what stands on it: what the window says on its buttons is said again.
@property(nonatomic, copy, nullable) void (^onItems)(void);
/// Made since a person last changed a bar of its kind: one made before stands as they had it then.
@property(nonatomic, readonly) BOOL current;
/// Its clicks go to `target` now, and what was said or painted on it for the device before is as the bar was made.
- (void)serve:(id)target;
/// `name`'s recording runs or ended: while it runs its button is `symbol` in red and says `stop`, and stays on a narrow bar.
- (void)setRecording:(NSString *)name symbol:(NSString *)symbol says:(NSString *)stop on:(BOOL)on;
/// As the bar stands for a person who never changed it.
- (NSArray<NSToolbarItemIdentifier> *)defaults;
@end

/// How many times a person's set of a bar was kept, in this process.
NSUInteger MVBarsKept(void);

/// What a person made of a bar, kept for its window's kind.
/// View › Hide Toolbar or Show Toolbar on `window`'s bar, kept for its kind; and the item's words as the bar stands.
void MVToggleBar(NSWindow *window);
BOOL MVValidateBarItem(id<NSValidatedUserInterfaceItem> item, NSWindow *window);
/// Command and an arrow pressed while a field, a list or a tree has the keyboard, where it moves by them: a menu's item on
/// that key waits, and the key is theirs. Chosen by the pointer, with no such key pressed, an item acts.
BOOL MVArrowKeyHeld(NSMenuItem *_Nullable item, NSEvent *_Nullable event);
/// The key window, where a key is Command and an arrow alone and a field, a list or a tree there has the keyboard: the
/// window that key goes to past the menus. The system's Open and Save panels are left their own keys. Read on every key a
/// person presses, the event first, and nothing made.
NSWindow *_Nullable MVArrowKeyTaker(NSEvent *event);

/// How a bar shares its room between the device's name, the capsule and the controls.
@interface MVToolbar (Fit)
/// In a window of its own, `wide` over its device, with the Inspector open beside it or not: what narrow room its name
/// and its state share. Said again as what the state says changes.
- (void)fitOver:(double)wide beside:(BOOL)inspector;
/// The name as wide as its words, up to the room there is; and the capsule's room, as the hub's columns come and go.
- (void)fitTitle;
- (void)fitCapsule;
@end

@interface MVToolbar (Kept)
/// The items a person left on the bars of its window's kind, the pair's group shown while windows are paired; or as made.
- (NSArray<NSToolbarItemIdentifier> *)keptItems;
/// Its items as they stand, kept where they differ from the bar as made.
- (void)keepItems;
/// Shown or hidden as a person left a bar of its kind last.
- (void)standAsKept;
/// Hidden or shown by a person: kept so, and every bar of its kind with it.
- (void)keepHidden:(BOOL)hidden;
- (void)keepWatch;
- (void)stopWatch;
@end

@interface MVRootView ()
/// A package dropped on it, by its path: whether it is taken.
@property(nonatomic, copy, nullable) BOOL (^onDrop)(NSString *path);
/// A drag over it starts, by what letting go does here, or leaves: nil, as for one that holds nothing taken here.
@property(nonatomic, copy, nullable) void (^onOver)(NSString *_Nullable does);
/// A Figma link or a frame's file dropped on it, by its link or its path: whether it is taken.
@property(nonatomic, copy, nullable) BOOL (^onDesign)(NSString *design);
@end

/// What letting go does to a package and to a design held over the device, as the capsule says it.
extern NSString *const MVDropInstalls, *const MVDropCompares;

@interface MVWindow (Drop)
/// A package dropped on the device installs it, by the Apps pane, which opens.
- (void)takeDrops;
/// What is held over the device, by what letting go of it does; nil: nothing it takes.
- (void)dropOver:(nullable NSString *)does;
/// A package to install, chosen in an open panel.
- (void)chooseInstall;
@end

/// A window of a device the hub keeps ready, out of its room.
@interface MVWindow (Kept)
/// It stands in no room now, though it has one: what the room holds, its bar and its Inspector, are another's.
@property(nonatomic, readonly) BOOL outOfRoom;
- (void)comeBack;
/// Dimmed until its next picture, which `then` hears of, on the main thread.
- (void)dimUntilPicture:(dispatch_block_t)then;
/// The card an empty window opens with, until its first picture.
- (void)expectPicture;
- (void)pictureCame;
@end

@interface MVWindow (Inspector)
/// What reads the device for this window runs while something shows it and a person can see it.
- (void)watchReadings;
- (void)splitAround:(NSView *)root;
- (void)holdInspector;
- (void)letGoOfInspector;
/// What its bar keeps where the window is narrow, as its room or the Inspector beside it changes.
- (void)fitBar;
- (void)openInspector:(BOOL)open;
- (void)keepInspector;
/// Where the device stands and where the Inspector does, in the window: nothing may stand over a device.
@property(nonatomic, readonly) NSRect deviceInWindow, inspectorInWindow;
@end

@interface MVWindow (AgentStrip)
@property(nonatomic, readonly, nullable) MVAgentStrip *agentStrip;
/// The same, made where there was none.
@property(nonatomic, readonly) MVAgentStrip *madeStrip;
/// What it takes of the stage's foot.
@property(nonatomic, readonly) double agentRoom;
- (void)layOutAgent;
@end

@interface MVWindow (Timeline)
@property(nonatomic, readonly) MVTimeline *timeline;
@property(nonatomic, readonly, nullable) MVPastScreen *pastScreen;
/// Where its stage keeps the screens the device showed.
- (void)setMoments:(MVMoments *)moments;
/// What it takes of the stage's foot past the device's margin, and over which height of it what stands there begins.
@property(nonatomic, readonly) double timelineRoom, timelineTop;
- (void)layOutTimeline;
/// A moment of before is looked at, and not the device as it is.
@property(nonatomic, readonly) BOOL looksBack;
/// The device as it is again, with the keyboard; NO where no past screen was looked at.
- (BOOL)backToLive;
@end

/// How the compare bar shows a design against the screen.
typedef NS_ENUM(NSInteger, MVDesignMode) { MVDesignOverlay,
                                           MVDesignOnion,
                                           MVDesignBeside,
                                           MVDesignOff };

/// A comparison the Design pane was told, drawn over a device's picture, with the compare bar under the device: glass, as
/// a control floating over the content is. Overlay outlines what differs, each with its kind's symbol and word; Onion Skin
/// lays the frame's own picture over the screen, as clear as the slider says; Side by Side stands it beside the device.
/// The size of a tag's words over an outline, drawn in a layer: the least the Mac's own small text is.
extern const CGFloat MVDesignTagFont;

@interface MVDesignShow : NSObject
- (instancetype)initOver:(NSView *)screen stage:(NSView *)stage;
@property(nonatomic, readonly, nullable) NSDictionary *compared;
@property(nonatomic) MVDesignMode mode;
/// The bar and its parts, by which a test clicks them.
@property(nonatomic, readonly) NSView *bar;
@property(nonatomic, readonly) MVSegments *modes;
@property(nonatomic, readonly) NSSlider *opacity;
@property(nonatomic, readonly) NSButton *close;
/// The frame's picture over the screen and beside it, once read; and how many outlines Overlay draws.
@property(nonatomic, readonly) CALayer *picture, *beside;
@property(nonatomic, readonly) NSUInteger outlined;
/// The device's room changed: the bar came or went, or a design stands beside it or no longer.
@property(nonatomic, copy, nullable) void (^onMove)(void);
/// Shown, in the mode chosen last; nil: the bar closed and nothing drawn.
- (void)show:(nullable NSDictionary *)compared;
/// What the stage's foot has under the bar.
@property(nonatomic) double foot;
/// Every part where the screen and the stage stand now.
- (void)layOut;
@end

@interface MVWindow (Design)
/// What the Design pane was told, over the device; nil: none, the bar closed.
- (void)showDesign:(nullable NSDictionary *)compared;
@property(nonatomic, readonly, nullable) MVDesignShow *designShow;
/// A design beside the device takes half the stage, and the bar the room under it.
@property(nonatomic, readonly) BOOL designBeside;
@property(nonatomic, readonly) double designRoom;
- (void)layOutDesign;
/// Device › Compare with Design…: the Design pane, its field taking the keyboard.
- (void)compareWithDesign;
/// A Figma link or a frame's file dropped on the window: compared in the Design pane, which shows.
- (BOOL)compareDropped:(NSString *)design;
@end

NS_ASSUME_NONNULL_END
