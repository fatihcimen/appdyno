// Tests: what a person records, measures and replays on the device chosen. Its first page says what there is to do and
// what came of it last, and a page of its own stands behind each job that is more than one press.
#import "Place.h"

NS_ASSUME_NONNULL_BEGIN

NS_SWIFT_UI_ACTOR
@interface MVTestsPane : NSView
/// The device all its pages act on, as the hub's list has it now.
- (void)fillDevice:(nullable NSDictionary *)device;
/// The devices the hub lists, which its head offers; a person's choice there is the hub's.
@property(nonatomic, copy) NSArray<NSDictionary *> *devices;
@property(nonatomic, copy, nullable) void (^onDevice)(NSDictionary *device);
/// A goal was asked for, with what to send the parent: the hub sends it, and stands the device up once it is open.
@property(nonatomic, copy, nullable) void (^onOpen)(NSDictionary *ask);
/// A test is to be recorded on the device: it comes up with its Flow pane, and the recording starts.
@property(nonatomic, copy, nullable) void (^onRecord)(NSDictionary *device, NSString *folder);
/// The person's own tests are to run on the device: its picture is let go first, as another tool may need it whole.
@property(nonatomic, copy, nullable) dispatch_block_t onFree;
/// The step a test failed at is to be shown on the device, in its Flow pane: `folder`, `run` and `case` say which.
@property(nonatomic, copy, nullable) void (^onStep)(NSDictionary *device, NSDictionary *step);
/// The parent said how a goal stands, or why what was asked was not done.
- (void)heardGoal;
/// Another goal is open on the device, by its name: said where this one was asked for, with the way to close that one.
- (void)heardOther:(NSString *)path;
/// The goal open on a device as the parent says it stands, or none: a comparison of two builds is followed here.
- (void)showGoal:(nullable NSDictionary *)view of:(NSString *)serial;
/// What the parent says of a run, of the device's apps, of the pool, and of what was done before.
- (void)heard:(NSDictionary *)run;
- (void)showApps:(NSDictionary *)message;
/// The two builds chosen to compare, as the parent read them.
- (void)showBuilds:(NSDictionary *)builds;
- (void)showPool:(NSDictionary *)pool;
- (void)showResults:(NSDictionary *)results;
/// Whether that device is measured now, which it has to be alone for.
- (BOOL)measures:(NSString *)serial;
/// The page that stands, `front`, `run` or `slower`, and another in its place.
@property(nonatomic, readonly, copy) NSString *page;
- (void)openPage:(NSString *)name;
/// Back to the first page; NO where that one stands.
- (BOOL)goBack;
/// For a test: what a person would type or pick, a goal's flow too, and the apps its list offers.
- (void)chooseApp:(NSString *)app folder:(NSString *)folder;
- (void)chooseFlow:(NSString *)file for:(NSString *)goal;
/// The `old` build or the `new` one to compare, by its file; none puts the one on the device back.
- (void)chooseBuild:(nullable NSString *)file for:(NSString *)side;
@property(nonatomic, readonly) NSMenu *appMenu;
/// The steps of a comparison as its page shows them.
@property(nonatomic, readonly) NSArray<NSDictionary *> *comparing;
/// The same of two builds compared in one go; none while none are.
@property(nonatomic, readonly) NSArray<NSDictionary *> *comparingBuilds;
@property(nonatomic, readonly) MVPoolPane *poolPane;
@property(nonatomic, readonly) MVToolRows *toolRows;
@end

NS_ASSUME_NONNULL_END
