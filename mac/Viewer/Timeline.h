// The timeline under a device: what happened on it, by whom, on one clock, and the screen as it stood at any moment of it.
#import "Viewer.h"

NS_ASSUME_NONNULL_BEGIN

/// The screens a device showed, kept small while its window is open: one each time the picture changed, half a second
/// apart at most. In this process's memory alone, never in a file and never told to the parent; the oldest go first.
@interface MVMoments : NSObject
/// The picture as it stands now, from any thread.
@property(copy, nullable) id _Nullable (^latest)(void);
/// How the picture is turned to stand up, in quarter turns.
@property int turns;
/// A picture came, on any thread: the one it ends at is kept a moment later.
- (void)came;
/// The newest kept that had come by then, or the first there is; none while nothing is kept.
- (nullable NSImage *)screenAt:(double)ms;
/// When that one came, in ms since 1970; 0 for none.
- (double)cameBy:(double)ms;
- (void)forget;
@property(readonly) NSUInteger count, bytes;
/// What the pictures may take together, for a test to lower.
@property NSUInteger most;
@end

/// A moment of the timeline that is no moment: the device stands live.
static const double MVLiveMoment = -1;

/// Under the device, one line as the window opens, in the margin the device leaves anyway: a mark for each thing that
/// happened. Opened, it has a lane for each kind, and the device gives it the room.
@interface MVTimeline : NSView
@property(nonatomic) BOOL open;
/// What it takes of the stage's foot past the device's margin: nothing while it is one line.
@property(nonatomic, readonly) double room;
/// How far over the stage's foot what stands over it begins, the agent's strip or the compare bar.
@property(nonatomic, readonly) double top;
/// The window can be seen: a clock no one sees moves nothing on.
@property(nonatomic) BOOL seen;
/// Its room changed, or whether it stands open did.
@property(nonatomic, copy, nullable) void (^onMove)(void);
/// Another moment is looked at, or the device live again, which is `MVLiveMoment`; `touched`: where what was chosen
/// touched the screen, as fractions of it.
@property(nonatomic, copy, nullable) void (^onMoment)(double at, NSValue *_Nullable touched);
/// A request chosen on it is to be shown whole, by its number in the capture.
@property(nonatomic, copy, nullable) void (^onRequest)(NSInteger request);
/// What failed is to be listed, asked for by its count.
@property(nonatomic, copy, nullable) void (^onProblems)(void);
/// Where a person starts a capture, asked for from the lane that has no requests while none runs.
@property(nonatomic, copy, nullable) void (^onNetwork)(void);
/// The moment looked at, in ms since 1970, or `MVLiveMoment`; and its words: when, and what was chosen there, in one line
/// and as a title with the rest under it.
@property(nonatomic, readonly) double moment;
@property(nonatomic, readonly) NSString *says, *title, *detail;
/// Over the device stands that moment's screen with a way back to live: the timeline needs none of its own.
@property(nonatomic) BOOL past;
/// How many things on it failed, how many there are, and how many readings of the app's CPU and memory.
@property(nonatomic, readonly) NSUInteger problems, events, readings;
/// How much time it holds, in ms; and in how many lines the readings are drawn, each of one app with no gap.
@property(nonatomic, readonly) double span;
@property(nonatomic, readonly) NSUInteger readingLines;
/// The parent's `activity`, `timeline`, `network`, `logs`, `crashes`, `apps` and `perf`.
- (void)take:(NSString *)op message:(NSDictionary *)message;
/// To the event after the one looked at, or before it; `problems`: to the next that failed.
- (void)stepBy:(NSInteger)by problems:(BOOL)problems;
- (void)goLive;
/// Opened or closed by a person, and kept so for every window.
- (void)toggle;
/// At its stage's foot, as wide as that is now.
- (void)sit;
/// The same clock for a test, which has no time to wait; none: the Mac's.
@property(nonatomic, copy, nullable) double (^clock)(void);
@end

/// A screen the device showed, over its picture: what stands there is no device, so that a click on it is no touch. It
/// says so, and when it was, and a click or its button has the device back.
@interface MVPastScreen : NSView
@property(nonatomic, copy, nullable) void (^onLive)(void);
/// `screen` as it stood, what was chosen at it over when that was, and where it touched the screen, as fractions of it.
- (void)show:(nullable NSImage *)screen title:(NSString *)title detail:(NSString *)detail touched:(nullable NSValue *)touched;
/// There is room on it for the way back; on a device drawn smaller the timeline has it.
@property(nonatomic, readonly) BOOL offers;
@property(nonatomic, readonly) NSString *says;
@property(nonatomic, readonly, nullable) NSImage *screen;
@end

NS_ASSUME_NONNULL_END
