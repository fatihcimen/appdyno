// The viewer: one window, one process, per device. JSON lines on stdin and stdout; it ends with its stdin.
// A source feeds a sink, and adding a kind of device means adding a source to MVSourceClasses.
#import <AVFoundation/AVFoundation.h>
#import <AppKit/AppKit.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreVideo/CoreVideo.h>
#import <IOSurface/IOSurface.h>
#import <QuartzCore/QuartzCore.h>
#import <VideoToolbox/VideoToolbox.h>

NS_ASSUME_NONNULL_BEGIN

double MVNowMs(void);
extern CFStringRef const MVCapturedAt;
/// One JSON line on stdout, from any thread.
void MVEmit(NSDictionary *message);
/// Each movie being made ends with what it holds, and the parent is told as a stop tells it: before the process goes, from
/// any thread.
void MVEndRecordings(void);
/// The same, from what stands on a stage, so that a parent with several hears which device it is about.
void MVEmitFrom(NSView *_Nullable view, NSDictionary *message);
/// Why no click of this process reaches a window, where macOS lets it post none.
extern NSString *const MVClicksRefusedWhy;
/// A click's answer to the parent, with `refused` and why where a control was found and macOS posted no click to it.
NSDictionary *MVClickAnswer(NSDictionary *answer);

/// A view that says which of a process's devices it is of: the device's own views, and what stands apart from them.
@protocol MVStaged <NSObject>
@property(nonatomic, readonly, copy, nullable) NSString *stage;
@end

/// The device a view is of, by the first view at or above it that says so; none in a process of one device.
NSString *_Nullable MVStageOf(NSView *_Nullable view);

/// What a second of frames came to. Thread safe; sources and the sink feed it, the app reports it.
@interface MVStats : NSObject
@property(atomic, copy) NSString *source;
/// Whose numbers these are, where a process holds more than one.
@property(atomic, copy, nullable) NSString *stage;
@property(atomic, copy) NSString *mode;
@property(atomic, copy) NSString *decoder;
/// What became of the last picture a window's layer was given: empty with no layer.
@property(atomic, copy) NSString *layer;
/// What a source counts of its own, since it began, reported as it is.
@property(atomic, copy, nullable) NSDictionary *counters;
@property(atomic) CGSize size;
- (void)arrived:(size_t)bytes captureMs:(double)ms;
- (void)decodedMs:(double)ms;
- (void)shown;
- (void)dropped:(int)count;
/// The next frame to arrive answers `marked` with the time since this call; with `bigger`, the next that is well
/// over the size of those before it, for a source that keeps sending on a still screen.
- (void)mark:(BOOL)bigger;
- (void)reset;
/// This second's numbers, and starts the next.
- (NSDictionary *)report;
@end

#ifdef MV_SELFTEST
/// What a test run times in a real window, to the file APPDYNO_VIEWER_PROBE names: nothing without it, and nothing of it
/// in a build a person runs, where each MV_PROBE is no code at all.
void MVProbeStart(void);
/// A stream's frame in from the device, by the device's capture time, which its decoded picture carries.
void MVProbeArrived(MVStats *stats, double capturedMs, double captureLatencyMs);
/// A frame given to the window's layer; `handedMs` is when its source gave it. The layer took it at `takenMs`, on the
/// source's thread, with nothing to commit; -1: on the main thread, behind the layout of a new size or turn.
void MVProbeShown(MVStats *stats, CVImageBufferRef _Nullable image, double handedMs, double takenMs);
/// The frame `mark` waited for arrived.
void MVProbeMarked(MVStats *stats);
/// A line to the parent: a touch, a key or a button is a person's input.
void MVProbeEmitted(NSDictionary *message);
/// Something done to the window, a poke's order or a name, from `sinceMs` to the display's tick after it is drawn again.
void MVProbeAction(id what, double sinceMs);
#define MV_PROBE(...) __VA_ARGS__
#else
#define MV_PROBE(...)
#endif

/// Where a source gives what it has. Any thread; `from` lets a detached source's late calls be ignored.
@protocol MVSink <NSObject>
@property(readonly) MVStats *stats;
- (void)source:(id)from size:(CGSize)size codec:(NSString *)codec;
- (void)source:(id)from surface:(IOSurfaceRef)surface;
- (void)source:(id)from image:(CVImageBufferRef)image;
- (void)source:(id)from lost:(NSString *)why fatal:(BOOL)fatal;
/// A picture to show stood up by these quarter turns, counterclockwise, with no copy of it.
- (void)source:(id)from turns:(int)turns;
/// A keyframe is wanted; `failures` counts decoder failures in a row, none for a loss.
- (void)source:(id)from needsKey:(int)failures;
@end

@protocol MVSource <NSObject>
- (instancetype)initWithOptions:(NSDictionary *)options sink:(id<MVSink>)sink;
- (void)start;
/// No call reaches the sink after this returns.
- (void)stop;
@optional
- (void)tick:(NSDictionary *)message;
/// The device's content is drawn this many quarter turns from upright, and nothing in the source says so.
- (void)setTurns:(int)turns;
/// The window is covered: nothing need be drawn, and what comes back asks for a fresh picture.
- (void)setHidden:(BOOL)hidden;
@end

/// A stream's frames into a movie, with no second encode.
@interface MVRecorder : NSObject
- (instancetype)initWithFile:(NSString *)file;
/// YES until its first frame: a key frame is what it can start from.
- (BOOL)wantsKey;
- (void)append:(CMSampleBufferRef)sample format:(CMFormatDescriptionRef)format key:(BOOL)key;
/// Ends the file with what it holds: `frames`, `seconds`, `dropped`, and `why` if it ended early.
- (NSDictionary *)finish;
@end

/// The sources by the `kind` of an `attach`.
NSDictionary<NSString *, Class> *MVSourceClasses(void);

/// Calls `found` with each NAL unit of an Annex B buffer. Input is hostile: nothing is read out of bounds.
void MVForEachNal(const uint8_t *data, size_t length, void (^found)(const uint8_t *nal, size_t length));

/// The pictures a still screen's coded sizes repeat within: an iPhone encoder's cycle of twelve.
enum { MVStillCycle = 12 };
/// What tells a still screen's pictures from a moving one's by their coded sizes, a stream's own, zeroed to begin.
typedef struct {
  uint32_t sizes[MVStillCycle];
  NSUInteger count, calm;
  double shownAt;
} MVStill;
/// Whether a picture of this coded size may go unshown: by its pictures' sizes the screen has stood still half a second,
/// and one was shown a moment ago.
BOOL MVStillPicture(MVStill *still, uint32_t bytes, double nowMs);

/// Compressed frames in, decoded images to the sink. A loss or a failure freezes the picture until a keyframe.
@interface MVDecoder : NSObject
@property(atomic, nullable) MVRecorder *recorder;
/// When the device captured the frame going in next, in its own clock; a decoded picture carries it as MVCapturedAt.
@property(atomic) double capturedMs;
/// The frame going in next is decoded and not shown: a still screen's, which only the next frame needs.
@property(atomic) BOOL quiet;
- (instancetype)initWithSink:(id<MVSink>)sink from:(id)source;
@property(atomic) BOOL hevc;
/// What to show of each picture, from its top left, where the coded one is larger; zero: all of it.
@property(atomic) CGSize crop;
/// One access unit; returns NO when it was dropped or failed.
- (BOOL)decode:(const uint8_t *)data length:(size_t)length;
/// Nothing is decoded until a keyframe comes, and one is asked for.
- (void)awaitKey;
- (void)close;
@end

/// Reads the agent's connection: frames and clock, and hands frames to a decoder.
@interface MVSourceStream : NSObject <MVSource>
/// Runs on an open connection, with no adb in front of it.
- (void)runOnDescriptor:(int)fd;
- (void)startRecording:(NSString *)file;
/// What the movie came to; nil if none was being made.
- (nullable NSDictionary *)finishRecording;
@end

@interface MVSourceSurface : NSObject <MVSource>
/// The screen whose surface has this size in pixels is the one shown, as the parent says of a device that folds.
- (void)showSized:(CGSize)size;
@end

@interface MVSourcePixels : NSObject <MVSource>
@end

/// A point in a view, as a fraction of the picture inside it; NO outside the picture.
BOOL MVNormalize(NSPoint point, NSSize bounds, CGSize picture, double *x, double *y);
/// The half distance between two fingers after a trackpad's magnification, within what a screen can hold.
double MVPinchGap(double gap, double magnification, double most);
/// The USB usage (page 7) of a Mac key that types no character; 0 when it has none.
uint16_t MVUsageOfKeyCode(uint16_t keyCode);
/// Whether a key event's text is to be typed as text, rather than sent as a key.
BOOL MVIsTypedText(NSString *characters, NSEventModifierFlags flags);

/// The state of a device its card's Start was pressed for, till its stream says how it is.
extern NSString *const MVStarting;

/// What sits over the picture, for a person's eyes.
@interface MVOverlay : NSObject
/// Over the picture `view`; until its first picture, which leaves it with no size, over the `stage` it stands in.
- (instancetype)initInView:(NSView *)view stage:(NSView *)stage;
/// The picture's size came, and its bezel with it: what stands over the stage moves over it.
- (void)pictureCame;
/// No state told yet: a card says it connects, until a state is told or a picture is drawn.
- (void)expectPicture;
- (void)pictureDrawn;
/// How the stream is, when it is not live; no `state` takes it away.
- (void)showState:(nullable NSString *)state title:(nullable NSString *)title fix:(nullable NSString *)fix need:(nullable NSString *)need;
/// The card's Start, of a device that is shut down.
@property(nonatomic, copy, nullable) void (^onStart)(void);
- (void)showBanner:(NSDictionary *)message;
- (void)hideBanner;
/// A ring where a touch landed, at these fractions of the screen.
- (void)showTouchAtX:(double)x y:(double)y agent:(BOOL)agent;
@end

/// Lays a layer out in its parent's size, stood up from its contents by these quarter turns, counterclockwise.
void MVLayoutTurned(CALayer *layer, CGSize parent, int turns);

@class MVInspector;
@class MVStatusLine, MVToolbar;

/// The window. The app keeps none when it runs headless.
@interface MVWindow : NSObject <NSWindowDelegate>
/// A device in `room`, part of a window that is the hub's; with none, in a window of its own.
- (instancetype)initInRoom:(nullable NSView *)room;
/// Off its room, which stays.
- (void)leave;
@property(readonly) MVOverlay *overlay;
- (void)configure:(NSDictionary *)attach;
- (void)setPicture:(CGSize)size;
- (void)setTurns:(int)turns;
/// Whether the layer took it.
- (BOOL)showImage:(CVImageBufferRef)image;
/// The same from any thread, for a source's pictures, which go to their layer whatever the main thread is doing.
- (BOOL)takeImage:(CVImageBufferRef)image;
- (void)setStatus:(NSDictionary *)message;
- (void)askPerson:(NSDictionary *)message;
/// Words in the capsule for a few seconds: how the device stands, as a picture that lags.
- (void)sayNote:(NSString *)note;
/// What a press came to, as the parent says it: at the foot of the picture, with Show in Finder where it wrote a file.
- (void)sayResult:(NSDictionary *)message;
/// A movie of the screen is being made.
@property(nonatomic) BOOL recording;
- (void)showPane:(NSInteger)pane;
/// Comes forward, with no keyboard: asked for by a second start, or an agent.
- (void)raise;
@property(nonatomic) BOOL behind;
/// Drawn as the window in use, for a picture of it.
@property(nonatomic) BOOL poses;
@property(readonly) NSWindow *nsWindow;
@property(readonly) NSView *screenView;
@property(readonly) MVInspector *inspector;
@property(readonly) BOOL inspecting;
/// The stream's numbers are showing.
@property(readonly) BOOL numbersShown;
@property(readonly) MVToolbar *bar;
@property(readonly) MVStatusLine *line;
@property(readonly) NSDictionary *look;
@property(nonatomic, copy, nullable) void (^onHidden)(BOOL hidden);
@end

/// The agents on a window's device: who is, what each did, and a person who takes the device over.
@interface MVWindow (Agent)
- (void)showAgent:(NSDictionary *)message;
- (void)addActivity:(NSDictionary *)call;
- (void)showApps:(NSDictionary *)message;
- (void)showTaken:(NSDictionary *)message;
- (void)showNotes:(NSDictionary *)message;
@end

/// What a window shows of its device's numbers.
@interface MVWindow (Readings)
- (void)showStats:(NSDictionary *)stats;
- (void)showPerf:(NSDictionary *)message;
- (void)showMeasure:(NSDictionary *)message;
@end

/// A window's part in a recording and in what is under the pointer.
@interface MVWindow (Flow)
/// The pane or the Inspector changed: what the pointer and a click do follow.
- (void)watchElements;
- (void)showFlow:(NSDictionary *)message;
/// The bar's Record Flow says whether a recording runs.
- (void)paintFlow:(BOOL)on;
- (void)showElement:(NSDictionary *)message;
/// What a click on the device does instead of touching it, as a person chooses in the Flow pane.
- (void)chooseClick:(NSString *)does;
/// What a click does was chosen in the Flow pane: that takes the place of Select Element.
- (void)clickChosen;
/// The next click on the device copies what names the element there, or, asked again, touches it as before.
- (void)selectElement;
/// Copied, or Esc: a click touches the device again. NO where nothing was to be selected.
- (BOOL)endSelecting;
/// The bar's Select Element, where a person put it, is in the accent's colour while it is on.
- (void)paintSelecting;
@end

/// A window's bar and what its controls do.
@interface MVWindow (Controls)
- (void)addControls;
/// How a device is, said once: a colour around it and the capsule over it.
- (void)showState;
- (void)useToolbar;
/// Its bar stays in the room it leaves, for the next device with the same controls.
- (void)giveBackBar;
/// What a control of the window does, by its name.
- (void)perform:(NSString *)name;
/// A menu item's or a bar button's action: the control it names.
- (void)control:(id)sender;
/// View › Hide Toolbar or Show Toolbar, kept for the window's kind: the hub answers it as well, for its own window.
- (void)toggleBar:(nullable id)sender;
/// What More holds.
- (NSMenu *)moreMenu;
@end

/// A window driven and looked at from outside.
@interface MVWindow (Poke)
/// A click at this fraction of the picture, by the window's own event queue: needs no permission to post.
- (void)pokeX:(double)x y:(double)y right:(BOOL)right;
- (void)pokeClick:(NSString *)name;
/// An item of More, fired by the menu itself.
- (void)pokeMenu:(NSString *)name;
- (void)pokeText:(NSString *)text;
- (void)pokeX:(double)x y:(double)y toX:(double)x2 toY:(double)y2 seconds:(double)seconds;
- (void)pokeKey:(NSString *)characters;
- (void)pokeButton:(NSString *)name;
/// The pointer over this fraction of the picture.
- (void)pokeHoverX:(double)x y:(double)y;
/// The window as it looks now, or the device's screen alone as it shows it, to a PNG, as MVWriteWindowLater writes one.
- (void)snapshot:(NSString *)file screen:(BOOL)screen then:(void (^)(BOOL ok))then;
@end

/// The app's own question, for a client that cannot ask: Allow Once or Deny, as a sheet. A message with no id ends it.
@interface MVWindow (Approval)
- (void)askApproval:(NSDictionary *)message;
@end

/// Two windows side by side.
@interface MVWindow (Pair)
/// How this window stands with the one beside it.
- (void)setPair:(NSDictionary *)message;
/// On its side of the middle of the screen, its top with the other's.
- (void)placeBeside;
/// A flow to measure, from a person.
- (void)askJourney;
/// Under each picture of two in a room: whose it is, and where a touch goes or why it failed there.
- (void)showSide;
@end

NS_ASSUME_NONNULL_END
